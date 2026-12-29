#!/usr/bin/env python3
"""Log public map/lock evidence only, never generated binary or JS payload."""
import argparse,base64,gzip,hashlib,pathlib
ALLOWED=('rust-version.txt','prepared/input-inventory.json','a/out/raw-link.map','b/out/raw-link.map','a/out/cargo-metadata.json','b/out/cargo-metadata.json','icc-report.json')
CAP=1024*1024
p=argparse.ArgumentParser();p.add_argument('root',type=pathlib.Path);a=p.parse_args();total=0
for n in ALLOWED:
    f=a.root/n
    if not f.is_file() or f.is_symlink() or f.stat().st_size>8*CAP:continue
    raw=f.read_bytes();digest=hashlib.sha256(raw).hexdigest();encoded=base64.b64encode(gzip.compress(raw,mtime=0)).decode('ascii')
    if total+len(encoded)>CAP:print('QC_EVIDENCE_CAP',n,len(raw),digest);continue
    total+=len(encoded);print('QC_EVIDENCE',n,len(raw),digest,len(encoded))
    for i in range(0,len(encoded),2048):print('QC_CHUNK',n,i,encoded[i:i+2048])
    print('QC_END',n)
print('QC_EVIDENCE_TOTAL',total)
