#!/usr/bin/env python3
"""Verify pinned default PDF.js qcms bytes and public source/notice packet."""
import pathlib,tarfile,hashlib,base64,json,re,sys,zipfile
root=pathlib.Path(sys.argv[1]);out=pathlib.Path(sys.argv[2]);assert not out.exists()
sha=lambda b:hashlib.sha256(b).hexdigest()
archives={'qcms-0.3.0.crate':'edecfcd5d755a5e5d98e24cf43113e7cdaec5a070edd0f6b250c03a573da30fa','wasm-bindgen-0.2.126.crate':'4b067c0c11094aef6b7a801c1e34a26affafdf3d051dba08456b868789aaf9a4'}
for n,h in archives.items():assert sha((root/n).read_bytes())==h,n
pdf=root/'pdfjs-dist-6.5.438.tgz';assert base64.b64encode(hashlib.sha512(pdf.read_bytes()).digest()).decode()=='vg8Pw1x+AFKy4AMDvhuWl5cOYV8d698UoEANoFFhc79hqXDnZQqnOXoxw3HG907WHOg1JYOvLhP756boddFxpA=='
files={}
with tarfile.open(pdf) as t:
    wasm=t.extractfile('package/wasm/qcms_bg.wasm').read()
    for n in ('LICENSE_QCMS','LICENSE_PDFJS_QCMS'):files['pdfjs/'+n]=t.extractfile('package/wasm/'+n).read()
assert sha(wasm)=='663d86126d5f5fcb1c61490f94353e2a8375660b8c5498ab3ebab5a34b08800e'
assert hashlib.sha1(b'blob '+str(len(wasm)).encode()+b'\0'+wasm).hexdigest()=='ea1d07bc4439d034d5a188bb78ef317c33f56787'
# Avoid untrusted WASM evaluation. Parse only bounded custom-section payloads.
def leb(b,i):
    n=0
    for shift in range(0,35,7):
        c=b[i];i+=1;n|=(c&127)<<shift
        if not c&128:return n,i
    raise ValueError('invalid ULEB')
def field(b,i):
    n,i=leb(b,i);assert i+n<=len(b);return b[i:i+n].decode('utf8'),i+n
assert wasm[:8]==b'\x00asm\x01\x00\x00\x00';i=8;producers={}
while i<len(wasm):
    tag=wasm[i];n,i=leb(wasm,i+1);assert i+n<=len(wasm);piece=wasm[i:i+n];i+=n
    if tag!=0:continue
    name,k=field(piece,0)
    if name!='producers':continue
    count,k=leb(piece,k);assert count<=20
    for _ in range(count):
        typ,k=field(piece,k);num,k=leb(piece,k);assert num<=30
        values={}
        for _ in range(num):
            label,k=field(piece,k);version,k=field(piece,k);assert label not in values;values[label]=version
        producers[typ]=values
    assert k==len(piece)
assert producers['processed-by']['wasm-bindgen']=='0.2.126'
assert producers['processed-by']['walrus']=='0.26.4'
assert '8bab26f4f' in producers['processed-by']['rustc']
paths=sorted(set(re.findall(rb'(?:/rustc/|/usr/local/cargo/registry/src/)[A-Za-z0-9_.\-/]+\.rs',wasm)))
assert any(b'/qcms-0.3.0/' in p for p in paths) and any(b'/wasm-bindgen-0.2.126/' in p for p in paths)
assert any(b'/rustc/8bab26f4f68e0e26f0bb7960be334d5b520ea452/' in p for p in paths)
for source,version,vcs in [('qcms','0.3.0','5ba6ed804b59273afc37794d5b04d27fb8835e48'),('wasm-bindgen','0.2.126','21ac804a96c0c5c5d6459084686a9a17a8a3c865')]:
    prefix=f'{source}-{version}';name=prefix+'.crate'
    with tarfile.open(root/name) as t:
        for n in ['.cargo_vcs_info.json','Cargo.toml.orig']+(['LICENSE-APACHE','LICENSE-MIT'] if source=='wasm-bindgen' else []):
            files[prefix+'/'+n]=t.extractfile(prefix+'/'+n).read()
        assert json.loads(files[prefix+'/.cargo_vcs_info.json'])['git']['sha1']==vcs
        # Preserve the entire exact public qcms source tree independently of current mutable registry state.
        if source=='qcms':
            for m in t.getmembers():
                if m.isfile() and m.name.startswith(prefix+'/src/'):
                    assert '..' not in m.name.split('/');files[m.name]=t.extractfile(m).read()
for n,h in {'rust-COPYRIGHT':'4dad74f234eaaaa3c311ca031216e16fc9c4e940','rust-LICENSE-APACHE':'1b5ec8b78e237b5c3b3d812a7c0a6589d0f7161d','rust-LICENSE-MIT':'a2070c4be7acd5316f8d0357ca3c12419a2f3c62','wrapper-Cargo.lock':'a325cb497d9f918531455b4d6f816f4a817e33f7','wrapper-Cargo.toml':'fd4e2cdf1061a94c853250f29ab9a1abc9f36867','wrapper-Dockerfile':'319c0709986cfb2d70cf39b5762ede05227cd8e4','wrapper-LICENSE':'9cf106272ac3b56b0c4c80218e8fc10a664ca5f4'}.items():
    b=(root/n).read_bytes();assert hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==h;files[n]=b
assert b'RUN cargo update' in files['wrapper-Dockerfile'] and b'ADD Cargo.lock' not in files['wrapper-Dockerfile']
with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for name,b in sorted(files.items()):
        o=zipfile.ZipInfo(name,(1980,1,1,0,0,0));o.compress_type=zipfile.ZIP_DEFLATED;o.external_attr=0o100644<<16;z.writestr(o,b)
print(json.dumps({'scope':'default pinned PDF.js qcms WASM embedded paths and exact public source artifacts; not reproduced build or full license closure','wasmSha256':sha(wasm),'producers':producers,'embeddedPaths':[p.decode() for p in paths],'sourceArchives':archives,'packetSha256':sha(out.read_bytes()),'packetFiles':len(files),'packetBytes':out.stat().st_size,'packetMembers':{n:sha(b) for n,b in sorted(files.items())}},indent=2,sort_keys=True))
