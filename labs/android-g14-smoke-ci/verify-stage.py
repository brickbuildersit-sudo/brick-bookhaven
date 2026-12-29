#!/usr/bin/env python3
"""Exact byte inventory, fixture separation, APK member and sign/permission guard."""
import pathlib as P,sys,json,hashlib,zipfile,re,runpy
S=runpy.run_path(str(P.Path(__file__).with_name('stage-pair.py')))
def require(x,msg):
 if not x:raise ValueError(msg)
def sha(b):return hashlib.sha256(b).hexdigest()
def verify(stage,arm,build=None):
 raw=(stage/'STAGE-PINS.json').read_bytes()
 immutable={'base':'b0bddfdc57a489f4aa400cc9e13e35838abf89e5d18a1ffaf319c38448305833','candidate':'b3d8b03b3ff5697fdc84609b075fdbbbce4c237145c5c6c9dc94006871096f76'}
 require(sha(raw)==immutable[arm],'exact admitted source manifest drift')
 pin=json.loads(raw)
 require(pin['revision']==S['REVS'][arm] and pin['package']==S['PACKAGES'][arm],'stage pins identity')
 actual={}
 for path in stage.rglob('*'):
  require(not path.is_symlink(),'stage symlink')
  if path.is_file():actual[path.relative_to(stage).as_posix()]=path
 expected=pin['source']|pin['common']
 require(len(expected)==len(pin['source'])+len(pin['common']),'duplicate pin')
 require(set(actual)==set(expected)|{'STAGE-PINS.json'},'unexpected or missing stage file')
 for name,row in expected.items():
  b=actual[name].read_bytes()
  require(len(b)==row['bytes'] and sha(b)==row.get('stagedSha256',row.get('sha256')),'stage hash drift: '+name)
 require(set(n for n in actual if n.startswith('external-fixtures/'))=={'external-fixtures/'+n for n in S['FIXTURES']},'fixture separation')
 require(not any(n.startswith('assets/fixtures/') for n in actual),'direct book seed forbidden')
 if build is None:return
 apk=build/f'G14-{arm}.apk';permissions=(build/'permissions.txt').read_text().splitlines()
 require(permissions==["package: "+S['PACKAGES'][arm]],'APK unexpected permissions')
 bad=(build/'badging.txt').read_text()
 require("package: name='"+S['PACKAGES'][arm]+"'" in bad and "minSdkVersion:'26'" in bad and "targetSdkVersion:'35'" in bad,'APK identity mismatch')
 signer=(build/'signer.txt').read_text()
 require('Verified using v2 scheme (APK Signature Scheme v2): true' in signer and 'Verified using v3 scheme (APK Signature Scheme v3): true' in signer,'signature scheme')
 require(len(re.findall(r'^Signer #1 certificate SHA-256 digest: [a-f0-9]{64}$',signer,re.M))==1 and 'Number of signers: 1' in signer,'signer identity')
 with zipfile.ZipFile(apk) as z:
  names=z.namelist();require(len(names)==len(set(names)) and z.testzip() is None,'ZIP duplicate/CRC')
  assets={n for n in expected if n.startswith('assets/')}
  require({n for n in names if n.startswith('assets/') and not n.endswith('/')}==assets,'APK asset inventory drift')
  for n in assets:require(sha(z.read(n))==sha(actual[n].read_bytes()),'APK asset hash drift')
  require(not any(n.startswith('external-fixtures/') or n.startswith('lib/') for n in names),'unexpected APK payload')
 print(json.dumps({'arm':arm,'apkSha256':sha(apk.read_bytes()),'apkBytes':apk.stat().st_size,'assets':len(assets),'permissions':0,'runtime':'NOT_RUN'}))
if __name__=='__main__':verify(P.Path(sys.argv[1]),sys.argv[2],P.Path(sys.argv[3]) if len(sys.argv)>3 else None)
