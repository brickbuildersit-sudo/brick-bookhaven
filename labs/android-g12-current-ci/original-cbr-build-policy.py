"""Measure exact pinned archive expansion before extraction; no extraction here."""
import hashlib, json, pathlib, re, shutil, sys, tarfile, zipfile

GIB=1024**3
def require_capacity(free,ndk_expanded,libarchive_expanded):
    # NDK + two tar expansions + conservative build/object overhead + 6 GiB AVD/runtime reserve.
    needed=ndk_expanded+2*libarchive_expanded+3*GIB+6*GIB
    if free<needed:raise RuntimeError("NOT_RUN_INSUFFICIENT_EXPANDED_DISK")
    return needed

def measure(folder):
    with zipfile.ZipFile(folder/"ndk.zip") as archive:
        rows=archive.infolist()
        if not rows or any(not pathlib.PurePosixPath(x.filename).parts or pathlib.PurePosixPath(x.filename).parts[0]!="android-ndk-r30" or ".." in pathlib.PurePosixPath(x.filename).parts for x in rows):
            raise RuntimeError("NDK_ARCHIVE_PATH_UNVERIFIED")
        ndk=sum(x.file_size for x in rows)
    with tarfile.open(folder/"libarchive.tar.gz","r:gz") as archive:
        rows=archive.getmembers()
        if not rows or any(not pathlib.PurePosixPath(x.name).parts or pathlib.PurePosixPath(x.name).parts[0]!="libarchive-3.8.12" or ".." in pathlib.PurePosixPath(x.name).parts for x in rows):
            raise RuntimeError("LIBARCHIVE_ARCHIVE_PATH_UNVERIFIED")
        libarchive=sum(x.size for x in rows)
    if not ndk or not libarchive:raise RuntimeError("EMPTY_ARCHIVE")
    free=shutil.disk_usage(folder).free
    needed=require_capacity(free,ndk,libarchive)
    print("Verified archive expansion bytes",ndk,libarchive,"available",free,"required",needed)


def sha_file(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def linked_inputs(source,ndk,members):
    files={}
    for member in members:
        if not re.fullmatch(r'archive_[a-z0-9_]+\.o',member):raise RuntimeError("JNI_LINK_MEMBER_UNVERIFIED")
        text=(source/'libarchive/.deps'/member.replace('.o','.Plo')).read_text(encoding='utf8').replace('\\\n',' ')
        deps=text.splitlines()[0].split()[1:]
        if not deps:raise RuntimeError("JNI_DEPENDENCIES_MISSING")
        for dep in deps:
            p=(source/dep).resolve()
            if p.is_relative_to(source):key='archive/'+str(p.relative_to(source))
            elif p.is_relative_to(ndk):key='ndk/'+str(p.relative_to(ndk))
            else:raise RuntimeError("JNI_DEPENDENCY_OUTSIDE_PINNED_ROOT")
            files[key]=sha_file(p)
    return dict(sorted(files.items()))

def verify_fresh_build(folder,link_file,clean_file):
    # One fresh output against independent prior two-build ledger. Do NOT call
    # the pair verifier with the same output twice and claim reproducibility.
    base=folder.resolve();ndk=(base/'ndk/android-ndk-r30').resolve()
    known=json.loads(link_file.read_text());clean=json.loads(clean_file.read_text())
    if known['NDK']!='30.0.16248370' or known['libarchive']!='3.8.12':raise RuntimeError("JNI_LEDGER_VERSION")
    for name,want in known['notices'].items():
        if sha_file(ndk/name)!=want:raise RuntimeError("JNI_NOTICE_PIN")
    rows={}
    for abi,machine in [('x86_64','Advanced Micro Devices X86-64'),('aarch64','AArch64')]:
        build=base/f'{abi}-api26';source=(build/'libarchive-3.8.12').resolve()
        ref=known['abis'][abi];prior=clean['abis'][abi]
        data=(build/'libcbrfd.so').read_bytes();digest=hashlib.sha256(data).hexdigest()
        if digest!=ref['binarySha256'] or digest!=prior['sha256'] or len(data)!=prior['bytes']:raise RuntimeError("JNI_BINARY_PRIOR_PIN")
        elf=(build/'jni-elf.txt').read_text()
        needed=sorted(re.findall(r'Shared library: \[([^\]]+)\]',elf))
        if not re.search(r'Machine:\s*'+re.escape(machine),elf) or 'ELF64' not in elf or needed!=sorted(ref['dynamicNeeded']) or needed!=sorted(prior['dynamicNeeded']):raise RuntimeError("JNI_ELF_SCOPE")
        link=(build/'libcbrfd.linkmap').read_text()
        members=sorted(set(re.findall(r'libarchive\.a\(([^)]+)\)',link)))
        if members!=ref['linkedArchiveMembers'] or members!=prior['linkedArchiveMembers']:raise RuntimeError("JNI_LINK_MEMBERS")
        if bool(re.search(r'libclang_rt[^ ]*\.a\(',link))!=ref['linkedCompilerRtObserved']:raise RuntimeError("JNI_COMPILER_RT_SCOPE")
        inputs=linked_inputs(source,ndk,members)
        if inputs!=ref['compilerInputs']:raise RuntimeError("JNI_COMPILER_INPUT_SET_OR_HASH")
        crt=ndk/f'toolchains/llvm/prebuilt/linux-x86_64/sysroot/usr/lib/{abi}-linux-android/26'
        if {name:sha_file(crt/name) for name in ('crtbegin_so.o','crtend_so.o')}!=ref['crt']:raise RuntimeError("JNI_CRT_PIN")
        if sha_file(source/'COPYING')!=ref['libarchiveCopyingSha256']:raise RuntimeError("JNI_COPYING_PIN")
        rows[abi]={'sha256':digest,'bytes':len(data),'machine':machine,'members':len(members),'compiler_inputs':len(inputs),'dynamic_needed':needed,'crt_and_notices':'VERIFIED'}
    print(json.dumps({'scope':'one fresh build checked against previous independent clean pair and link ledger','abis':rows},sort_keys=True))

if __name__=="__main__":
    if len(sys.argv)==2:measure(pathlib.Path(sys.argv[1]))
    elif len(sys.argv)==5 and sys.argv[1]=="verify":verify_fresh_build(*map(pathlib.Path,sys.argv[2:]))
    else:raise SystemExit("Expected own scratch folder or verify BUILD LINK_LEDGER CLEAN_LEDGER")
