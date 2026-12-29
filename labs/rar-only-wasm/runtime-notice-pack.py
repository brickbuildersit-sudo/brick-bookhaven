#!/usr/bin/env python3
"""Deterministic RAR linked-runtime attribution packet from exact public sources.
Source candidates verified byte-for-byte; header/JS coverage is conservative,
not a reconstructed compiler transitive header or emitted-JS dependency graph.
"""
import argparse,collections,hashlib,json,pathlib,re,tarfile,zipfile
TAR='13ae4138adc0bbb19a9370aa6809ce07178b986ddf0ae55727db24e175186ffa'
AUDIT='ab5e176a4f1a97d728b0280318eb43be1d1f10b2781c685b95fd2fd6934264a9'
JS='755498b696656bd95b2365c1747abdc9dbb8225b2ee8715fb51e5a9d2abb50d8'
ROOT='emscripten-ce75e06884093bcefb86a6b8fd56a5d62a4cc245/'
RUNTIME_ROOTS=('system/lib/libc/','system/lib/compiler-rt/','system/lib/pthread/','system/include/')
HEADER_EXT={'.h','.hpp','.hh','.inc','.in'}
JS_EXT={'.js','.mjs'}
LICENSE_NAME=re.compile(r'^(license|copying|copyright|notice)(?:[._-].*)?$',re.I)
MARKER=re.compile(rb'copyright|spdx-license|licensed? under|all rights reserved|public domain|redistribution and use|permission is hereby granted|license agreement|license terms',re.I)
COMMENTS=re.compile(rb'/\*.*?\*/|(?m:(?:^[ \t]*//[^\r\n]*(?:\r?\n|$))+)',re.S)
MAX_FILE=8*1024*1024 # exact pinned archive contains a 5,094,083-byte compatibility header

def sha(data):return hashlib.sha256(data).hexdigest()
def require(v,m):
    if not v:raise ValueError(m)
def encode(v):return (json.dumps(v,sort_keys=True,separators=(',',':'),ensure_ascii=True)+'\n').encode()
def notice_blocks(raw):return [m.group() for m in COMMENTS.finditer(raw) if MARKER.search(m.group())]
def packet(source,audit_path,glue):
    require(sha(source.read_bytes())==TAR,'public source archive hash');require(sha(audit_path.read_bytes())==AUDIT,'linked ledger hash');require(sha(glue.read_bytes())==JS,'actual generated glue hash')
    audit=json.loads(audit_path.read_bytes());selected={m['source']['path']:m['source']['sha256'] for a in audit['archives'] if not a['archive'].startswith('BUILD/') for m in a['members']};require(len(selected)==198,'runtime source count')
    seen=set();matched=set();rows=[];blocks={};refs=collections.defaultdict(list);lic_files={}
    def process(path,data,scope):
        digest=sha(data);local=[]
        for b in notice_blocks(data):
            h=sha(b);blocks[h]=b;refs[h].append(path);local.append(h)
        rows.append({'path':path,'scope':scope,'sourceSha256':digest,'noticeBlocks':list(dict.fromkeys(local))})
    with tarfile.open(source,'r:gz') as t:
        for item in t:
            require(item.name==ROOT.rstrip('/') or item.name.startswith(ROOT),'unexpected archive root')
            if item.name==ROOT.rstrip('/'):continue
            rel=item.name[len(ROOT):];parts=pathlib.PurePosixPath(rel).parts
            require(parts and all(p not in ('.','..') for p in parts) and '\\' not in rel,'invalid archive path')
            if not item.isfile():continue
            require(rel not in seen,'duplicate source path');seen.add(rel)
            root=rel.startswith(RUNTIME_ROOTS);ext=pathlib.PurePosixPath(rel).suffix
            scope='linked-source-candidate' if rel in selected else 'conservative-header' if root and ext in HEADER_EXT else 'conservative-js-source' if rel.startswith('src/') and ext in JS_EXT else None
            license_file=(root or rel.startswith('src/') or '/' not in rel) and bool(LICENSE_NAME.fullmatch(pathlib.PurePosixPath(rel).name))
            if not scope and not license_file:continue
            require(0<=item.size<=MAX_FILE,'source selection size '+rel);data=t.extractfile(item).read();require(len(data)==item.size,'source truncated')
            if rel in selected:require(sha(data)==selected[rel],'actual linked candidate mismatch '+rel);matched.add(rel)
            if scope:process(rel,data,scope)
            if license_file:lic_files['license-files/'+rel]=data
    require(matched==set(selected),'missing runtime source candidates')
    process('generated/bsdtar-core.js',glue.read_bytes(),'exact-generated-glue')
    require('license-files/LICENSE' in lic_files,'top LICENSE absent')
    counts=collections.Counter(r['scope'] for r in rows)
    ledger={'schema':1,'sourceCommit':'ce75e06884093bcefb86a6b8fd56a5d62a4cc245','sourceArchiveSha256':TAR,'actualLinkedLedgerSha256':AUDIT,'generatedGlueSha256':JS,'candidateSourceCount':len(matched),'scopeCounts':dict(counts),'licenseFiles':{k:sha(v) for k,v in sorted(lic_files.items())},'noticeBlockCount':len(blocks),'files':sorted(rows,key=lambda x:x['path']),'limitations':'198/198 selected source candidate hashes verified, source-to-object recipe inference retained; conservative headers and JS tree not exact emitted code or compiler include graph; lexical notice scan is not legal clearance; retain original license texts and source references'}
    heading=b'BookHaven experimental RAR runtime notices. Exact public Emscripten source commit ce75e06884093bcefb86a6b8fd56a5d62a4cc245. Conservative source/header/JS notice coverage; see ledger and original license files. No retail distribution.\n'
    text=heading+b'\n'.join(('\n--- SHA256 '+h+'\nPaths: '+', '.join(sorted(set(refs[h])))+'\n').encode()+blocks[h]+b'\n' for h in sorted(blocks))
    summary=heading+b'\nVerified selected source candidates: 198/198. Runtime archives and exact RAR A/B payload identity in linked-map ledger. Original LICENSE files retained; source-file notices selected conservatively. Some source files have no independent header comment and are covered by relevant upstream license text. No claim of independent source-to-object equality or exhaustive generated-JS dependency graph.\n'
    files={**lic_files,'RUNTIME-NOTICES.txt':text,'RUNTIME-SOURCE-LEDGER.json':encode(ledger),'README.txt':summary}
    files['sha256.txt']=''.join(sha(data)+'  '+name+'\n' for name,data in sorted(files.items())).encode()
    return files,ledger

def main():
    p=argparse.ArgumentParser();[p.add_argument(n,type=pathlib.Path) for n in ('source','audit','glue','out')];a=p.parse_args();files,l=packet(a.source,a.audit,a.glue)
    with zipfile.ZipFile(a.out,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for name,data in sorted(files.items()):
            i=zipfile.ZipInfo(name,(2000,1,1,0,0,0));i.compress_type=zipfile.ZIP_DEFLATED;i.create_system=3;i.external_attr=0o100644<<16;z.writestr(i,data)
    print('PASS',l['scopeCounts'],'original license files',len(l['licenseFiles']),'unique notices',l['noticeBlockCount'],'packet',sha(a.out.read_bytes()),a.out.stat().st_size)
if __name__=='__main__':main()
