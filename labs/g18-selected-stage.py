#!/usr/bin/env python3
"""Extend exact combined isolated vendor profile with privately rebuilt qcms and source notices."""
import argparse,hashlib,json,pathlib,zipfile,tarfile,importlib.util
spec=importlib.util.spec_from_file_location('combined',pathlib.Path(__file__).with_name('g18-combined-stage.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
P='prototype/vendor/'
OLD='663d86126d5f5fcb1c61490f94353e2a8375660b8c5498ab3ebab5a34b08800e'
NEW='947cb927e63cc0e67ca74249fc5839b1fdf8fbd4a4f601c4bffd9fa5bfd46622'
GLUE='2f7d40e0c5c625d0209292a472ec25aef536cddc81f27262254737157ffdbe1d'
PACK='e9707523c5c92c30f004c4dfa05d2473af2964d0fa5e1c506f0673bacdf61d81'
NOTICE='c8ad8e40b35e2de94fefcdacf06b6cf73c2f48c94defec1e47a85f8b309eea0b'
FONT='ad98b7498dc2992f7f0868f79b65ce4a720a3acdb63ab3f1f1cb6881117a5406'
DSC='bb76e62b5ffea2855fd4ad1215d80ed2ba71cbeabcd0acbe8fdc3ebe1dd6c4cf'
FONTS={'Bold':'ee2371540417ffbc652745b059effa260430179f','BoldItalic':'42b5717ddb92dc6e85edc72fb5c3a798b380902e','Italic':'0cf61263494608cbf1fccecce606bc01a247d1e4','Regular':'366d1489cdde3523e488ed1ee85583618fb0c120'}
def pinned(p,identity):
 b=p.read_bytes();m.req(m.sha(b)==identity,'input identity '+p.name);return b
def unpack(p,identity):
 b=pinned(p,identity)
 with zipfile.ZipFile(p) as z:
  names=z.namelist();m.req(len(names)==len(set(names)) and z.testzip() is None,'ZIP inventory')
  m.req(all(not n.startswith('/') and '..' not in pathlib.PurePosixPath(n).parts and '\\' not in n for n in names),'ZIP paths')
  return b,{n:z.read(n) for n in names}
def compose(base,payload,notices,font,dsc):
 f=m.tree(base);m.req(len(f)==305 and m.sha(m.enc(m.inventory(f)))=='fa104f74469c9c53e3b80a76dd2d977ec3599f474963554bacb036305bc4a818','combined preimage')
 _,p=unpack(payload,PACK);nbytes,n=unpack(notices,NOTICE)
 expected={f'{slot}/{name}' for slot in ('a','b') for name in ('qcms_bg.wasm','qcms.js')}
 m.req(set(p)==expected|{'SHA256SUMS'},'payload exact members')
 for slot in ('a','b'):
  m.req(m.sha(p[f'{slot}/qcms_bg.wasm'])==NEW and m.sha(p[f'{slot}/qcms.js'])==GLUE,'qcms payload hash')
 m.req(p['a/qcms_bg.wasm']==p['b/qcms_bg.wasm'] and p['a/qcms.js']==p['b/qcms.js'],'qcms A/B equality')
 m.req(m.sha(f[P+'pdfjs/wasm/qcms_bg.wasm'])==OLD,'original qcms')
 f[P+'pdfjs/wasm/qcms_bg.wasm']=p['a/qcms_bg.wasm']
 # Existing PDF.js worker glue is the tested glue; generated JS is evidence, not another executable in runtime.
 f[P+'pdfjs/wasm/QCMS-CANDIDATE-NOTICES.zip']=nbytes
 f[P+'pdfjs/wasm/QCMS-CANDIDATE-NOTICES.txt']=n['SOURCE-NOTICES.txt']
 f['sources/qcms/generated-glue.js']=p['a/qcms.js']
 f['sources/qcms/BUILD-SBOM.cdx.json']=n['BUILD-SBOM.cdx.json']
 f['sources/liberation/fonts-liberation_1.07.4.orig.tar.gz']=pinned(font,FONT)
 f['sources/liberation/fonts-liberation_1.07.4-1.dsc']=pinned(dsc,DSC)
 m.req(FONT.encode() in f['sources/liberation/fonts-liberation_1.07.4-1.dsc'],'Debian dsc source hash')
 for variant,expected in FONTS.items():
  b=f[P+'pdfjs/standard_fonts/LiberationSans-'+variant+'.ttf']
  m.req(hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()==expected,'exact PDF.js added font blob')
 with tarfile.open(font) as t:
  for name in ('COPYING','License.txt','Makefile','scripts/fontexport.pe','scripts/sfd2ttf.pe','scripts/ttf2sfd.pe','AUTHORS','ChangeLog'):
   b=t.extractfile('liberation-fonts-1.07.4/'+name).read();f['sources/liberation/'+name]=b
  for variant in FONTS:m.req(t.getmember('liberation-fonts-1.07.4/src/LiberationSans-'+variant+'.sfd').size>0,'font source SFD')
 lock=m.read_json(f,'PUBLIC-VENDOR-LOCK.json')
 for row in lock['files']:
  if row['path']=='pdfjs/wasm/qcms_bg.wasm':row.update(m.rec(p['a/qcms_bg.wasm']));row.update({'component':'bookhaven:qcms-runtime','sourceMember':'locked candidate private A/B; see notice and source evidence'})
 for name in ('QCMS-CANDIDATE-NOTICES.zip','QCMS-CANDIDATE-NOTICES.txt'):
  path='pdfjs/wasm/'+name;lock['files'].append({'path':path,'component':'bookhaven:qcms-runtime','sourceMember':name,**m.rec(f[P+path])})
 lock['files'].sort(key=lambda x:x['path'])
 lock['derivedArtifacts'].append({'id':'bookhaven:qcms-runtime','wasmSHA256':NEW,'generatedGlueSHA256':GLUE,'noticeSHA256':NOTICE,'originalSHA256':OLD,'sourceWrapper':'2ae4ee72334782928210ba4050e3e77d9b2d35be','compiler':'Rust 1.97.1; wasm-bindgen 0.2.126'})
 m.req(m.inventory({k.removeprefix(P):v for k,v in f.items() if k.startswith(P)})=={x['path']:{'size':x['size'],'sha256':x['sha256']} for x in lock['files']},'final vendor inventory')
 f['PUBLIC-VENDOR-LOCK.json']=m.enc(lock)
 prov=m.read_json(f,'PUBLIC-LINKED-PROVENANCE.json')
 prov['qcmsSelected']={'source':'2ae4ee72334782928210ba4050e3e77d9b2d35be','sha256':NEW,'noticeSHA256':NOTICE,'oldBinaryAbsent':True,'generatedGlueNotRuntime':True}
 prov['liberationSource']={'version':'1.07.4','sourceTarballSHA256':FONT,'dscSHA256':DSC,'originalPDFjsAddition':'34a2fa72c70ee8722a740d4d328d68df3c6ecc75','originalBlobs':FONTS,'scope':'Exact upstream-version source candidate and original notice/build scripts retained; source-to-binary reproduction and legal distribution still not certified'}
 f['PUBLIC-LINKED-PROVENANCE.json']=m.enc(prov)
 bom=m.read_json(f,'SBOM.cdx.json');q=json.loads(n['RUNTIME-SBOM.cdx.json'])
 old={'bookhaven:linked:pdfjs-dist:'+x for x in ('qcms','wasm-bindgen','Rust std/alloc')}
 bom['components']=[c for c in bom['components'] if c['bom-ref'] not in old]
 bom['components'].extend(q['components'])
 qroot=dict(q['metadata']['component']);qroot['type']='library';qroot['hashes']=[{'alg':'SHA-256','content':NEW}]
 bom['components'].append(qroot)
 for c in bom['components']:
  if c['name']=='Liberation Sans':c.setdefault('properties',[]).append({'name':'bookhaven:corresponding-source-candidate-sha256','value':FONT})
 deps={d['ref']:set(d['dependsOn'])-old for d in bom['dependencies'] if d['ref'] not in old}
 for d in q['dependencies']:deps[d['ref']]=set(d['dependsOn'])
 pdf='pkg:npm/pdfjs-dist@6.5.438';deps.setdefault(pdf,set()).add('bookhaven:qcms-runtime')
 refs={c['bom-ref'] for c in bom['components']}|{bom['metadata']['component']['bom-ref']}
 m.req(len(refs)==len(bom['components'])+1 and all(k in refs and v<=refs for k,v in deps.items()),'SBOM exact graph')
 bom['dependencies']=[{'ref':k,'dependsOn':sorted(v)} for k,v in sorted(deps.items())]
 bom['metadata']['properties']=[{'name':'bookhaven:coverage','value':'PARTIAL: selected RAR/OCR/qcms browser vendor profile, QuickJS absent, original fonts source candidate retained, Android APK and residual CVE/licensing assessment pending'}]
 f['SBOM.cdx.json']=m.enc(bom)
 f.pop('PROFILE.json')
 f['PROFILE.json']=m.enc({'scope':'HOLD, not APK/distribution','schema':2,'qcms':'exact private A/B candidate','files':m.inventory(f)})
 return f
def main():
 p=argparse.ArgumentParser();[p.add_argument(x,type=pathlib.Path) for x in ('base','payload','notices','font','dsc','out','zip')];a=p.parse_args();f=compose(a.base,a.payload,a.notices,a.font,a.dsc)
 a.out.mkdir(exist_ok=False)
 for k,v in sorted(f.items()):
  p=a.out/k;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(v)
 m.req(m.tree(a.out)==f,'output tree');print('PASS',len(f),'files',m.sha(m.enc(m.inventory(f))),'ZIP',m.write_zip(a.zip,f))
if __name__=='__main__':main()

