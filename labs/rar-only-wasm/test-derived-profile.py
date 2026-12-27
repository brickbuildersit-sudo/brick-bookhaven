#!/usr/bin/env python3
"""Negative verifier controls against an explicit fresh disposable derived stage."""
import argparse, hashlib, json, pathlib, subprocess, sys

HERE=pathlib.Path(__file__).resolve().parent

def inventory(root):
    return {p.relative_to(root).as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in root.rglob('*') if p.is_file()}

def main():
    parser=argparse.ArgumentParser()
    for name in ('a','b','notices','supplement','base-vendor','out','compare'):parser.add_argument('--'+name,type=pathlib.Path,required=True)
    a=parser.parse_args();root=a.out.resolve();peer=a.compare.resolve();assert root!=peer and (root/'PROFILE.json').is_file() and (peer/'PROFILE.json').is_file()
    command=[sys.executable,str(HERE/'restore-derived-profile.py'),'--a',str(a.a),'--b',str(a.b),'--notices',str(a.notices),'--supplement',str(a.supplement),'--base-vendor',str(a.base_vendor),'--out',str(root),'--verify-existing']
    baseline=inventory(root);assert baseline==inventory(peer),'Independent restoration differs'
    def rejected(path,change):
        target=root/path;original=target.read_bytes() if target.exists() else None
        try:
            target.write_bytes(change(original));r=subprocess.run(command,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True,encoding='utf8',errors='replace');assert r.returncode!=0,'Tamper accepted: '+path;print('PASS rejected '+path)
        finally:
            if original is None:target.unlink() # exact generated test file only
            else:target.write_bytes(original)
    rejected('prototype/vendor/libarchive-r49/bsdtar-core.wasm',lambda b:b[:-1]+bytes([b[-1]^1]))
    rejected('prototype/vendor/libarchive-r49/LICENSES/SOURCE-NOTICES.txt',lambda b:b[:-1])
    rejected('prototype/vendor/libarchive-r49/BUILDINFO.txt',lambda _:b'old distributor metadata')
    rejected('prototype/rar-worker-r49.js',lambda b:b+b'\n// tamper\n')
    rejected('SBOM.cdx.json',lambda b:b.replace(b'implicit runtime linkage UNKNOWN',b'certified safe runtime',1))
    assert inventory(root)==baseline;subprocess.run(command,check=True);print('PASS independent restores identical and all five tamper controls rejected/restored')

if __name__=='__main__':main()
