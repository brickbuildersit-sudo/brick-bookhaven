#!/usr/bin/env python3
"""Restore/verify a private isolated source-derived RAR runtime profile; never retail.
Inputs are exact retained public build and notice ZIPs, not npm identity or a new build.
"""
import argparse, hashlib, importlib.util, json, pathlib, subprocess, tempfile
spec=importlib.util.spec_from_file_location('rar_pin',pathlib.Path(__file__).with_name('verify_public_rar_pin.py'))
pin=importlib.util.module_from_spec(spec);spec.loader.exec_module(pin)

ROOT=pathlib.Path(__file__).resolve().parents[2]
LOCK=ROOT/'docs/RAR-DERIVED-PROFILE-LOCK.json'
BASE=ROOT/'docs/PUBLIC-VENDOR-LOCK.json'
ID='bookhaven:libarchive-rar-only@3.8.12'
MARKER=b'/* Local, dedicated WebWorker.'
RAR4='[0x52,0x61,0x72,0x21,0x1a,0x07,0]'
RAR5='[0x52,0x61,0x72,0x21,0x1a,0x07,1,0]'

def sha(b):return hashlib.sha256(b).hexdigest()
def must(ok,why):
    if not ok:raise ValueError(why)
def read_json(p):return json.loads(p.read_text('utf8'))
def encoded(v):return (json.dumps(v,ensure_ascii=False,indent=2,sort_keys=True)+'\n').encode('utf8')
def exact_replace(text,a,b):
    must(text.count(a)==1,'Source preimage mismatch: '+a[:90]);return text.replace(a,b)
def tracked(path):return subprocess.check_output(['git','show','HEAD:'+path],cwd=ROOT)
def load_module(path,name):
    spec=importlib.util.spec_from_file_location(name,path);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module

def validate_inputs(a,b,notices,supplement):
    one=pin.verify_build(a,'A');two=pin.verify_build(b,'B');must(all(one[n]==two[n] for n in pin.FILES),'A/B payload mismatch')
    n=pin.read_zip(notices,'sourceNotices');s=pin.read_zip(supplement,'supplement');pin.verify_notice_manifest(n);pin.verify_notice_manifest(s)
    must(n['COPYING.txt']==s['libarchive-COPYING.txt']==one['LICENSE'],'COPYING mismatch')
    ledger=json.loads(n['NOTICE-LEDGER.json']);must((ledger['compiledTranslationUnitCount'],ledger['sourceAndHeaderCount'],ledger['noticeBlockCount'])==(137,203,118),'Notice scope')
    return one,n,s

def raw_magic_function():
    return f'const signature4={RAR4},signature5={RAR5};\nexport function validRarSignature(bytes){{return bytes instanceof Uint8Array&&(signature4.every((v,i)=>bytes[i]===v)||signature5.every((v,i)=>bytes[i]===v));}}\n'

