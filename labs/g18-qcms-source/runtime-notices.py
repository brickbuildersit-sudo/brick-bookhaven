#!/usr/bin/env python3
"""Exact Rust std source-notice supplement for pinned PDF.js qcms; no linker inference."""
import hashlib,json,pathlib,re,sys,tarfile,tomllib,zipfile
source=pathlib.Path(sys.argv[1]);wasm=pathlib.Path(sys.argv[2]).read_bytes();output=pathlib.Path(sys.argv[3])
assert not output.exists()
def sha(b):return hashlib.sha256(b).hexdigest()
def gitblob(b):return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
assert sha(wasm)=='663d86126d5f5fcb1c61490f94353e2a8375660b8c5498ab3ebab5a34b08800e'
commit='8bab26f4f68e0e26f0bb7960be334d5b520ea452'
marker=b'/rust/deps/dlmalloc-0.2.13/src/dlmalloc.rs'
assert wasm.count(marker)==1
assert b'/rustc/'+commit.encode()+b'/library/alloc/src/' in wasm
assert b'/rustc/'+commit.encode()+b'/library/std/src/' in wasm
blobs={'runtime-Cargo.lock':'99e9765171c4a0c0ba6e7b36f657b85fc8ccdc84','alloc-Cargo.toml':'b32e5e991cc748d2ae9605c4a90835ead22d4969','std-Cargo.toml':'4c433d4970cda2579c3835c49663da9b4fa182a5','builtins-Cargo.toml':'b2f1443f2eb09d297b62c7b44fce9e31d71b10a2','builtins-LICENSE.txt':'00ae6140bd54e1b538d833f60438e11ed8be12cf'}
files={}
for name,expected in blobs.items():
 b=(source/name).read_bytes();assert gitblob(b)==expected,name;files['rust/'+name]=b
lock=tomllib.loads(files['rust/runtime-Cargo.lock'].decode())
packages={row['name']:row for row in lock['package']}
crates={'dlmalloc':('0.2.13','9f5b01c17f85ee988d832c40e549a64bd89ab2c9f8d8a613bdf5122ae507e294'),'cfg-if':('1.0.4','9330f8b2ff13f34540b44e946ef35111825727b38d33286ef986142615121801')}
results={}
for name,(version,expected) in crates.items():
 row=packages[name];assert row['version']==version and row['checksum']==expected
 prefix=name+'-'+version;archive=source/(prefix+'.crate');assert sha(archive.read_bytes())==expected
 with tarfile.open(archive) as tf:
  for filename in ('.cargo_vcs_info.json','Cargo.toml.orig','LICENSE-APACHE','LICENSE-MIT'):
   member=tf.getmember(prefix+'/'+filename);assert member.isfile() and member.size<65536
   b=tf.extractfile(member).read();files[prefix+'/'+filename]=b
 manifest=tomllib.loads(files[prefix+'/Cargo.toml.orig'].decode());vcs=json.loads(files[prefix+'/.cargo_vcs_info.json'])['git']['sha1']
 assert manifest['package']['version']==version
 results[name]={'version':version,'sha256':expected,'vcs':vcs,'license':manifest['package']['license'],'presence':'VERIFIED_EMBEDDED_SOURCE_PATH' if name=='dlmalloc' else 'SOURCE_LOCK_ONLY'}
builtins=tomllib.loads(files['rust/builtins-Cargo.toml'].decode())['package']
assert builtins['version']==packages['compiler_builtins']['version']=='0.1.160'
assert 'compiler_builtins' in tomllib.loads(files['rust/alloc-Cargo.toml'].decode())['dependencies']
assert b'LLVM exception' in files['rust/builtins-LICENSE.txt']
report={'scope':'exact Rust std source lock/manifest and notices; not linked closure','rustCommit':commit,'wasmSha256':sha(wasm),'explicitMarker':marker.decode(),'markerOffset':wasm.index(marker),'sourceBlobs':blobs,'crates':results,'compilerBuiltins':{'version':builtins['version'],'license':builtins['license'],'presence':'SOURCE_LOCK_AND_ALLOC_DEPENDENCY_ONLY'},'absentStringMarkers':{n:wasm.find(n.encode()) for n in ['compiler_builtins','compiler-builtins','cfg-if','cfg_if','once_cell','hashbrown']},'remaining':'no final linker map; cfg-if wasm-bindgen resolution, once_cell, LLVM and actual linked members unknown','packetMembers':{n:sha(b) for n,b in sorted(files.items())}}
reportbytes=(json.dumps(report,indent=2,sort_keys=True)+'\n').encode()
files['evidence.json']=reportbytes
with zipfile.ZipFile(output,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
 for name,b in sorted(files.items()):
  o=zipfile.ZipInfo(name,(1980,1,1,0,0,0));o.compress_type=zipfile.ZIP_DEFLATED;o.external_attr=0o100644<<16;z.writestr(o,b)
print(json.dumps({**report,'packetSha256':sha(output.read_bytes()),'packetBytes':output.stat().st_size},indent=2,sort_keys=True))
