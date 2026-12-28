#!/usr/bin/env python3
"""Exact default RAR distributor and declared Emscripten port source/notice verification."""
import pathlib,tarfile,zipfile,hashlib,base64,json,sys
root=pathlib.Path(__file__).resolve().parents[2];cache,out=map(pathlib.Path,sys.argv[1:3]);assert not out.exists()
sha=lambda b:hashlib.sha256(b).hexdigest()
def gitblob(b):return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
files={};port_hashes={'bzip2-1.0.6.zip':'512cbfde5144067f677496452f3335e9368fd5d7564899cb49e77847b9ae7dca598218276637cbf5ec524523be1e8ace4ad36a148ef7f4badf3f6d5a002a4bb2','zlib-1.3.2.tar.gz':'16fea4df307a68cf0035858abe2fd550250618a97590e202037acd18a666f57afc10f8836cbbd472d54a0e76539d0e558cb26f059d53de52ff90634bbf4f47d4'}
for name,h in port_hashes.items():assert hashlib.sha512((cache/name).read_bytes()).hexdigest()==h
source={'LICENSE':'70cabe388d27da221bd769c50b427a35354f4f1d','system_lib_libc_musl_COPYRIGHT':'2f15edc7a17936b15d563363a1e9b70aa3bcbc2b','system_lib_libcxx_LICENSE.TXT':'e159d283443f92ac78b964d2bccebe8f95d5d445','system_lib_libcxxabi_LICENSE.TXT':'b75c0441bcd5be32b5a07e2a1ffc7e67b6d99f16','system_lib_compiler-rt_LICENSE.TXT':'5a79a1b9d5cb0af9a779751f07033e44ca3b14d8','system_lib_libunwind_LICENSE.TXT':'1e3120621caeb62648745a42f7a9a25d1e2731ab','tools_ports_bzip2.py':'4df49feb51da4448329b8a7a7fb0ebddb6dd9d4d','tools_ports_zlib.py':'77ee86f796424faff81fd2b91421ac468c2f5d7a','tools_ports_zlib_zconf.h':'77398c11a1e2c5cd2262559cc4c9d033d56b22eb'}
for name,h in source.items():
    b=(cache/name).read_bytes();assert gitblob(b)==h;files['emscripten/'+name]=b
assert port_hashes['bzip2-1.0.6.zip'].encode() in files['emscripten/tools_ports_bzip2.py'] and port_hashes['zlib-1.3.2.tar.gz'].encode() in files['emscripten/tools_ports_zlib.py']
with zipfile.ZipFile(cache/'bzip2-1.0.6.zip') as z:files['ports/bzip2-LICENSE']=z.read('bzip2-1.0.6/LICENSE')
with tarfile.open(cache/'zlib-1.3.2.tar.gz') as z:files['ports/zlib-LICENSE']=z.extractfile('zlib-1.3.2/LICENSE').read()
lock=json.loads((root/'docs/PUBLIC-VENDOR-LOCK.json').read_text());package=cache/'libarchive-0.3.4.tgz'
assert 'sha512-'+base64.b64encode(hashlib.sha512(package.read_bytes()).digest()).decode()==next(x['integrity'] for x in lock['components'] if x['name']=='@wasm-zoo/libarchive')
entries=[]
with tarfile.open(package) as t:
    for item in lock['files']:
        if item['component']!='@wasm-zoo/libarchive@0.3.4':continue
        b=t.extractfile(item['sourceMember']).read();assert len(b)==item['size'] and sha(b)==item['sha256'];entries.append(item['path'])
        if item['sourceMember'].endswith('.wasm'):core=b
        if not item['sourceMember'].endswith(('.js','.wasm')):files['distributor/'+item['sourceMember'].removeprefix('package/')]=b
assert len(entries)==13
assert b'ce75e06884093bcefb86a6b8fd56a5d62a4cc245' in files['distributor/BUILDINFO.txt']
assert b'bzip2 decompression failed' in core and b'Failed to clean up zlib decompressor' in core
assert files['ports/zlib-LICENSE']==files['distributor/LICENSES/zlib-LICENSE.txt']
def whitespace(b):return '\n'.join(s.rstrip() for s in b.decode().splitlines()).strip()
assert files['ports/bzip2-LICENSE']!=files['distributor/LICENSES/bzip2-LICENSE.txt'] and whitespace(files['ports/bzip2-LICENSE'])==whitespace(files['distributor/LICENSES/bzip2-LICENSE.txt'])
with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for n,b in sorted(files.items()):
        i=zipfile.ZipInfo(n,(1980,1,1,0,0,0));i.compress_type=zipfile.ZIP_DEFLATED;i.external_attr=0o100644<<16;z.writestr(i,b)
print(json.dumps({'scope':'default RAR source-declared public runtime; no independent linked default build','emscriptenCommit':'ce75e06884093bcefb86a6b8fd56a5d62a4cc245','portArchiveSha512':port_hashes,'sourceGitBlobs':source,'defaultVendorFilesVerified':entries,'defaultWasmSha256':sha(core),'bzip2AndZlibEmbeddedStringsPresent':True,'zlibNoticeExact':True,'bzip2NoticeWhitespaceOnlyDifference':True,'packetSha256':sha(out.read_bytes()),'packetFiles':len(files),'packetBytes':out.stat().st_size,'packetMembers':{n:sha(b) for n,b in sorted(files.items())}},indent=2,sort_keys=True))
