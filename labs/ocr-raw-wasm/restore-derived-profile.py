#!/usr/bin/env python3
"""Isolated OCR-only profile; never retail. Exact retained A/B + notices and evidence."""
import argparse,gzip,hashlib,importlib.util,io,json,pathlib,re,stat,subprocess,sys,zipfile
ROOT=pathlib.Path(__file__).resolve().parents[2]
LOCK=ROOT/'docs/OCR-DERIVED-PROFILE-LOCK.json'
ID='bookhaven:ocr-raw@5.5.6'
PINS={'a':'f50ab25d4ddaf5525a8949b60ccecc45abdcb010e70813747fb75f331db6d7d9','b':'31d8f04a410752812a263829f7f3ef2c69b4aaaf56be8872f1fbd93f7aeded8a','evidence_a':'9605d980da7a142370ef3f5314bcbd32f0d08e4431404b05933af5e715eaf5b1','evidence_b':'33bb3d732d1233ed60b7f3d35d69466ecf66e1cfcf00d214274569553c34e0f7','notices':'8ba676c9c991f5f83477007d4ec3e1e22fcb808ae016f4f8d64310bccba7f919'}
IDENTITY='f63c3f590937483cc520fa6f896c2578d9abe4cf 52188635550 1 '
CORE={'bookhaven-raw-plain.js':(130369,'85963d76f6f6aeba104e0edffd306e99eae9964a64836dae1e8790b5f10c4575'),'bookhaven-raw-plain.wasm':(1932725,'bacbdd8b9b3b0fd0f63ba519587702291f9da9a4fd6440874d2ae861d9a2a354')}
MODEL={'eng':'45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91','spa':'40be52f97b5d4eb7460073dc1f94cd546b27150333c0bf854ed7e7132db6bceb'}
LEGACY={'tesseract.js','tesseract.js-core'}
def ensure(condition,why):
    if not condition:raise ValueError(why)
def sha(data):return hashlib.sha256(data).hexdigest()
def read_json(path):return json.loads(path.read_bytes())
def encoded(value):return (json.dumps(value,sort_keys=True,ensure_ascii=False,indent=2)+'\n').encode()
def record(data):return {'size':len(data),'sha256':sha(data)}
def zip_bytes(path,key):
    raw=path.read_bytes();ensure(sha(raw)==PINS[key],'Input ZIP hash: '+key)
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        names=z.namelist();ensure(len(names)==len(set(names)) and len(names)<=100,'ZIP inventory')
        for info in z.infolist():
            ensure(not info.is_dir() and not stat.S_ISLNK(info.external_attr>>16) and re.fullmatch(r'[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)*',info.filename) and all(x not in ('.','..') for x in info.filename.split('/')) and info.file_size<=5_000_000,'Unsafe ZIP member')
        ensure(sum(x.file_size for x in z.infolist())<=12_000_000 and z.testzip() is None,'ZIP bound/CRC')
        return {name:z.read(name) for name in names}
def verify_manifest(files,name):
    lines=files[name].decode().splitlines();rows={}
    for line in lines:
        m=re.fullmatch(r'([0-9a-f]{64})  (.+)',line);ensure(m is not None,'Malformed member manifest')
        digest,path=m.groups();ensure(path not in rows and path!=name and path in files and sha(files[path])==digest,'Member hash: '+path);rows[path]=digest
    ensure(set(rows)==set(files)-{name},'Incomplete manifest')
def builds(a,b):
    rows=[]
    for slot,path in [('a',a),('b',b)]:
        f=zip_bytes(path,slot);verify_manifest(f,'matrix-hashes.txt')
        ensure(f['matrix-identity.txt'].decode().strip()==IDENTITY+slot,'Matrix identity')
        for k,(size,digest) in CORE.items():ensure(record(f[k])=={'size':size,'sha256':digest},'Core hash')
        rows.append(f)
    x,y=rows
    ensure(all(x[k]==y[k] for k in x if k not in ('matrix-identity.txt','matrix-hashes.txt')),'Independent payload difference')
    return x
def linked_archives(data):
    text=gzip.decompress(data).decode();ensure(len(text)<3_000_000,'Map bound')
    rows={}
    for archive,member in re.findall(r'([^/\s()]+\.a)\(([^)]+)\)',text):rows.setdefault(archive,set()).add(member)
    return {k:sorted(v) for k,v in sorted(rows.items())}
