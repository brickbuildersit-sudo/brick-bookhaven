#!/usr/bin/env python3
"""Compare independent selected host builds and emit a complete package inventory,
native dependency SBOM, and attribution overlay; no install, no retail sources.
"""
import argparse,hashlib,json,pathlib,zipfile,io,struct,xml.etree.ElementTree as ET,re
import importlib.util
spec=importlib.util.spec_from_file_location('combined',pathlib.Path(__file__).with_name('g18-combined-stage.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
ROOT=pathlib.Path(__file__).resolve().parents[1];P='assets/prototype/'
def unzip(p):
 with zipfile.ZipFile(p) as z:
  names=z.namelist();m.req(len(names)==len(set(names)) and z.testzip() is None,'APK exact inventory')
  return {k:z.read(k) for k in names}
def dex_classes(b):
 m.req(b.startswith(b'dex\n') and len(b)>=112,'DEX')
 sc,so,tc,to=struct.unpack_from('<IIII',b,56);cc,co=struct.unpack_from('<II',b,96)
 strings=[]
 for i in range(sc):
  p=struct.unpack_from('<I',b,so+4*i)[0]
  while b[p]&0x80:p+=1
  p+=1;end=b.index(0,p);strings.append(b[p:end])
 types=[strings[struct.unpack_from('<I',b,to+4*i)[0]] for i in range(tc)]
 return {types[struct.unpack_from('<I',b,co+32*i)[0]].decode('ascii')[1:-1]+'.class' for i in range(cc)}
def archive_classes(b):
 with zipfile.ZipFile(io.BytesIO(b)) as z:return {n for n in z.namelist() if n.endswith('.class') and not n.startswith('META-INF/') and n!='module-info.class'}
def classjar(path):
 b=path.read_bytes()
 if path.suffix=='.aar':
  with zipfile.ZipFile(io.BytesIO(b)) as z:return z.read('classes.jar')
 return b
def maven(deps,sources,apk):
 lock=json.loads((ROOT/'android-build/lab/g17-webkit/dependencies.lock.json').read_bytes());rows=lock['artifacts'];m.req(len(rows)==28,'28 locked artifacts')
 source_manifest=json.loads((sources/'audit.json').read_bytes());m.req(source_manifest==json.loads((ROOT/'docs/G18-MAVEN-SOURCE-INVENTORY.json').read_bytes()),'exact published source inventory');source_rows={r['coordinate']:r for r in source_manifest}
 classes=dex_classes(apk['classes.dex']);result=[];notices={};covered=set();poms={}
 for a in rows:
  b=(deps/a['file']).read_bytes();m.req(m.rec(b)=={'sha256':a['sha256'],'size':a['bytes']},'Maven artifact exact '+a['file'])
  if a['file'].endswith('.pom'):
   poms[a['coordinate']]=b;notices['pom/'+a['file']]=b
 for a in rows:
  if not a['file'].endswith(('.jar','.aar')):continue
  c=a['coordinate'];group,artifact,version=c.split(':');pom=poms[c];root=ET.fromstring(pom);n={'m':'http://maven.apache.org/POM/4.0.0'}
  lic=[x.findtext('m:name',namespaces=n) for x in root.findall('.//m:licenses/m:license',n)];m.req(lic and all('Apache' in x and '2.0' in x for x in lic),'POM Apache-2.0 declaration')
  listed=archive_classes(classjar(deps/a['file']));present=listed&classes
  if a['runtime']:
   m.req(c in source_rows and source_rows[c]['source']=='EXACT_PUBLISHED_COORDINATE_SOURCE_JAR','published source missing '+c)
   sr=source_rows[c];sp=sources/(a['file'].rsplit('.',1)[0]+'-sources.jar');m.req(m.sha(sp.read_bytes())==sr['sha256'],'source JAR identity '+c)
   m.req(len(present)>0,'D8 runtime class mapping absent '+c);covered|=present
   notices['headers/'+a['file']+'.txt']=('\n'.join(sr['distinctHeaderLines'])+'\n').encode()
   with zipfile.ZipFile(sp) as z:
    for name,sha in sr['noticeFiles'].items():
     b=z.read(name);m.req(m.sha(b)==sha,'source notice hash');notices['source-notices/'+a['file']+'/'+name]=b
   with zipfile.ZipFile(deps/a['file']) as z:
    for name in z.namelist():
     if re.search(r'LICENSE|NOTICE|COPYING',name,re.I) and not name.endswith('/'):notices['artifact-notices/'+a['file']+'/'+name]=z.read(name)
  else:sr=None;m.req(not present,'compile-only classes unexpectedly in DEX')
  declared=[]
  for x in root.findall('m:dependencies/m:dependency',n):
   g=x.findtext('m:groupId',namespaces=n);ar=x.findtext('m:artifactId',namespaces=n);ver=x.findtext('m:version',namespaces=n);scope=x.findtext('m:scope',default='compile',namespaces=n)
   if scope in ('compile','runtime') and x.findtext('m:optional',default='false',namespaces=n)!='true':declared.append({'group':g,'artifact':ar,'version':ver})
  result.append({'coordinate':c,'ref':f'pkg:maven/{group}/{artifact}@{version}','artifact':a,'pomSHA256':m.sha(pom),'license':'Apache-2.0','source':sr,'inputClasses':len(listed),'dexClasses':len(present),'inputClassesNotInDex':sorted(listed-present),'presentClassSHA256':m.sha(m.enc(sorted(present))),'declaredDependencies':declared})
 apache=next(b for k,b in notices.items() if k.endswith('META-INF/androidx/webkit/webkit/LICENSE.txt'));m.req(b'Apache License' in apache and b'Version 2.0' in apache,'actual Apache license');notices['APACHE-2.0.txt']=apache
 not_mapped=classes-covered
 return result,notices,classes,not_mapped,rows
def canonical_zip(files):
 p=io.BytesIO()
 with zipfile.ZipFile(p,'w',compression=zipfile.ZIP_STORED) as z:
  for k,b in sorted(files.items()):
   i=zipfile.ZipInfo(k,(2000,1,1,0,0,0));i.external_attr=0o100644<<16;i.compress_type=zipfile.ZIP_STORED;z.writestr(i,b)
 return p.getvalue()
def compose(apk,rows,notices,classes,unmapped,lockrows,owned,synthetic):
 bom=json.loads(apk[P+'SBOM.cdx.json']);vendor=bom['metadata']['component'];vendor['type']='library'
 root='bookhaven:selected-native-lab54';native='bookhaven:lab54-owned-dex'
 bom['components'].append(vendor);bom['metadata']['component']={'type':'application','name':'BookHaven selected synthetic native LAB54','bom-ref':root}
 bom['metadata']['properties']=[{'name':'bookhaven:scope','value':f'actual synthetic APK DEX, resources and {sum(k.startswith(P+"vendor/") for k in apk)} selected vendor files; no Android runtime, OS provider/environment excluded'}]
 bom['components'].append({'type':'file','name':'classes.dex (combined native code and dependencies)','bom-ref':native,'hashes':[{'alg':'SHA-256','content':m.sha(apk['classes.dex'])}]})
 refmap={':'.join(r['coordinate'].split(':')[:2]):r['ref'] for r in rows if r['artifact']['runtime']}
 deps={d['ref']:set(d['dependsOn']) for d in bom['dependencies']}
 for r in rows:
  if not r['artifact']['runtime']:continue
  a=r['artifact'];bom['components'].append({'type':'library','name':r['coordinate'].split(':')[1],'group':r['coordinate'].split(':')[0],'version':r['coordinate'].split(':')[2],'bom-ref':r['ref'],'purl':r['ref'],'hashes':[{'alg':'SHA-256','content':a['sha256']}],'licenses':[{'expression':'Apache-2.0'}],'properties':[{'name':'bookhaven:source-jar-sha256','value':r['source']['sha256']},{'name':'bookhaven:dex-class-count','value':str(r['dexClasses'])},{'name':'bookhaven:hash-scope','value':'verified Maven input artifact (not DEX bytes)'}]})
  deps[r['ref']]={refmap[k] for x in r['declaredDependencies'] if (k:=x['group']+':'+x['artifact']) in refmap}
 deps[root]={vendor['bom-ref'],native};deps[native]=set(refmap.values())
 refs={c['bom-ref'] for c in bom['components']}|{root};m.req(len(refs)==len(bom['components'])+1 and all(k in refs and v<=refs for k,v in deps.items()),'package SBOM reference graph')
 bom['dependencies']=[{'ref':k,'dependsOn':sorted(v)} for k,v in sorted(deps.items())]
 additions={P+'PACKAGE-SBOM.cdx.json':m.enc(bom),P+'NATIVE-DEPENDENCY-NOTICES.zip':canonical_zip(notices),P+'NATIVE-DEPENDENCY-INPUTS.json':m.enc({'scope':'28 exact Maven files, 12 runtime artifacts, 2 compile-only; source archives retained separately','lock':lockrows,'components':rows,'dexClassCount':len(classes),'classesNotMappedToRuntimeInput':sorted(unmapped),'ownedCompiledClasses':sorted(owned),'d8SyntheticClassNames':sorted(synthetic)})}
 m.req(not set(additions)&set(apk),'package metadata collision')
 additions[P+'PACKAGE-BUILD-MANIFEST.json']=m.enc({'schema':1,'scope':'Selected synthetic actual host, native default transcript not activated, no release','package':'org.brick.bookhaven.nativegamelab54','runtimeSelection':{'RAR':'libarchive3.8.12 RAR-only','OCR':'Tesseract5.5.6 Leptonica patched raw','qcms':'Rust locked replacement','QuickJS':'two omitted files','Liberation':'unmodified original with source inside APK' if 'assets/prototype/vendor/pdfjs/standard_fonts/SOURCES/fonts-liberation_1.07.4.orig.tar.gz' in apk else 'historical modified Mozilla TTF; HOLD'},'preMetadataEntries':m.inventory(apk),'packageMetadataEntries':m.inventory(additions),'selfHash':'external normalized APK receipt'})
 return {**apk,**additions}
def main():
 p=argparse.ArgumentParser();[p.add_argument(k,type=pathlib.Path) for k in ('a','b','deps','sources','outa','outb','report')];a=p.parse_args()
 fa=unzip(a.a);fb=unzip(a.b);is_original='assets/prototype/vendor/pdfjs/standard_fonts/SOURCES/fonts-liberation_1.07.4.orig.tar.gz' in fa;m.req(fa==fb and len(fa)==(504 if is_original else 499),'independent exact unsigned preimages');
 if is_original:m.req(m.sha(fa['assets/prototype/vendor/pdfjs/standard_fonts/SOURCES/fonts-liberation_1.07.4.orig.tar.gz'])=='ad98b7498dc2992f7f0868f79b65ce4a720a3acdb63ab3f1f1cb6881117a5406','font source present')
 rows,notices,classes,unmapped,lock=maven(a.deps,a.sources,fa)
 oa=archive_classes((a.a.parent/'lab-code.jar').read_bytes());ob=archive_classes((a.b.parent/'lab-code.jar').read_bytes());m.req(oa==ob and oa<=unmapped,'owned class mapping');synthetic=unmapped-oa;m.req(all('ExternalSynthetic' in x for x in synthetic),'unmapped non-synthetic class');
 x=compose(fa,rows,notices,classes,unmapped,lock,oa,synthetic);y=compose(fb,rows,notices,classes,unmapped,lock,ob,synthetic);m.req(x==y,'independent overlay entries')
 ba=canonical_zip(x);bb=canonical_zip(y);m.req(ba==bb,'normalized unsigned package')
 for p,b in ((a.outa,ba),(a.outb,bb)):
  m.req(not p.exists(),'fresh output');p.write_bytes(b)
 report={'baseEntryCount':len(fa),'entryCount':len(x),'normalizedUnsignedSHA256':m.sha(ba),'bytes':len(ba),'dexSHA256':m.sha(fa['classes.dex']),'resourcesSHA256':m.sha(fa['resources.arsc']),'packageSbom':json.loads(x[P+'PACKAGE-SBOM.cdx.json']),'metadataHashes':{k:m.rec(v) for k,v in x.items() if k not in fa},'mavenRuntimeCount':sum(r['artifact']['runtime'] for r in rows),'dexClasses':len(classes),'unmappedClasses':len(unmapped),'ownedClasses':len(oa),'syntheticClasses':len(synthetic),'components':rows}
 a.report.write_bytes(m.enc(report));print('PASS independent normalized unsigned package',report['normalizedUnsignedSHA256'],report['entryCount'],'entries',report['dexClasses'],'DEX classes',report['unmappedClasses'],'not mapped to input')
if __name__=='__main__':main()

