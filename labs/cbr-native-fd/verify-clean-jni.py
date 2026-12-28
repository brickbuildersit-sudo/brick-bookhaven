#!/usr/bin/env python3
"""Verify clean build pair and construct conservative public-source notices locally.
The inputs must be distinct fresh outputs of build-android.sh. No APK modification.
"""
import hashlib,json,pathlib,re,sys,zipfile
A,B,ledger,out=map(pathlib.Path,sys.argv[1:5]);assert A.resolve()!=B.resolve() and not out.exists()
known=json.loads(ledger.read_text());sha=lambda b:hashlib.sha256(b).hexdigest()
notices={};abis={}
def add(key,data):
    if key in notices:assert notices[key]==data,key
    notices[key]=data
for abi,machine in [('x86_64','Advanced Micro Devices X86-64'),('aarch64','AArch64')]:
    pair=[]
    for build in (A,B):
        d=build/f'{abi}-api26';ndk=build/'ndk/android-ndk-r30';archive=d/'libarchive-3.8.12'
        data=(d/'libcbrfd.so').read_bytes();assert sha(data)==known['abis'][abi]['binarySha256']
        elf=(d/'jni-elf.txt').read_text();assert re.search(r'Machine:\s*'+re.escape(machine),elf) and 'ELF64' in elf
        assert sorted(re.findall(r'Shared library: \[([^\]]+)\]',elf))==['libc.so','libdl.so']
        members=sorted(set(re.findall(r'libarchive\.a\(([^)]+)\)',(d/'libcbrfd.linkmap').read_text())))
        assert members==known['abis'][abi]['linkedArchiveMembers']
        for name,want in known['abis'][abi]['compilerInputs'].items():
            kind,rel=name.split('/',1);p=(archive if kind=='archive' else ndk)/rel
            value=p.read_bytes();assert sha(value)==want,name
            if kind=='archive':add('libarchive/'+abi+'/'+rel,value)
        for name,want in known['notices'].items():
            value=(ndk/name).read_bytes();assert sha(value)==want;add('ndk/'+name,value)
        value=(archive/'COPYING').read_bytes();assert sha(value)==known['abis'][abi]['libarchiveCopyingSha256'];add('libarchive/COPYING',value)
        pair.append(data)
    assert pair[0]==pair[1];abis[abi]={'sha256':sha(pair[0]),'bytes':len(pair[0]),'machine':machine,'linkedArchiveMembers':members,'dynamicNeeded':['libc.so','libdl.so']}
# For conservative redistribution review retain source/header text and both full NDK notices.
# BLAKE2 files offer Apache-2.0; full Apache text is present in NDK NOTICE.
add('README.txt',b'EXPERIMENTAL public-source evidence only. Includes conservative compiler source inputs and upstream notices; not a certified complete distribution. BLAKE2 Apache-2.0 option retained; PPMd public-domain authors retained in source. Platform libc/libdl are not packaged. No binaries.\n')
with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for name,data in sorted(notices.items()):
        item=zipfile.ZipInfo(name,(1980,1,1,0,0,0));item.compress_type=zipfile.ZIP_DEFLATED;item.external_attr=0o100644<<16;z.writestr(item,data)
print(json.dumps({'scope':'CBR JNI ONLY; separate clean directories, same pinned inputs; no production or runtime test','libarchiveVersion':'3.8.12','ndkVersion':'30.0.16248370','abis':abis,'noticePacketSha256':sha(out.read_bytes()),'noticePacketFiles':len(notices),'noticePacketBytes':out.stat().st_size,'noticeFiles':{name:sha(data) for name,data in sorted(notices.items())}},indent=2,sort_keys=True))