def patched_runtime(a):
    original=tracked('prototype/rar-worker-r49.js');must(original.count(MARKER)==1,'Worker marker mismatch')
    tail=MARKER+original.split(MARKER,1)[1];tail=tail.decode('utf8')
    tail=exact_replace(tail,' * The WASM factory is the pinned bsdtar core from @wasm-zoo/libarchive 0.3.4. */',' * Experimental BookHaven source-derived libarchive3.8.12 RAR profile; see local notices. */')
    tail=exact_replace(tail,'self.onmessage=async({data})=>{\n const {bytes,wasm,mode,entries=[]}=data;\n const names=entries.map(x=>x.name);',f'''const rar4={RAR4},rar5={RAR5};
const validSignature=bytes=>rar4.every((v,i)=>bytes[i]===v)||rar5.every((v,i)=>bytes[i]===v);
const safeName=name=>typeof name==='string'&&name.length>0&&name.length<=511&&!name.startsWith('/')&&!/[\\\\:\\u0000-\\u001f\\u007f*?\\[\\]]/.test(name)&&!name.split('/').some(x=>!x||x==='.'||x==='..');
function validateInput(data){{
 if(!data||typeof data!=='object'||!['version','list','extract'].includes(data.mode)||!(data.bytes instanceof ArrayBuffer)||!Array.isArray(data.entries)||data.entries.length>1600)throw Error('Solicitud RAR inválida.');
 if(data.mode==='version'){{if(data.bytes.byteLength||data.entries.length)throw Error('Solicitud RAR inválida.');return;}}
 if(data.bytes.byteLength<8||data.bytes.byteLength>120*1024*1024||!validSignature(new Uint8Array(data.bytes)))throw Error('Firma RAR inválida.');
 if(data.mode==='list'&&data.entries.length)throw Error('Solicitud RAR inválida.');
 const seen=new Set();let total=0;
 for(const e of data.entries){{if(!e||!safeName(e.name)||seen.has(e.name)||!Number.isSafeInteger(e.size)||e.size<1||e.size>22*1024*1024)throw Error('Entrada RAR inválida.');seen.add(e.name);total+=e.size;if(total>400*1024*1024)throw Error('RAR excede límites.');}}
}}
self.onmessage=async({{data}})=>{{''')
    tail=exact_replace(tail," try{\n   if(!(wasm instanceof ArrayBuffer)||wasm.byteLength<8||wasm.byteLength>2*1024*1024)throw Error('Motor RAR no disponible.');",f''' try{{
   validateInput(data);const {{bytes,wasm,mode,entries}}=data;const names=entries.map(x=>x.name);
   if(!(wasm instanceof ArrayBuffer)||wasm.byteLength!==659753)throw Error('Motor RAR no disponible.');
   const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',wasm))].map(b=>b.toString(16).padStart(2,'0')).join('');
   if(hash!=='{pin.FILES['bsdtar-core.wasm'][1]}')throw Error('Motor RAR no verificable.');''')
    worker=b'/* BookHaven experimental source-derived libarchive 3.8.12; local notices. */\n'+a['bsdtar-core.js']+b'\n;\n'+tail.encode('utf8')
    comic=tracked('prototype/comic-library.mjs').decode('utf8');comic="import {validRarSignature} from './rar-signature-profile.mjs';\n"+exact_replace(comic,'const isRar=bytes[0]===0x52&&bytes[1]===0x61&&bytes[2]===0x72&&bytes[3]===0x21;','const isRar=validRarSignature(bytes);')
    reader=tracked('prototype/rar-reader-r49.mjs').decode('utf8');reader="import {validRarSignature} from './rar-signature-profile.mjs';\n"+exact_replace(reader,'bytes[0]!==0x52||bytes[1]!==0x61||bytes[2]!==0x72||bytes[3]!==0x21','!validRarSignature(bytes)')
    about=tracked('prototype/app-about.mjs').decode('utf8');about=exact_replace(about,"['WASM Zoo / libarchive','MIT y avisos de terceros','vendor/libarchive-r49/LICENSE']","['libarchive 3.8.12 (laboratorio derivado)','BSD y avisos de origen; cierre de enlace parcial','vendor/libarchive-r49/LICENSE'],['Avisos fuente libarchive','Autores y licencias','vendor/libarchive-r49/LICENSES/SOURCE-NOTICES.txt'],['Emscripten y BLAKE2','Conjunto de avisos conservado','vendor/libarchive-r49/LICENSES/README-scope.txt']")
    return {'prototype/rar-worker-r49.js':worker,'prototype/comic-library.mjs':comic.encode(),'prototype/rar-reader-r49.mjs':reader.encode(),'prototype/app-about.mjs':about.encode(),'prototype/rar-signature-profile.mjs':raw_magic_function().encode()}

def derived_members(a,n,s):
    files={name:data for name,data in a.items()}
    files.update({'LICENSES/libarchive-COPYING':a['LICENSE'],'LICENSES/SOURCE-NOTICES.txt':n['SOURCE-NOTICES.txt'],'LICENSES/NOTICE-LEDGER.json':n['NOTICE-LEDGER.json']})
    for name,data in s.items():
        if name not in ('sha256.txt','libarchive-COPYING.txt'):files['LICENSES/'+name]=data
    return files

def manifest(a,n,s,overrides):
    derived=derived_members(a,n,s)
    return {'schema':1,'profile':ID,'distribution':'HOLD: implicit Emscripten linker closure unknown; local synthetic stage only','baseVendorLockSha256':sha(tracked('docs/PUBLIC-VENDOR-LOCK.json')),'baseLinkedProvenanceSha256':sha(tracked('docs/PUBLIC-LINKED-PROVENANCE.json')),'inputZipsSha256':pin.PIN,'sourceManifest':json.loads(a['manifest.json']),'independentManifestB':pin.MANIFESTS['B'],'linkedEvidence':{'libarchiveSourceCommit':'68acf70c1fb6e490e45bbd0c29590945c29a069d','compiledUnits':137,'sourceAndHeaders':203,'noticeBlocks':118,'externalZlibBzip2':'not linked by explicit build flags; not complete link closure','bundledBLAKE2':'compiled; actual BLAKE2 RAR5 integrity tests','implicitEmscriptenLinkage':'UNKNOWN; no final linker map'},'derivedFiles':{name:{'size':len(data),'sha256':sha(data)} for name,data in sorted(derived.items())},'sourceOverrides':{name:{'size':len(data),'sha256':sha(data)} for name,data in sorted(overrides.items())}}

