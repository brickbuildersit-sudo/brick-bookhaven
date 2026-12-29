#!/usr/bin/env python3
"""Build or verify an additive notice/SBOM overlay on the exact prior RAR QA stage.
No retail paths, binary change, build or data; historical stage must remain byte-exact.
"""
import argparse,hashlib,json,pathlib,zipfile
BASE='10fd2a5b22cb178cfbb1e29157179f93a23821c73dbadac76b703df4e56bdbc7'
PACK='53b27278a57ef8b69532957b979828d3b00ca7fda5fc13efa96fc67ec5db5116'
MAP='ab5e176a4f1a97d728b0280318eb43be1d1f10b2781c685b95fd2fd6934264a9'
PROFILE='846e441ba5fc24ebfe66e21dbdf52d004030331c3c9b69eb558ef5c4729be4ea'
ID='bookhaven:libarchive-rar-only@3.8.12'
VENDOR='prototype/vendor/libarchive-r49/'
LAB_SCOPE='PARTIAL: exact A/B-equivalent pre-wasm-opt linker map and conservative runtime/source/header/JS notices; no retail distribution or independent runtime object rebuild'

def sha(data):return hashlib.sha256(data).hexdigest()
def require(ok,msg):
    if not ok:raise ValueError(msg)
def encoded(v):return (json.dumps(v,sort_keys=True,separators=(',',':'))+'\n').encode()
def entry(b):return {'size':len(b),'sha256':sha(b)}
def load_tree(root):
    require(root.is_dir() and not root.is_symlink(),'stage directory');files={}
    for p in root.rglob('*'):
        require(not p.is_symlink(),'symlink in stage')
        if p.is_file():files[p.relative_to(root).as_posix()]=p.read_bytes()
    return files

def load_pack(p):
    data=p.read_bytes();require(sha(data)==PACK,'notice pack identity')
    with zipfile.ZipFile(p) as z:
        names=z.namelist();require(len(names)==len(set(names)) and z.testzip() is None,'notice ZIP inventory')
        for n in names:require(not n.startswith('/') and '..' not in pathlib.PurePosixPath(n).parts and '\\' not in n,'invalid notice ZIP path')
        files={n:z.read(n) for n in names}
    rows=dict((n,h) for h,n in (l.split('  ',1) for l in files['sha256.txt'].decode().splitlines()));require(set(rows)==set(files)-{'sha256.txt'},'notice manifest inventory')
    require(all(sha(files[n])==h for n,h in rows.items()),'notice manifest hash')
    l=json.loads(files['RUNTIME-SOURCE-LEDGER.json']);require(l['candidateSourceCount']==198 and l['scopeCounts']=={'conservative-header':739,'conservative-js-source':129,'exact-generated-glue':1,'linked-source-candidate':198} and l['noticeBlockCount']==368,'notice coverage')
    return data,files

def update_sbom(bom,audit):
    archives={pathlib.PurePosixPath(a['archive']).name:a for a in audit['archives']}
    rows={c['bom-ref']:c for c in bom['components']};root=bom['metadata']['component']['bom-ref']
    def update(ref,name,archive,license,version=None):
        c=rows.get(ref,{'type':'library','bom-ref':ref});c.update({'name':name,'licenses':[{'license':{'name':license}}]})
        if version:c['version']=version
        else:c.pop('version',None)
        a=archives[archive];c['hashes']=[{'alg':'SHA-256','content':a['sha256']}]
        c['properties']=[{'name':'bookhaven:hash-scope','value':'actual pre-wasm-opt archive bytes; not final library artifact'},{'name':'bookhaven:map-members','value':str(len(a['members']))},{'name':'bookhaven:provenance-status','value':'archive observed in A/B-equivalent LLD map; source-candidate hashes verified; per-object mapping inferred'}]
        rows[ref]=c
    update('bookhaven:rar-musl','Emscripten libc / musl runtime','libc.a','MIT/NCSA and musl COPYRIGHT; original notices retained')
    update('bookhaven:rar-llvm','LLVM compiler-rt builtins','libclang_rt.builtins.a','Apache-2.0 with LLVM exception; original notices retained')
    update('bookhaven:rar-dlmalloc','dlmalloc allocator','libdlmalloc.a','Doug Lea public-domain/CC0 declaration and Emscripten MIT/NCSA','2.8.6')
    update('bookhaven:rar-stubs','Emscripten libc/syscall stubs','libstubs.a','MIT/NCSA; source notices retained')
    rows['bookhaven:rar-emscripten']['properties']=[{'name':'bookhaven:provenance-status','value':'exact pinned Emscripten 6.0.6 JS glue; conservative source/header/JS attribution; exact emitted-JS graph unknown'}]
    rows[ID]['properties'].append({'name':'bookhaven:actual-link-map','value':MAP})
    bom['components']=list(rows.values());bom['metadata']['properties']=[{'name':'bookhaven:coverage','value':LAB_SCOPE}]
    for d in bom['dependencies']:
        if d['ref']==ID:d['dependsOn']=['bookhaven:rar-blake2','bookhaven:rar-emscripten','bookhaven:rar-musl','bookhaven:rar-llvm','bookhaven:rar-dlmalloc','bookhaven:rar-stubs']
    refs=set(rows)|{root};require(all(d['ref'] in refs and set(d['dependsOn'])<=refs and len(d['dependsOn'])==len(set(d['dependsOn'])) for d in bom['dependencies']),'SBOM broken graph');require(not any('wasm-zoo/libarchive' in r for r in refs),'old runtime in derived SBOM')
    return bom