def inputs(args):
    a=builds(args.a,args.b);n=zip_bytes(args.notices,'notices');verify_manifest(n,'SHA256SUMS')
    for entry in json.loads(n['NOTICE-MANIFEST.json'])['files']:
        ensure(record(n[entry['path']])=={'size':entry['bytes'],'sha256':entry['sha256']},'Notice record')
    ensure(n['Tesseract/LICENSE']==a['Tesseract-LICENSE'] and n['Leptonica/leptonica-license.txt']==a['Leptonica-LICENSE'],'License mismatch')
    expected=json.loads(n['LINKED-MEMBERS.json'])
    ensure(sum(map(len,expected.values()))==425 and len(expected)==9,'Link closure scope')
    for slot in ('a','b'):
        e=zip_bytes(getattr(args,'evidence_'+slot),'evidence_'+slot)
        ensure(linked_archives(e['link.map.gz'])==expected,'Linked archive/member difference')
        ensure(e['image.txt']==a['public-image.txt'] and e['source.txt']==a['public-source.txt'],'Build provenance mismatch')
    rows=json.loads(n['SOURCE-NOTICE-LEDGER.json'])
    ensure(len(rows)==465 and sum(bool(x.get('member')) for x in rows)==200,'Source notice scope')
    return a,n,expected
def base_vendor(path):
    base=read_json(ROOT/'docs/PUBLIC-VENDOR-LOCK.json')
    spec=importlib.util.spec_from_file_location('restore_public',ROOT/'tools/restore-public-vendor.py')
    mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod);mod.verify_tree(path,base)
    return base
def vendor_payload(args,a,n):
    base=base_vendor(args.base_vendor);files={}
    for row in base['files']:
        p=row['path']
        if not p.startswith('ocr/'):files[p]=(args.base_vendor/p).read_bytes()
    for lang,digest in MODEL.items():
        data=(args.base_vendor/f'ocr/models/{lang}.traineddata.gz').read_bytes()
        prov=json.loads(n[f'Models/{lang}-provenance.json'])
        ensure(sha(data)==digest==prov['modelSHA256'] and prov['upstreamTrainingCommit'] is None,'Model provenance')
        files[f'ocr-raw/models/{lang}.traineddata.gz']=data
    files.update({'ocr-raw/'+name:a[name] for name in CORE})
    files.update({'ocr-raw/LICENSES/'+name:data for name,data in n.items()})
    for name in ('source-manifest.txt','public-source.txt','public-image.txt','matrix-hashes.txt','matrix-identity.txt','SHA256SUMS'):
        files['ocr-raw/PROVENANCE/'+name]=a[name]
    for name in ('mode-engine.mjs','profile.worker.js'):
        files['ocr-raw/'+name]=(ROOT/'labs/ocr-raw-wasm'/name).read_bytes()
    # Retain independent exact model distribution/quantization evidence, without changing model bytes.
    evidence_root=ROOT/'labs/g18-model-lineage'
    comparison=(evidence_root/'training-state-evidence.json').read_bytes()
    report=json.loads(comparison)
    ensure({r['language'] for r in report['models']}==set(MODEL),'Model comparison languages')
    model_records={r['path'].split('/')[-1].split('.')[0]:r for r in read_json(ROOT/'docs/PUBLIC-LINKED-PROVENANCE.json')['models']}
    for row in report['models']:
        raw=model_records[row['language']]['uncompressedSha256']
        ensure(row['nonTrainingStateBytesExact'] is True and row['nonTrainingMutationDenied'] is True and row['rawTargetSha256']==row['normalizedComparisonSha256']==raw and len(row['trainingFlags'])==13,'Model comparison evidence')
    license=(ROOT/'docs/third-party/TESSERACT-MODEL-UPSTREAM-LICENSE.txt').read_bytes()
    ensure(hashlib.sha1(b'blob '+str(len(license)).encode()+b'\0'+license).hexdigest()=='d9a10c0d8e868ebf8da0b3dc95bb0be634c34bfe','Upstream model license')
    files.update({'ocr-raw/PROVENANCE/MODEL-TRAINING-STATE-EVIDENCE.json':comparison,'ocr-raw/PROVENANCE/MODEL-CONVERSION-EVIDENCE.json':(evidence_root/'conversion-evidence.json').read_bytes(),'ocr-raw/LICENSES/MODEL-UPSTREAM-LICENSE.txt':license})
    return base,files
