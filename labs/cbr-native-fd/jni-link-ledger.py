#!/usr/bin/env python3
"""Hash exact archive members and compiler header inventory from two retained NDK build maps."""
import hashlib,json,pathlib,re,sys
base=pathlib.Path(sys.argv[1]).resolve()
ndk=base/'ndk/android-ndk-r30'
def sha(path): return hashlib.sha256(path.read_bytes()).hexdigest()
result={'scope':'CBR experimental JNI only; no runtime publication/licensing certification','libarchive':'3.8.12','NDK':'30.0.16248370','sourceTarSha256':'6f7a14d9988277aa115ef9b6c83a4aaae8e0ff0aa5861ed1e743dbd81f4d7454','notices':{p:sha(ndk/p) for p in ('NOTICE','NOTICE.toolchain')},'abis':{}}
for abi in ('x86_64','aarch64'):
    build=base/f'android-{abi}-api26-v2'; source=build/'libarchive-3.8.12'; link=(build/'jni-linked.map').read_text()
    members=sorted(set(re.findall(r'libarchive\.a\(([^)]+)\)',link)))
    assert len(members)==19 and all(re.fullmatch(r'archive_[a-z0-9_]+\.o',x) for x in members)
    assert sha(build/'libcbrfd.so')==sha(build/'libcbrfd-map.so')
    files={}
    for member in members:
        deps=(source/'libarchive/.deps'/member.replace('.o','.Plo')).read_text().replace('\\\n',' ').splitlines()[0].split()[1:]
        for dep in deps:
            p=(source/dep).resolve()
            if p.is_relative_to(source): key='archive/'+str(p.relative_to(source))
            elif p.is_relative_to(ndk): key='ndk/'+str(p.relative_to(ndk))
            else: raise ValueError('unexpected compiler dependency')
            files[key]=sha(p)
    crt=ndk/f'toolchains/llvm/prebuilt/linux-x86_64/sysroot/usr/lib/{abi}-linux-android/26'
    result['abis'][abi]={'binarySha256':sha(build/'libcbrfd.so'),'linkedArchiveMembers':members,'compilerInputs':dict(sorted(files.items())),'crt':{p:sha(crt/p) for p in ('crtbegin_so.o','crtend_so.o')},'dynamicNeeded':['libdl.so','libc.so'],'linkedCompilerRtObserved':bool(re.search(r'libclang_rt[^ ]*\.a\(',link)),'libarchiveCopyingSha256':sha(source/'COPYING')}
assert result['abis']['x86_64']['linkedArchiveMembers']==result['abis']['aarch64']['linkedArchiveMembers']
print(json.dumps(result,indent=2,sort_keys=True))