def verify_files(root,expected):
    must(root.is_dir() and not root.is_symlink(),'Stage root missing');actual={}
    for p in root.rglob('*'):
        must(not p.is_symlink(),'Symlink in stage');
        if p.is_file():actual[p.relative_to(root).as_posix()]=p
    must(set(actual)==set(expected),'Stage inventory mismatch')
    for name,value in expected.items():must(actual[name].stat().st_size==value['size'] and sha(actual[name].read_bytes())==value['sha256'],'Stage byte mismatch: '+name)

def generate_sbom(base_vendor,lock,stage):
    base_sbom=stage/'baseline-sbom.tmp.json'
    subprocess.run([__import__('sys').executable,str(ROOT/'tools/vendor-sbom.py'),'--vendor',str(base_vendor),'--output',str(base_sbom)],check=True,cwd=ROOT)
    base=read_json(base_sbom);base_sbom.unlink() # only exact temporary file created here
    old={c['bom-ref'] for c in base['components'] if c.get('bom-ref','').startswith(('pkg:npm/@wasm-zoo/libarchive','pkg:npm/%40wasm-zoo/libarchive','external:libarchive:','pkg:generic/wasm-zoo/libarchive','upstream:libarchive:'))}
    must(old,'Old SBOM component not found')
    base['components']=[c for c in base['components'] if c.get('bom-ref') not in old]
    root='bookhaven:public-runtime';base['dependencies']=[{'ref':d['ref'],'dependsOn':[x for x in d.get('dependsOn',[]) if x not in old]} for d in base['dependencies'] if d['ref'] not in old]
    base['metadata']['component']['name']='BookHaven experimental source-derived RAR stage'
    base['metadata']['properties']=[{'name':'bookhaven:coverage','value':'PARTIAL: no default distribution; complete implicit runtime linkage and CVEs not certified'}]
    rows=[(ID,'libarchive RAR-only', '3.8.12','BSD source notices (see retained files)','verified source-derived A/B byte equality'),('bookhaven:rar-blake2','BLAKE2 bundled reference',None,'CC0-1.0 option with original notices','compiled/reference; actual RAR5 integrity test'),('bookhaven:rar-emscripten','Emscripten toolchain/glue','6.0.6','MIT/NCSA toolchain notices','pinned image, implicit runtime linkage UNKNOWN'),('bookhaven:rar-musl','musl runtime (possible)',None,'MIT notice retained','exact linked objects UNKNOWN'),('bookhaven:rar-llvm','LLVM runtime (possible)',None,'Apache-2.0 with LLVM exception notice retained','exact linked objects UNKNOWN')]
    for ref,name,version,license,status in rows:
        c={'type':'library','bom-ref':ref,'name':name,'licenses':[{'license':{'name':license}}],'properties':[{'name':'bookhaven:provenance-status','value':status}]}
        if version:c['version']=version
        if ref==ID:c['hashes']=[{'alg':'SHA-256','content':pin.PIN['A']}];c['externalReferences']=[{'type':'vcs','url':'https://github.com/libarchive/libarchive/tree/68acf70c1fb6e490e45bbd0c29590945c29a069d'}];c['properties'].append({'name':'bookhaven:hash-scope','value':'source-derived CI artifact A ZIP'})
        base['components'].append(c)
    base['dependencies'].append({'ref':ID,'dependsOn':[rows[1][0],rows[2][0]]})
    for d in base['dependencies']:
        if d['ref']==root:d['dependsOn'].append(ID)
    verify_sbom(base)
    return base

def verify_sbom(bom):
    refs={c['bom-ref'] for c in bom['components']};must(len(refs)==len(bom['components']),'Duplicate SBOM component')
    must(ID in refs and not any('wasm-zoo/libarchive' in r or r.startswith(('external:libarchive:','upstream:libarchive:')) for r in refs),'Old runtime in SBOM')
    refs.add(bom['metadata']['component']['bom-ref'])
    for edge in bom['dependencies']:must(edge['ref'] in refs and set(edge['dependsOn'])<=refs,'Dangling SBOM refs')

