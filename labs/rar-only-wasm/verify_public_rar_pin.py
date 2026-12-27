"""Independent read-only check of verified candidate ZIPs and optional experimental staging."""
import argparse,hashlib,json,pathlib,stat,zipfile

PIN={
 "A":"469a5d900ced0cd1873dccf0e5d561a9f06da7e54d437ae74226c38c85880e73",
 "B":"c39af3babb62d8bbf8f8c67a4fede5b45ba0365d1e81dfe807e6696d71cea17a",
 "sourceNotices":"3f01129d73c3acbe843111a49c342c533761bd6a948a5ddcfdcb43d2806507c7",
 "supplement":"5795f89d5d7b63a791fca142796a9264ff8a603b74cfc3aeeee8482eceb8791f",
}
FILES={
 'bsdtar-core.wasm':(659753,'efda416e35a3238698188806879ea22fb9978d28bdd5d712804a34abb8272ab8'),
 'bsdtar-core.js':(78911,'755498b696656bd95b2365c1747abdc9dbb8225b2ee8715fb51e5a9d2abb50d8'),
 'LICENSE':(3089,'30e556b3959e3985d66efefec5eaac51d4995053caa1d3cffe6eb916f146f229'),
}
MANIFESTS={
 'A':'ad4aedd208295d6c8eebfaccd3d5a61cfa7bbd33b4e697676aa74dfd1303cc25',
 'B':'0e50a0bf40f61a13c9fbb14d849404ae0f718a8facb47b77202ac74021d98544',
}
META={'schema':1,'sourceSha256':'6f7a14d9988277aa115ef9b6c83a4aaae8e0ff0aa5861ed1e743dbd81f4d7454',
 'image':'emscripten/emsdk@sha256:be96eff5810e42c632f3f8b795388a6b596e4fb21ec28b9e1fb1bc49bb3b1eef',
 'recipeSha256':'df868e4bee6651ec22ed114e4d2328e6acfe3a57a49c8a12e39a9f4de6ad8dc7',
 'commit':'f8eae384a1a1262e9735d81e5777732bce2709a4','run':'52054797099','attempt':'1'}
def sha(b):return hashlib.sha256(b).hexdigest()
def require(ok,msg):
 if not ok:raise SystemExit('FAIL: '+msg)
def read_zip(path,name,expected=None):
 require(sha(path.read_bytes())==PIN[name],name+' exact ZIP hash')
 with zipfile.ZipFile(path) as z:
  infos=z.infolist();names=[i.filename for i in infos]
  require(len(set(names))==len(names),name+' ZIP duplicate')
  if expected is not None:require(set(names)==expected,name+' ZIP member inventory')
  for i in infos:
   require('/' not in i.filename and '\\' not in i.filename and not stat.S_ISLNK(i.external_attr>>16) and 0<i.file_size<=2*1024*1024,name+' invalid member')
  return {n:z.read(n) for n in names}
def verify_build(path,slot):
 data=read_zip(path,slot,set(FILES)|{'manifest.json'})
 require(sha(data['manifest.json'])==MANIFESTS[slot],slot+' manifest SHA')
 m=json.loads(data['manifest.json'])
 expected={**META,'slot':slot.lower(),'files':{n:{'bytes':s,'sha256':h}for n,(s,h) in FILES.items()}}
 require(m==expected,slot+' manifest identity')
 for n,(s,h) in FILES.items():require(len(data[n])==s and sha(data[n])==h,slot+' '+n)
 require(data['bsdtar-core.wasm'][:8]==b'\0asm\x01\0\0\0','WASM header')
 return data
def verify_notice_manifest(data):
 records={}
 for l in data['sha256.txt'].decode().splitlines():
  h,n=l.split('  ',1);require(n not in records,'notice manifest duplicate');records[n]=h
 require(set(records)==set(data)-{'sha256.txt'},'notice exact inventory')
 for n,h in records.items():require(sha(data[n])==h,'notice hash '+n)
def stage_file(root,relative,expected):
 p=root/relative
 require(p.is_file() and not p.is_symlink() and p.read_bytes()==expected,relative+' staged exact bytes')
def verify_stage(root,a,notices,supplement):
 vendor=root/'prototype/vendor/libarchive-r49'
 require(vendor.is_dir() and not vendor.is_symlink(),'vendor root')
 for n in FILES:stage_file(vendor,n,a[n])
 stage_file(vendor,'manifest.json',a['manifest.json'])
 stage_file(vendor,'LICENSES/libarchive-COPYING',a['LICENSE'])
 stage_file(vendor,'LICENSES/SOURCE-NOTICES.txt',notices['SOURCE-NOTICES.txt'])
 stage_file(vendor,'LICENSES/NOTICE-LEDGER.json',notices['NOTICE-LEDGER.json'])
 for n in supplement:
  if n.startswith('Emscripten-') or n in ('BLAKE2-CC0-1.0.txt','WASM-Zoo-recipe-MIT.txt'):
   stage_file(vendor,'LICENSES/'+n,supplement[n])
 worker=(root/'prototype/rar-worker-r49.js').read_bytes()
 marker=b'/* Local, dedicated WebWorker.'
 require(worker.count(marker)==1,'worker tail marker')
 prefix,tail=worker.split(marker,1);factory=a['bsdtar-core.js']+b'\n;\n'
 require(prefix.endswith(factory),'worker exact factory bytes')
 header=prefix[:-len(factory)]
 require(not header or (header.startswith(b'/*') and header.endswith(b'*/\n') and header.count(b'*/')==1),'unexpected code before factory')
 require(b'@wasm-zoo/libarchive 0.3.4' not in header+tail,'old worker origin claim')
 # Old metadata must not be copied into the derived profile, even if binaries match.
 old={
  'features.json':'62a8ca012801358d3aae43727330470bd3a5773f2ae8042e93cc660cd7ef03ad',
  'provenance.json':'31e1f9e5356d9900e0182393665c837fab158f0aa0711870b7ace7956fe4e048',
  'sbom.cdx.json':'a6abb47601169e9947b14e746601d889c9672d8fce0c3db56a62eef2ba16cb73',
  'BUILDINFO.txt':'220f9a8dad1ebc6497a9bd3b64d0dcb6fbb688ba5b12c4702da44f688563409a',
 }
 for n,h in old.items():
  p=vendor/n
  require(not p.exists() or sha(p.read_bytes())!=h,'obsolete distributor metadata '+n)
 print('PASS staged exact RAR profile, worker glue, notices, historic metadata rejection; not whole APK/SBOM')
def main():
 p=argparse.ArgumentParser()
 for n in ['a','b','notices','supplement']:p.add_argument(n,type=pathlib.Path)
 p.add_argument('--stage',type=pathlib.Path)
 args=p.parse_args()
 a=verify_build(args.a,'A');b=verify_build(args.b,'B')
 for n in FILES:require(a[n]==b[n],n+' independent pair')
 notices=read_zip(args.notices,'sourceNotices');supplement=read_zip(args.supplement,'supplement')
 verify_notice_manifest(notices);verify_notice_manifest(supplement)
 require(notices['COPYING.txt']==supplement['libarchive-COPYING.txt']==a['LICENSE'],'COPYING cross-evidence')
 l=json.loads(notices['NOTICE-LEDGER.json'])
 require((l['compiledTranslationUnitCount'],l['sourceAndHeaderCount'],l['noticeBlockCount'])==(137,203,118),'notice scope')
 print('PASS verified A/B exact public artifacts + notice ZIP digests, manifests, scope and identical payloads')
 if args.stage:verify_stage(args.stage,a,notices,supplement)
if __name__=='__main__':main()
