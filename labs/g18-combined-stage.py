from pathlib import Path
import argparse,hashlib,json,zipfile
def sha(b):return hashlib.sha256(b).hexdigest()
def enc(x):return (json.dumps(x,sort_keys=True,separators=(',',':'))+'\n').encode()
def req(x,msg):
 if not x:raise ValueError(msg)
def tree(p):
 req(p.is_dir() and not p.is_symlink(),'stage root')
 out={}
 for f in p.rglob('*'):
  req(not f.is_symlink(),'symlink')
  if f.is_file():out[f.relative_to(p).as_posix()]=f.read_bytes()
 return out
def rec(b):return {'size':len(b),'sha256':sha(b)}
def inventory(t):return {k:rec(v) for k,v in t.items()}
def read_json(t,k):return json.loads(t[k])
def write_zip(p,files):
 req(not p.exists(),'existing ZIP')
 with zipfile.ZipFile(p,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
  for k,v in sorted(files.items()):
   i=zipfile.ZipInfo(k,(1980,1,1,0,0,0));i.external_attr=0o100644<<16;i.compress_type=zipfile.ZIP_DEFLATED;z.writestr(i,v)
 with zipfile.ZipFile(p) as z:
  req(z.namelist()==sorted(files) and z.testzip() is None,'ZIP exact inventory')
  req(all(z.read(k)==v for k,v in files.items()),'ZIP bytes')
 return sha(p.read_bytes())
RAR='bookhaven:libarchive-rar-only@3.8.12'
OCR='bookhaven:ocr-raw@5.5.6'
PREFIX='prototype/vendor/'
OMIT={'pdfjs/wasm/quickjs-eval.js','pdfjs/wasm/quickjs-eval.wasm'}
def compose(rar,ocr):
 r=tree(rar);o=tree(ocr)
 req(len(r)==393 and sha(enc(inventory(r)))=='4d7ae8e58c79d0fb94b7e2375319582d6ffd57dbc1efe7afb01112ab6ad60474','RAR input identity')
 # OCR historical exact profile independently validated by restore-derived-profile; lock itself anchored to committed source.
 lock=Path(__file__).resolve().parents[1]/'docs/OCR-DERIVED-PROFILE-LOCK.json'
 meta=read_json(o,'OCR-DERIVED-PROFILE-LOCK.json');req(meta==json.loads(lock.read_bytes()),'OCR profile identity')
 ov={k.removeprefix(PREFIX):v for k,v in o.items() if k.startswith(PREFIX)}
 req(inventory(ov)==meta['files'],'OCR vendor inventory')
 req(all(rec(o[k])==v for k,v in meta['metadataFiles'].items()),'OCR metadata')
 rv={k.removeprefix(PREFIX):v for k,v in r.items() if k.startswith(PREFIX)}
 rlock=read_json(r,'PUBLIC-VENDOR-LOCK.json');olock=read_json(o,'PUBLIC-VENDOR-LOCK.json')
 req(inventory(rv)=={x['path']:{'size':x['size'],'sha256':x['sha256']} for x in rlock['files']},'RAR vendor inventory')
 files={k:v for k,v in rv.items() if not k.startswith('ocr/') and k not in OMIT}
 for k,v in ov.items():
  if k.startswith('ocr-raw/'):req(k not in files,'OCR collision');files[k]=v
  elif not k.startswith('libarchive-r49/') and k not in OMIT:req(files[k]==v,'shared input divergence')
 req(OMIT<=set(rv) and not OMIT&set(files),'QuickJS omission')
 req(all('pdfjs/wasm/'+x in files for x in ['LICENSE_QUICKJS','LICENSE_PDFJS_QUICKJS']),'QuickJS notices')
 rows={x['path']:x for x in rlock['files'] if not x['path'].startswith('ocr/') and x['path'] not in OMIT}
 rows.update({x['path']:x for x in olock['files'] if x['path'].startswith('ocr-raw/')})
 req(inventory(files)=={k:{'size':v['size'],'sha256':v['sha256']} for k,v in rows.items()},'combined vendor lock')
 rb=read_json(r,'SBOM.cdx.json');ob=read_json(o,'public-runtime.cdx.json')
 # OCR profile base has wider exact PDF provenance; keep it, replace all old libarchive rows by proven RAR subset.
 old_rar={c['bom-ref'] for c in ob['components'] if ('libarchive' in c['bom-ref'] or c['name'] in ('zlib','bzip2'))}
 quick={'bookhaven:linked:pdfjs-dist:QuickJS'}
 keep={c['bom-ref']:c for c in ob['components'] if c['bom-ref'] not in old_rar|quick}
 keep.update({c['bom-ref']:c for c in rb['components'] if c['bom-ref']==RAR or c['bom-ref'].startswith('bookhaven:rar-')})
 root=ob['metadata']['component']['bom-ref'];refs=set(keep)|{root}
 deps={}
 for d in ob['dependencies']+rb['dependencies']:
  if d['ref'] in refs:deps.setdefault(d['ref'],set()).update(x for x in d['dependsOn'] if x in refs)
 deps.setdefault(root,set()).update([RAR,OCR])
 ob['components']=list(keep.values());ob['dependencies']=[{'ref':k,'dependsOn':sorted(v)} for k,v in sorted(deps.items())]
 ob['metadata']['component']['name']='BookHaven isolated selected RAR/OCR/QuickJS omission vendor stage'
 ob['metadata']['properties']=[{'name':'bookhaven:coverage','value':'PARTIAL: qcms original retained pending exact candidate bytes; APK and residual CVE not proven'}]
 prov=read_json(o,'PUBLIC-LINKED-PROVENANCE.json');prov['libarchive']=read_json(r,'PUBLIC-LINKED-PROVENANCE.json')['libarchive'];prov['quickjsDisposition']={'omitted':sorted(OMIT),'noticesRetained':True,'scope':'tested stage only'}
 out={PREFIX+k:v for k,v in files.items()}
 out['PUBLIC-VENDOR-LOCK.json']=enc({'schema':1,'scope':'HOLD: combined synthetic vendor stage only','files':[rows[k] for k in sorted(rows)],'derivedArtifacts':[read_json(r,'PROFILE.json'),olock['derivedArtifact']]})
 out['PUBLIC-LINKED-PROVENANCE.json']=enc(prov);out['SBOM.cdx.json']=enc(ob)
 out['PROFILE.json']=enc({'schema':1,'scope':'HOLD, not APK/distribution','rarInput':sha(enc(inventory(r))),'ocrInput':sha(enc(inventory(o))),'quickjsOmitted':sorted(OMIT),'qcms':'original retained; reproducible candidate bytes not local','files':inventory(out)})
 return out
def main():
 p=argparse.ArgumentParser();[p.add_argument(x,type=Path) for x in ('rar','ocr','out','zip')];a=p.parse_args()
 f=compose(a.rar,a.ocr);a.out.mkdir(exist_ok=False)
 for k,v in sorted(f.items()):
  p=a.out/k;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(v)
 req(tree(a.out)==f,'output tree');print('PASS',len(f),'files',sha(enc(inventory(f))),'ZIP',write_zip(a.zip,f))
if __name__=='__main__':main()



