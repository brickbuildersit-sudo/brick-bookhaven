#!/usr/bin/env python3
import hashlib,json,pathlib,re,sys,zipfile
out=pathlib.Path(sys.argv[1]);cert,foreign=sys.argv[2:4];pkg='org.brick.bookhaven.updatelab'
report={'package':pkg,'apk':{},'negative':{}}
for name,code,signer in [('G19-Update-v1',4961,cert),('G19-Update-v2',4962,cert),('G19-Update-downgrade',4960,cert),('G19-Update-foreign',4962,foreign)]:
 p=out/(name+'.apk');sig=(out/(name+'.signer.txt')).read_text();bag=(out/(name+'.badging.txt')).read_text();perm=(out/(name+'.permissions.txt')).read_text()
 assert 'certificate SHA-256 digest: '+signer in sig
 assert "package: name='"+pkg+"' versionCode='"+str(code)+"'" in bag
 assert 'android.permission.INTERNET' not in perm
 assert set(re.findall(r"uses-permission: name='([^']+)'",perm))=={'android.permission.REQUEST_INSTALL_PACKAGES','android.permission.POST_NOTIFICATIONS'}
 report['apk'][name]={'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'signerSha256':signer,'versionCode':code}
with zipfile.ZipFile(out/'G19-Update-v1.apk') as z:
 c=json.loads(z.read('assets/fixtures/catalog.json'))
 for key,item in c.items():
  raw=z.read('assets/'+item['asset']);release=item['release']
  hash_ok=hashlib.sha256(raw).hexdigest()==release['sha256'];length_ok=len(raw)==release['bytes']
  assert hash_ok==(key not in ['truncated','wronghash']) and length_ok==(key!='truncated')
  if key=='correct':assert raw==(out/'G19-Update-v2.apk').read_bytes()
  if key=='foreign':assert raw==(out/'G19-Update-foreign.apk').read_bytes()
  if key=='downgrade':assert raw==(out/'G19-Update-downgrade.apk').read_bytes()
  report['negative'][key]={'hashMatches':hash_ok,'lengthMatches':length_ok}
report['androidRuntime']='NOT_RUN'
(out/'fixture-report.json').write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))