def compose(base,pack,link):
    files=load_tree(base);require(len(files)==390 and sha(encoded({k:entry(b) for k,b in files.items()}))==BASE,'exact historical RAR stage inventory')
    require(sha(files['PROFILE.json'])==PROFILE,'profile preimage')
    pd,pf=load_pack(pack);link_data=link.read_bytes();require(sha(link_data)==MAP,'link ledger identity');audit=json.loads(link_data)
    profile=json.loads(files['PROFILE.json']);lock=json.loads(files['PUBLIC-VENDOR-LOCK.json']);linked=json.loads(files['PUBLIC-LINKED-PROVENANCE.json']);bom=json.loads(files['SBOM.cdx.json'])
    additions={'LICENSES/EMSCRIPTEN-RUNTIME-NOTICES.zip':pd,'LICENSES/EMSCRIPTEN-RUNTIME-NOTICES.txt':pf['RUNTIME-NOTICES.txt'],'LICENSES/RAR-LINK-MAP.json':link_data}
    for name,data in additions.items():
        require(VENDOR+name not in files,'duplicate notice path');files[VENDOR+name]=data;profile['derivedFiles'][name]=entry(data);lock['files'].append({'path':'libarchive-r49/'+name,'component':ID,'sourceMember':name,**entry(data)})
    about='prototype/app-about.mjs';old=b"['Emscripten y BLAKE2','Conjunto de avisos conservado','vendor/libarchive-r49/LICENSES/README-scope.txt']";new=old+b",['Avisos del runtime RAR','Fuentes, encabezados y JavaScript conservados','vendor/libarchive-r49/LICENSES/EMSCRIPTEN-RUNTIME-NOTICES.txt']"
    require(files[about].count(old)==1,'about source preimage');files[about]=files[about].replace(old,new);profile['sourceOverrides'][about]=entry(files[about])
    profile['distribution']=LAB_SCOPE;profile['linkedEvidence']['implicitEmscriptenLinkage']='Five actual linked archives, 307 map members, 11 direct objects; all 198 runtime source candidate hashes matched pinned public archive; source-to-object recipe inference remains';profile['linkedEvidence']['externalZlibBzip2']='absent from exact observed map and explicit build flags OFF; old default still affected';profile['linkedEvidence']['runtimeNoticePackSha256']=PACK;profile['linkedEvidence']['mapAuditSha256']=MAP
    lock['scope']=LAB_SCOPE;lock['derivedArtifacts']=[profile];lock['files']=sorted(lock['files'],key=lambda r:r['path']);require(len({r['path'] for r in lock['files']})==len(lock['files']),'vendor duplicate')
    linked['scope']=LAB_SCOPE;linked['libarchive']=profile
    files['PROFILE.json']=encoded(profile);files['PUBLIC-VENDOR-LOCK.json']=encoded(lock);files['PUBLIC-LINKED-PROVENANCE.json']=encoded(linked);files['SBOM.cdx.json']=encoded(update_sbom(bom,audit))
    expected={r['path']:{'size':r['size'],'sha256':r['sha256']} for r in lock['files']};actual={k.removeprefix('prototype/vendor/'):entry(v) for k,v in files.items() if k.startswith('prototype/vendor/')};require(actual==expected,'vendor overlay inventory')
    require(sha(files[VENDOR+'bsdtar-core.wasm'])==audit['payloadExactAB']['bsdtar-core.wasm'] and sha(files[VENDOR+'bsdtar-core.js'])==audit['payloadExactAB']['bsdtar-core.js'],'RAR executable bytes changed')
    require(sha(files['prototype/rar-worker-r49.js'])=='11162ca7390dbf2db218acca477a9c1f0a35c5ea8ad482b4866e6de9ceae7040','worker bytes changed')
    return files

def verify(out,expected):
    actual=load_tree(out);require(set(actual)==set(expected),'stage path inventory');require(all(actual[k]==v for k,v in expected.items()),'stage byte difference');return sha(encoded({k:entry(v) for k,v in actual.items()}))
def main():
    p=argparse.ArgumentParser();[p.add_argument(n,type=pathlib.Path) for n in ('base','pack','link','out')];p.add_argument('--verify-existing',action='store_true');a=p.parse_args();expected=compose(a.base,a.pack,a.link)
    if not a.verify_existing:
        a.out.mkdir(exist_ok=False)
        for k,b in sorted(expected.items()):
            p=a.out/k;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(b)
    print('PASS exact linked-notice stage',len(expected),'files inventory SHA',verify(a.out,expected))
if __name__=='__main__':main()
