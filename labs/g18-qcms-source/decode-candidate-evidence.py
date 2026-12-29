#!/usr/bin/env python3
"""Strict bounded qcms CI log-only evidence decode with digest validation."""
import argparse,base64,gzip,hashlib,io,pathlib,re
ALLOWED={'rust-version.txt','prepared/input-inventory.json','a/out/raw-link.map','b/out/raw-link.map','a/out/cargo-metadata.json','b/out/cargo-metadata.json','icc-report.json'}
CAP=1024*1024

def decode(text):
    records={};total=0
    for line in text.splitlines():
        m=re.search(r'\bQC_(EVIDENCE|CHUNK|END) ([\w./-]+)(?: (.*))?$',line)
        if not m:continue
        kind,name,rest=m.groups()
        if name not in ALLOWED:raise ValueError('unapproved file')
        if kind=='EVIDENCE':
            if name in records:raise ValueError('duplicate header')
            size,digest,coded=rest.split();size,coded=int(size),int(coded);total+=coded
            if not 0<=size<=8*CAP or not 0<=coded<=CAP or total>CAP or not re.fullmatch('[0-9a-f]{64}',digest):raise ValueError('invalid bounds')
            records[name]=[size,digest,coded,'',False]
        else:
            if name not in records or records[name][4]:raise ValueError('unexpected sequence')
            r=records[name]
            if kind=='CHUNK':
                i,s=rest.split();i=int(i)
                if i!=len(r[3]) or len(s)>2048 or len(r[3])+len(s)>r[2]:raise ValueError('chunk order/size')
                r[3]+=s
            else:r[4]=True
    result={}
    for name,(size,digest,coded,encoded,done) in records.items():
        if not done or len(encoded)!=coded:raise ValueError('truncated evidence')
        with gzip.GzipFile(fileobj=io.BytesIO(base64.b64decode(encoded,validate=True))) as f:b=f.read(size+1)
        if len(b)!=size or hashlib.sha256(b).hexdigest()!=digest:raise ValueError('wrong evidence identity')
        result[name]=b
    return result
if __name__=='__main__':
    p=argparse.ArgumentParser();p.add_argument('log',type=pathlib.Path);p.add_argument('out',type=pathlib.Path);a=p.parse_args();assert a.log.stat().st_size<16*CAP;r=decode(a.log.read_text(encoding='utf8'));a.out.mkdir(exist_ok=False)
    for n,b in r.items():f=a.out/n;f.parent.mkdir(parents=True,exist_ok=True);f.write_bytes(b)
    print('VERIFIED',len(r),'files',sum(map(len,r.values())),'bytes')
