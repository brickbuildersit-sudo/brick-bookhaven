#!/usr/bin/env python3
"""Public official Maven dependencies only, pinned bytes; never production resources."""
import pathlib, hashlib, json, sys, subprocess
root=pathlib.Path(__file__).resolve().parent
dest=pathlib.Path(sys.argv[1]).resolve();dest.mkdir(parents=True,exist_ok=True)
lock=json.loads((root/'dependencies.lock.json').read_text())
for item in lock['artifacts']:
    p=dest/item['file']
    def valid(path):
        return path.exists() and path.stat().st_size==item['bytes'] and hashlib.sha256(path.read_bytes()).hexdigest()==item['sha256']
    if not valid(p):
        temp=p.with_suffix(p.suffix+'.tmp')
        subprocess.run(['curl','-fsSL','--proto','=https','--max-time','90','-o',str(temp),item['url']],check=True)
        if not valid(temp):
            temp.unlink(missing_ok=True);raise SystemExit('Hash mismatch: '+item['file'])
        temp.replace(p)
    print('VERIFIED',item['file'])
