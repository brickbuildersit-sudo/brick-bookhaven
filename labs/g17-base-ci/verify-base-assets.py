#!/usr/bin/env python3
"""Exact base subset and APK member verification. Never substitutes selected G18 profile."""
import argparse,json,pathlib,hashlib,zipfile,struct
p=argparse.ArgumentParser();p.add_argument('stage',type=pathlib.Path);p.add_argument('--base',type=pathlib.Path);p.add_argument('--lock',type=pathlib.Path);p.add_argument('--apk',type=pathlib.Path);a=p.parse_args();s=a.stage
def sha(b):return hashlib.sha256(b).hexdigest()
def inv(root):
 assert root.is_dir() and not root.is_symlink()
 rows={}
 for f in sorted(root.rglob('*')):
  assert not f.is_symlink()
  if f.is_file():
   b=f.read_bytes();rows[f.relative_to(root).as_posix()]={'size':len(b),'sha256':sha(b)}
 return rows
def enc(x):return (json.dumps(x,sort_keys=True,separators=(',',':'))+'\n').encode()
assert (s/'synthetic-base-loopback-enabled').is_file() and not (s/'selected-vendor-static.json').exists() and not (s/'selected-vendor-overlay-required').exists()
manifest=s/'base-vendor-static.json';v=inv(s/'assets/prototype/vendor');asset=inv(s/'assets')
if a.base:
 assert a.lock and not manifest.exists()
 rows=json.loads(a.lock.read_bytes())['files']
 locked={r['path']:{'size':r['size'],'sha256':r['sha256']} for r in rows}
 assert len(locked)==235 and inv(a.base)==locked,'Full base public vendor mismatch'
 explicit={'page-flip/page-flip.mjs','fflate/index.mjs','fflate/LICENSE'}|{'libarchive-r49/'+x for x in ('bsdtar-core.wasm','LICENSE','LICENSE.wasm-zoo.txt','BUILDINFO.txt','provenance.json','sbom.cdx.json')}
 expected={k:r for k,r in locked.items() if k.startswith('pdfjs/') or k in explicit}
 assert v==expected,'Exact staged BASE vendor subset mismatch'
 fixtures={'legacy.pdf','legacy.txt','new.pdf','new.txt','new.cbz','new.epub','small4.cbr','small5.cbr'}
 assert {k.removeprefix('fixtures/') for k in asset if k.startswith('fixtures/')}==fixtures
 assert {k for k in asset if k.startswith('assets/')}=={'assets/r24/asset-manifest.json'}
 assert {k for k in asset if k.startswith('motion-assets/')}=={'motion-assets/flow-manifest.json'}
 assert not any(k.startswith(('prototype/vendor/ocr','prototype/vendor/pdfjs/wasm/QCMS-CANDIDATE')) for k in asset),'Unexpected derived profile'
 manifest.write_bytes(enc({'scope':'BASE-PUBLIC LAB58 only, not selected G18','baseLockSHA256':sha(a.lock.read_bytes()),'baseInventorySHA256':sha(enc(locked)),'stagedVendorFiles':v,'stageAssetFiles':asset}))
 print('PASS base public exact subset',len(v),'of',len(locked),'assets',len(asset))
else:
 m=json.loads(manifest.read_bytes());assert m['scope']=='BASE-PUBLIC LAB58 only, not selected G18' and v==m['stagedVendorFiles'] and asset==m['stageAssetFiles'],'Base stage drift'
 if a.apk:
  with zipfile.ZipFile(a.apk) as f:
   names=f.namelist();assert len(names)==len(set(names)) and f.testzip() is None
   actual={k.removeprefix('assets/'): {'size':len(b),'sha256':sha(b)} for k in names if k.startswith('assets/') and not k.endswith('/') for b in [f.read(k)]}
   assert actual==asset and f.read('classes.dex').startswith(b'dex\n')
   with a.apk.open('rb') as raw:
    for info in f.infolist():
     raw.seek(info.header_offset);h=raw.read(30);assert h[:4]==b'PK\x03\x04'
     n,e=struct.unpack_from('<HH',h,26);assert raw.read(n).decode('utf-8' if info.flag_bits&0x800 else 'cp437')==info.orig_filename
  print('PASS exact BASE-PUBLIC APK assets',len(asset))