def sbom(args,archives,n):
    with __import__('tempfile').TemporaryDirectory() as temp:
        path=pathlib.Path(temp)/'base.json'
        subprocess.run([sys.executable,str(ROOT/'tools/vendor-sbom.py'),'--vendor',str(args.base_vendor),'--output',str(path)],check=True,cwd=ROOT)
        bom=read_json(path)
    old={c['bom-ref'] for c in bom['components'] if c['name'] in LEGACY or c['bom-ref'].startswith(('bookhaven:linked:tesseract.js:', 'bookhaven:linked:tesseract.js-core:'))}
    ensure(len(old)==21,'Legacy SBOM population changed')
    bom['components']=[c for c in bom['components'] if c['bom-ref'] not in old]
    for c in bom['components']:
        if c.get('name') in ('Tessdata eng','Tessdata spa'):
            lang=c['name'].split()[-1];prov=json.loads(n[f'Models/{lang}-provenance.json'])
            c['hashes']=[{'alg':'SHA-256','content':prov['modelSHA256']}]
            c['properties']=[{'name':'bookhaven:provenance-status','value':'exact distributor Git blob; integerization reproduces non-training-state bytes, 13 state flags differ; historical training implementation UNKNOWN'}]
            c['externalReferences']=[{'type':'vcs','url':prov['sourceURL']}]
    bom['dependencies']=[{'ref':d['ref'],'dependsOn':[r for r in d['dependsOn'] if r not in old]} for d in bom['dependencies'] if d['ref'] not in old]
    rows={'libtesseract.a':('Tesseract','5.5.6','Apache-2.0','fd17c671c51d6f752f5497345b8cd789297042a6'),'libleptonica.a':('Leptonica','1.88.0','BSD-2-Clause with source notices','c493a776e6bc6cfb1d8d15152a0b74f3d15b33fd')}
    for archive,members in archives.items():
        name,version,license,revision=rows.get(archive,(archive,None,'Conservative Emscripten / musl / LLVM notices','9eff02bc816c50ab0e3b70a3bd5b72a8dc2893a2'))
        ref='bookhaven:ocr-linked:'+archive
        c={'type':'library','bom-ref':ref,'name':name,'licenses':[{'license':{'name':license}}],'properties':[{'name':'bookhaven:pre-optimization-map-members','value':str(len(members))},{'name':'bookhaven:source-revision','value':revision},{'name':'bookhaven:provenance-status','value':'observed archive members; source notices retained, final compiler/header closure partial'}]}
        if version:c['version']=version
        bom['components'].append(c)
    bom['components'].append({'type':'library','bom-ref':ID,'name':'BookHaven raw OCR stage','version':'5.5.6','hashes':[{'alg':'SHA-256','content':CORE['bookhaven-raw-plain.wasm'][1]}],'properties':[{'name':'bookhaven:hash-scope','value':'WASM bytes; separate glue hash in profile lock'}]})
    bom['dependencies'].append({'ref':ID,'dependsOn':['bookhaven:ocr-linked:'+x for x in archives]+[c['bom-ref'] for c in bom['components'] if c['name'].startswith('@tesseract.js-data/')]})
    next(d for d in bom['dependencies'] if d['ref']=='bookhaven:public-runtime')['dependsOn'].append(ID)
    bom['metadata']['component']['name']='BookHaven experimental raw OCR stage'
    bom['metadata']['properties']=[{'name':'bookhaven:coverage','value':'PARTIAL: private stage only; compiler/header closure, historical model training provenance and APK inventory pending'},{'name':'bookhaven:cve-assessment','value':'NOT_RUN for this exact stage; old OCR runtime absent only here'}]
    refs=[c['bom-ref'] for c in bom['components']]+['bookhaven:public-runtime']
    ensure(len(refs)==len(set(refs)) and all(d['ref'] in refs and all(x in refs for x in d['dependsOn']) for d in bom['dependencies']),'SBOM reference integrity')
    return encoded(bom)
def derived_file_row(path,record,base):
    if path.startswith('ocr-raw/models/'):
        original=path.replace('ocr-raw/','ocr/',1)
        row=next(x for x in base['files'] if x['path']==original)
        return {**row,'path':path}
    component='BookHaven QA adapter' if path.endswith(('/mode-engine.mjs','/profile.worker.js')) else ID
    return {'path':path,'component':component,**record}
