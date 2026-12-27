#!/usr/bin/env python3
"""Generate synthetic local APK fixtures; no provider or user files."""
import hashlib,json,pathlib,sys
out=pathlib.Path(sys.argv[1]);cert=sys.argv[2];base=out/'v1assets/fixtures';correct=base/'correct.apk'
(base/'truncated.apk').write_bytes(correct.read_bytes()[:correct.stat().st_size//2])
def release(p,code,name):
 return {'packageName':'org.brick.bookhaven.updatelab','versionCode':code,'versionName':name,'minSdk':26,
 'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'certificateSha256':cert,
 'downloadPath':'/__bookhaven/updates/v1/apk/'+str(code),'notes':['Synthetic offline update fixture']}
def item(asset,meta):return {'asset':'fixtures/'+asset,'release':meta}
ref=release(correct,4962,'0.0.2')
catalog={'correct':item('correct.apk',ref),'foreign':item('foreign.apk',release(base/'foreign.apk',4962,'0.0.2')),
 'downgrade':item('downgrade.apk',release(base/'downgrade.apk',4960,'0.0.0')),
 'truncated':item('truncated.apk',ref),'wronghash':item('correct.apk',{**ref,'sha256':'0'*64})}
(base/'catalog.json').write_text(json.dumps(catalog,indent=2))
