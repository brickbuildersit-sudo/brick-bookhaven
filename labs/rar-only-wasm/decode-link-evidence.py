#!/usr/bin/env python3
"""Decode only bounded, explicitly named public RAR linker metadata from job logs."""
import argparse,base64,gzip,hashlib,io,pathlib,re
import importlib.util
spec=importlib.util.spec_from_file_location('link_logger',pathlib.Path(__file__).with_name('log-link-evidence.py'))
logger=importlib.util.module_from_spec(spec);spec.loader.exec_module(logger)
ALLOWED,MAX_TOTAL,MAX_INPUT=logger.ALLOWED,logger.MAX_TOTAL,logger.MAX_INPUT

def decode(log):
    records={}; total=0
    for line in log.splitlines():
        match=re.search(r'\bBH_(EVIDENCE|CHUNK|END) ([a-zA-Z0-9_.-]+)(?: (.*))?$',line)
        if not match:continue
        kind,name,rest=match.groups()
        if name not in ALLOWED:raise ValueError('unapproved file '+name)
        if kind=='EVIDENCE':
            if name in records:raise ValueError('duplicate evidence header')
            size,digest,coded=rest.split();size=int(size);coded=int(coded);total+=coded
            if not 0<=size<=MAX_INPUT or not 0<=coded<=MAX_TOTAL or total>MAX_TOTAL or not re.fullmatch('[0-9a-f]{64}',digest):raise ValueError('header bound/hash')
            records[name]={'size':size,'digest':digest,'coded':coded,'encoded':'','done':False}
        else:
            if name not in records or records[name]['done']:raise ValueError('unexpected evidence sequence')
            r=records[name]
            if kind=='CHUNK':
                offset,chunk=rest.split();offset=int(offset)
                if offset!=len(r['encoded']) or len(chunk)>2048 or len(r['encoded'])+len(chunk)>r['coded']:raise ValueError('chunk gap/overflow')
                r['encoded']+=chunk
            else:r['done']=True
    out={}
    for name,r in records.items():
        if not r['done'] or len(r['encoded'])!=r['coded']:raise ValueError('truncated evidence')
        blob=base64.b64decode(r['encoded'],validate=True)
        with gzip.GzipFile(fileobj=io.BytesIO(blob)) as f:raw=f.read(r['size']+1)
        if len(raw)!=r['size'] or hashlib.sha256(raw).hexdigest()!=r['digest']:raise ValueError('evidence bytes/hash mismatch')
        out[name]=raw
    return out

def main():
    p=argparse.ArgumentParser();p.add_argument('log',type=pathlib.Path);p.add_argument('out',type=pathlib.Path);a=p.parse_args()
    if a.log.stat().st_size>32*1024*1024:raise ValueError('log size')
    results=decode(a.log.read_text(encoding='utf8'));a.out.mkdir(exist_ok=False)
    for key,value in results.items():(a.out/key).write_bytes(value)
    print('VERIFIED log evidence',len(results),'files',sum(map(len,results.values())),'bytes')
if __name__=='__main__':main()