def verify_stage(args,pinlock,a,n,s):
    must(read_json(args.out/'PROFILE.json')==pinlock,'Profile metadata mismatch')
    lock=read_json(args.out/'PUBLIC-VENDOR-LOCK.json');must(lock['derivedArtifacts']==[pinlock] and not any(c['name']=='@wasm-zoo/libarchive' for c in lock['components']),'Stage lock origin')
    expected={r['path']:{'size':r['size'],'sha256':r['sha256']} for r in read_json(BASE)['files'] if not r['path'].startswith('libarchive-r49/')}
    expected.update({'libarchive-r49/'+name:entry for name,entry in pinlock['derivedFiles'].items()})
    must({r['path']:{'size':r['size'],'sha256':r['sha256']} for r in lock['files']}==expected,'Stage lock inventory')
    verify_files(args.out/'prototype/vendor',expected)
    tracked_paths=subprocess.check_output(['git','ls-files','prototype'],cwd=ROOT,text=True).splitlines()
    expected_sources={path:tracked(path) for path in tracked_paths if pathlib.PurePosixPath(path).parent.as_posix()=='prototype'}
    expected_sources.update(patched_runtime(a))
    actual_sources={p.relative_to(args.out).as_posix() for p in (args.out/'prototype').iterdir() if p.is_file()}
    must(actual_sources==set(expected_sources),'Stage source inventory mismatch')
    for path,data in expected_sources.items():
        target=args.out/path;must(target.is_file() and not target.is_symlink() and target.read_bytes()==data,'Staged executable mismatch '+path)
    linked=read_json(ROOT/'docs/PUBLIC-LINKED-PROVENANCE.json');linked['scope']='Experimental source-derived RAR profile; linked closure UNKNOWN';linked['libarchive']=pinlock
    must(read_json(args.out/'PUBLIC-LINKED-PROVENANCE.json')==linked,'Linked provenance mismatch')
    actual_sbom=read_json(args.out/'SBOM.cdx.json');verify_sbom(actual_sbom)
    with tempfile.TemporaryDirectory(prefix='bh-rar-sbom-') as tmp:
        must(actual_sbom==generate_sbom(args.base_vendor,pinlock,pathlib.Path(tmp)),'Stage SBOM content mismatch')
    pin.verify_stage(args.out,a,n,s)

def restore(args):
    a,n,s=validate_inputs(args.a,args.b,args.notices,args.supplement);overrides=patched_runtime(a);pinlock=manifest(a,n,s,overrides)
    if args.emit_lock:
        must(not args.emit_lock.exists(),'Lock output already exists');args.emit_lock.write_bytes(encoded(pinlock))
    else:must(read_json(LOCK)==pinlock,'Experimental derived pin mismatch')
    if args.verify_existing:
        verify_stage(args,pinlock,a,n,s);print('PASS existing stage exact lock and executable/notice inventory');return
    base=read_json(BASE);base_files={r['path']:{'size':r['size'],'sha256':r['sha256']} for r in base['files']};verify_files(args.base_vendor,base_files)
    must(not args.out.exists(),'Stage must be a fresh directory');args.out.mkdir(parents=True)
    def put(rel,data):
        p=args.out/rel;must(not p.exists(),'Duplicate stage path: '+rel);p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(data)
    # Copy exact public tracked root modules. Never copy runtime private assets.
    tracked_paths=subprocess.check_output(['git','ls-files','prototype'],cwd=ROOT,text=True).splitlines()
    for path in tracked_paths:
        if pathlib.PurePosixPath(path).parent.as_posix()=='prototype':put(path,overrides.pop(path,tracked(path)))
    for path,data in overrides.items():put(path,data)
    rows=[r for r in base['files'] if not r['path'].startswith('libarchive-r49/')]
    for r in rows:put('prototype/vendor/'+r['path'],(args.base_vendor/r['path']).read_bytes())
    for name,data in derived_members(a,n,s).items():
        rel='libarchive-r49/'+name;put('prototype/vendor/'+rel,data);rows.append({'path':rel,'component':ID,'sourceMember':name,'size':len(data),'sha256':sha(data)})
    stage_lock={**base,'scope':'Experimental public runtime only; no redistribution, licensing closure PARTIAL','components':[c for c in base['components'] if c['name']!='@wasm-zoo/libarchive'],'derivedArtifacts':[pinlock],'files':sorted(rows,key=lambda r:r['path'])}
    put('PUBLIC-VENDOR-LOCK.json',encoded(stage_lock));verify_files(args.out/'prototype/vendor',{r['path']:{'size':r['size'],'sha256':r['sha256']} for r in rows})
    linked=read_json(ROOT/'docs/PUBLIC-LINKED-PROVENANCE.json');linked['scope']='Experimental source-derived RAR profile; linked closure UNKNOWN';linked['libarchive']=pinlock;put('PUBLIC-LINKED-PROVENANCE.json',encoded(linked))
    put('SBOM.cdx.json',encoded(generate_sbom(args.base_vendor,pinlock,args.out)))
    put('PROFILE.json',encoded(pinlock));verify_stage(args,pinlock,a,n,s)
    print('PASS derived restored stage, '+str(len(rows))+' files; distributor runtime absent; no distribution')

def main():
    p=argparse.ArgumentParser();
    for name in ('a','b','notices','supplement','base-vendor','out'):p.add_argument('--'+name,type=pathlib.Path,required=True)
    p.add_argument('--verify-existing',action='store_true');p.add_argument('--emit-lock',type=pathlib.Path,help='write candidate lock for review, never silently overwrite');a=p.parse_args();must(not(a.emit_lock and a.verify_existing),'Cannot generate a lock while verifying existing stage');restore(a)
if __name__=='__main__':main()
