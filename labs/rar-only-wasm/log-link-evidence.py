#!/usr/bin/env python3
"""Bounded public build metadata to CI logs (no Actions artifact storage)."""
import base64,gzip,hashlib,json,pathlib,sys
ALLOWED=('original-link.txt','instrumented-link.txt','codec-flags.txt','CMake-flags.txt','toolchain.txt','system-libs-source-sha256.txt','wasm-ld-version.txt','llvm-nm-version.txt','wasm-sections.txt','sha256.txt','linked-members.json','linked-members.partial.json','bsdtar-link.map','compile_commands.json')
MAX_TOTAL=2*1024*1024
MAX_INPUT=16*1024*1024

def main(root):
    used=0
    for name in ALLOWED:
        p=root/name
        if not p.is_file() or p.is_symlink():continue
        if p.stat().st_size>MAX_INPUT:
            print('EVIDENCE_TOO_LARGE',name,p.stat().st_size);continue
        raw=p.read_bytes(); digest=hashlib.sha256(raw).hexdigest()
        coded=base64.b64encode(gzip.compress(raw,mtime=0)).decode('ascii')
        if used+len(coded)>MAX_TOTAL:
            print('EVIDENCE_LOG_CAP',name,len(raw),digest);continue
        used+=len(coded)
        print('BH_EVIDENCE',name,len(raw),digest,len(coded))
        for start in range(0,len(coded),2048):print('BH_CHUNK',name,start,coded[start:start+2048])
        print('BH_END',name)
    # Never emit generated JS/WASM bytes or individual object code.
    for name in ('bsdtar-core.wasm','bsdtar-core.js','LICENSE'):
        p=root/name
        if p.is_file() and not p.is_symlink() and p.stat().st_size<=MAX_INPUT:
            print('BH_PAYLOAD_HASH',name,p.stat().st_size,hashlib.sha256(p.read_bytes()).hexdigest())
    print('BH_LOG_TOTAL_ENCODED',used)

if __name__=='__main__':main(pathlib.Path(sys.argv[1]))
