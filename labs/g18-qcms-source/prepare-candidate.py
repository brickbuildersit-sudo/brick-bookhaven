#!/usr/bin/env python3
"""Prepare exact qcms candidate source and Cargo directory-source vendor, no build."""
import argparse,hashlib,json,pathlib,tarfile,tomllib,urllib.request
LOCK='2035090f115e3d689f3ca652681bda87cf8a77b1a7949cdbe159aaf829ffcba7'
WRAPPER='c0ca3cb21a8411009138e51992553de26c8df22ee10392e189d5dc9d91e3b27c'
PREFIX='pdf.js.qcms-2ae4ee72334782928210ba4050e3e77d9b2d35be/'
FILES=('Cargo.toml','src/lib.rs','js/qcms_utils.js','LICENSE')
MAX=8*1024*1024

def sha(b):return hashlib.sha256(b).hexdigest()
def require(v,m):
    if not v:raise ValueError(m)
def acquire(path,url,digest):
    if not path.exists():
        with urllib.request.urlopen(url,timeout=45) as r:b=r.read(MAX+1)
        require(len(b)<=MAX and sha(b)==digest,'public input identity '+path.name);path.write_bytes(b)
    b=path.read_bytes();require(len(b)<=MAX and sha(b)==digest,'cached input identity '+path.name);return b

def unpack(archive,root,prefix,allowed=None):
    result={};total=0
    with tarfile.open(archive) as t:
        for m in t:
            require(m.name==prefix.rstrip('/') or m.name.startswith(prefix),'archive root mismatch')
            if m.name==prefix.rstrip('/'):continue
            rel=m.name[len(prefix):];parts=pathlib.PurePosixPath(rel).parts;require(parts and '..' not in parts and not rel.startswith('/') and '\\' not in rel,'unsafe archive path')
            if allowed is not None and rel not in allowed:continue
            if m.isdir():continue
            require(m.isfile() and rel not in result and m.size<=MAX,'unsafe archive entry '+rel);total+=m.size;require(total<=32*MAX,'archive total bound')
            data=t.extractfile(m).read();require(len(data)==m.size,'archive truncated');p=root/rel;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(data);result[rel]=sha(data)
    if allowed is not None:require(set(result)==set(allowed),'wrapper member set')
    return result

def prepare(cache,root,lockfile):
    require(not root.exists(),'fresh work root required');root.mkdir();cache.mkdir(exist_ok=True,parents=True)
    lock=lockfile.read_bytes();require(sha(lock)==LOCK,'candidate Cargo lock identity');rows=tomllib.loads(lock.decode())['package'];require(len(rows)==14,'locked count')
    wa=cache/'pdfjs-qcms-wrapper-2ae4ee7.tar.gz';acquire(wa,'https://codeload.github.com/mozilla/pdf.js.qcms/tar.gz/2ae4ee72334782928210ba4050e3e77d9b2d35be',WRAPPER)
    src=root/'source';src.mkdir();wrapper=unpack(wa,src,PREFIX,FILES)
    cargo=(src/'Cargo.toml').read_text();require(cargo.count('wasm-bindgen = "0.2"')==1 and cargo.count('qcms = "0.3"')==1,'wrapper manifest preimage');(src/'Cargo.toml').write_text(cargo.replace('wasm-bindgen = "0.2"','wasm-bindgen = "=0.2.126"').replace('qcms = "0.3"','qcms = "=0.3.0"'),encoding='utf8',newline='\n');(src/'Cargo.lock').write_bytes(lock)
    vendor=root/'vendor';vendor.mkdir();inventory=[]
    for row in rows:
        if 'source' not in row:continue
        n,v=row['name'],row['version'];key=f'{n}-{v}';p=cache/(key+'.crate');acquire(p,f'https://static.crates.io/crates/{n}/{key}.crate',row['checksum']);dest=vendor/key;dest.mkdir();files=unpack(p,dest,key+'/');manifest=tomllib.loads((dest/'Cargo.toml').read_text());require(manifest['package']['name']==n and manifest['package']['version']==v,'crate metadata')
        (dest/'.cargo-checksum.json').write_text(json.dumps({'files':files,'package':row['checksum']},sort_keys=True,separators=(',',':')),encoding='utf8');license_files={k:h for k,h in files.items() if pathlib.PurePosixPath(k).name.lower().startswith(('license','copying','copyright','notice'))};inventory.append({'name':n,'version':v,'packageSHA256':row['checksum'],'license':manifest['package'].get('license'),'licenseFiles':license_files,'files':len(files)})
    require(len(inventory)==13,'registry count');(root/'input-inventory.json').write_text(json.dumps({'wrapperOriginalFiles':wrapper,'candidateLockSHA256':LOCK,'candidateManifestSHA256':sha((src/'Cargo.toml').read_bytes()),'registryPackages':inventory},sort_keys=True,indent=2)+'\n',encoding='utf8');print('PASS exact 13 registry archives and reviewed lock, offline directory source prepared')
if __name__=='__main__':
    p=argparse.ArgumentParser();[p.add_argument(n,type=pathlib.Path) for n in ('cache','root','lock')];a=p.parse_args();prepare(a.cache,a.root,a.lock)