def profile(args):
    a,n,archives=inputs(args);base,files=vendor_payload(args,a,n)
    meta={'profile':ID,'scope':'HOLD: isolated synthetic stage, no release or public distribution','inputZipsSha256':PINS,'baseVendorLockSha256':sha((ROOT/'docs/PUBLIC-VENDOR-LOCK.json').read_bytes()),'baseLinkedProvenanceSha256':sha((ROOT/'docs/PUBLIC-LINKED-PROVENANCE.json').read_bytes()),'linkedArchiveMembers':{k:len(v) for k,v in archives.items()},'linkedSourceUnits':200,'sourceNoticeLedgerRows':465,'modelUpstreamTrainingCommit':None,'modelDistributionCommit':'b86746569320a6103cea84cc2b8d9ee74f0f45d3','modelQuantizationEvidenceSha256':sha(files['ocr-raw/PROVENANCE/MODEL-TRAINING-STATE-EVIDENCE.json']),'compilerHeaderClosure':'PARTIAL','files':{k:record(v) for k,v in sorted(files.items())}}
    derived={k:v for k,v in meta['files'].items() if k.startswith('ocr-raw/')}
    kept=[r for r in base['files'] if not r['path'].startswith('ocr/')]
    lock={'schema':1,'baseVendorLockSha256':meta['baseVendorLockSha256'],'scope':meta['scope'],'npmComponents':[c for c in base['components'] if c['name'] not in LEGACY],'derivedArtifact':{'id':ID,'sourceRevision':IDENTITY.split()[0],'core':CORE},'files':kept+[derived_file_row(k,v,base) for k,v in derived.items()]}
    prov=read_json(ROOT/'docs/PUBLIC-LINKED-PROVENANCE.json');prov['linked']=[r for r in prov['linked'] if r['parent'] not in LEGACY];prov['ocrDerivedProfile']={'id':ID,'archiveMembers':meta['linkedArchiveMembers'],'noticeManifestSha256':sha(n['NOTICE-MANIFEST.json']),'models':{lang:json.loads(n[f'Models/{lang}-provenance.json']) for lang in MODEL},'modelQuantizationEvidenceSha256':meta['modelQuantizationEvidenceSha256'],'modelTrainingCommit':None,'implicitCompilerInputs':'PARTIAL','oldOcrRuntime':'absent only in exact stage'}
    outputs={'PUBLIC-VENDOR-LOCK.json':encoded(lock),'PUBLIC-LINKED-PROVENANCE.json':encoded(prov),'public-runtime.cdx.json':sbom(args,archives,n)}
    meta['metadataFiles']={k:record(v) for k,v in outputs.items()}
    return meta,{**{'prototype/vendor/'+k:v for k,v in files.items()},**outputs}
def verify(root,files):
    ensure(root.is_dir() and not root.is_symlink(),'Profile absent')
    actual={}
    for p in root.rglob('*'):
        ensure(not p.is_symlink(),'Stage symlink')
        if p.is_file():actual[p.relative_to(root).as_posix()]=p
    ensure(set(actual)==set(files),'Stage inventory mismatch')
    for k,v in files.items():ensure(actual[k].read_bytes()==v,'Stage mismatch: '+k)
def main():
    p=argparse.ArgumentParser()
    for k in ('a','b','evidence-a','evidence-b','notices','base-vendor','out'):p.add_argument('--'+k,type=pathlib.Path,required=True)
    p.add_argument('--verify-existing',action='store_true');p.add_argument('--emit-lock',type=pathlib.Path);a=p.parse_args()
    ensure(not(a.emit_lock and a.verify_existing),'Cannot emit lock while verifying')
    meta,files=profile(a)
    if a.emit_lock:
        ensure(not a.emit_lock.exists(),'Lock output already exists');a.emit_lock.write_bytes(encoded(meta))
    else:ensure(meta==read_json(LOCK),'Derived profile lock differs')
    files['OCR-DERIVED-PROFILE-LOCK.json']=encoded(meta)
    if not a.verify_existing:
        ensure(not a.out.exists(),'Stage must be new')
        for name,data in files.items():
            dest=a.out/name;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(data)
    verify(a.out,files)
    print(f'PASS exact isolated OCR profile: {len(files)} paths, 425 archive members; HOLD')
if __name__=='__main__':main()
