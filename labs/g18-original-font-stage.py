#!/usr/bin/env python3
"""Select original unmodified Liberation1.07.4 bytes with accompanying source and exact notices."""
import argparse,hashlib,json,pathlib,tarfile,importlib.util
spec=importlib.util.spec_from_file_location('selected',pathlib.Path(__file__).with_name('g18-selected-stage.py'));s=importlib.util.module_from_spec(spec);spec.loader.exec_module(s);m=s.m
P='prototype/vendor/pdfjs/standard_fonts/'
ORIGINAL='61a7e2b6742a43c73e8762cdfeaf6dfcf9abdd2cfa0b099a9854d69bc4cfee5c'
FONTS={'Regular':'fc977b8f8a736c45ee4126383d0b8a929af7d4f4a9c4a1c974ed5a32387db822','Bold':'32f8698422f13692f85b57b32b72d726e0aae3190a7cef0b5c10a8e36ef82845','Italic':'36c6d220d11c157f499c0371f2b2aa29a4ef2aa868b6b93564d8d460ae2ffad3','BoldItalic':'cba635aca7f71a00faffe7e89a2301fbb1bb9739b4ac44329ccaf90d622b5fe3'}
def compose(base,original):
 f=m.tree(base);m.req(len(f)==319 and m.sha(m.enc(m.inventory(f)))=='39f9274b4c17b1c0ab1a74c8d4b5415b858f7d6dc356955a88fe0ba8017c7644','selected old font preimage')
 s.pinned(original,ORIGINAL);m.req(m.sha(f['sources/liberation/fonts-liberation_1.07.4.orig.tar.gz'])==s.FONT,'corresponding source identity')
 with tarfile.open(original) as t:
  for name,expected in FONTS.items():
   key='LiberationSans-'+name+'.ttf';raw=t.extractfile('liberation-fonts-ttf-1.07.4/'+key).read();m.req(m.sha(raw)==expected,'original font identity');f[P+key]=raw
  for name in ('COPYING','License.txt'):
   raw=t.extractfile('liberation-fonts-ttf-1.07.4/'+name).read();m.req(raw==f['sources/liberation/'+name],'original binary/source license equality')
 for name in ('fonts-liberation_1.07.4.orig.tar.gz','fonts-liberation_1.07.4-1.dsc','COPYING','License.txt'):
  f[P+'SOURCES/'+name]=f['sources/liberation/'+name]
 scope='Selected unmodified upstream Liberation Sans 1.07.4 TTF; exact original binary archive and corresponding original source version with build scripts and GPL2+exception retained inside APK; app XFA disabled; no legal certification.'
 f[P+'SOURCES/README.txt']=(scope+'\nSource SHA256 '+s.FONT+'\nOriginal binary archive SHA256 '+ORIGINAL+'\nOriginal source Debian archive URL https://archive.debian.org/debian/pool/main/f/fonts-liberation/fonts-liberation_1.07.4.orig.tar.gz\nOriginal binary archive mirror URL https://archlinux.nic.cz/adelie/source/archive/ttf-liberation-2.00.5/liberation-fonts-ttf-1.07.4.tar.gz\n').encode()
 lock=m.read_json(f,'PUBLIC-VENDOR-LOCK.json')
 for row in lock['files']:
  key='prototype/vendor/'+row['path']
  if key.startswith(P+'LiberationSans-') and key.endswith('.ttf'):
   row.update(m.rec(f[key]));row.update({'component':'bookhaven:liberation-original@1.07.4','sourceMember':key.removeprefix(P),'sourceArchiveSHA256':ORIGINAL})
 for k,b in f.items():
  if k.startswith(P+'SOURCES/'):
   lock['files'].append({'path':k.removeprefix('prototype/vendor/'),'component':'bookhaven:liberation-original@1.07.4','sourceMember':k.removeprefix(P),**m.rec(b)})
 lock['files'].sort(key=lambda x:x['path']);lock['derivedArtifacts'].append({'id':'bookhaven:liberation-original@1.07.4','binaryArchiveSHA256':ORIGINAL,'sourceSHA256':s.FONT,'fonts':FONTS})
 m.req(m.inventory({k.removeprefix('prototype/vendor/'):v for k,v in f.items() if k.startswith('prototype/vendor/')})=={x['path']:{'size':x['size'],'sha256':x['sha256']} for x in lock['files']},'font overlay exact vendor lock')
 f['PUBLIC-VENDOR-LOCK.json']=m.enc(lock)
 prov=m.read_json(f,'PUBLIC-LINKED-PROVENANCE.json');prov['liberationSource'].update({'originalBinaryArchiveSHA256':ORIGINAL,'originalUnmodifiedSelectedTTF':FONTS,'originalSourceAndLicenseIncludedInAPK':True,'scope':scope})
 f['PUBLIC-LINKED-PROVENANCE.json']=m.enc(prov)
 bom=m.read_json(f,'SBOM.cdx.json')
 for c in bom['components']:
  if c['name']=='Liberation Sans':
   c['hashes']=[{'alg':'SHA-256','content':ORIGINAL}];c['properties']=[{'name':'bookhaven:hash-scope','value':'exact upstream binary archive; four selected font hashes in vendor lock'},{'name':'bookhaven:corresponding-source-sha256','value':s.FONT},{'name':'bookhaven:provenance-status','value':scope}]
 f['SBOM.cdx.json']=m.enc(bom);f.pop('PROFILE.json')
 f['PROFILE.json']=m.enc({'scope':'HOLD, not APK/distribution','schema':3,'qcms':'exact private A/B candidate','font':'original unmodified 1.07.4 with corresponding source','files':m.inventory(f)})
 return f
def main():
 p=argparse.ArgumentParser();[p.add_argument(x,type=pathlib.Path) for x in ('base','original','out','zip')];a=p.parse_args();f=compose(a.base,a.original);a.out.mkdir(exist_ok=False)
 for k,v in sorted(f.items()):
  p=a.out/k;p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(v)
 m.req(m.tree(a.out)==f,'output tree');print('PASS',len(f),'files',m.sha(m.enc(m.inventory(f))),'ZIP',m.write_zip(a.zip,f))
if __name__=='__main__':main()

