import pathlib,sys,shutil,hashlib,json
apk,dest=map(pathlib.Path,sys.argv[1:3]);code=int(sys.argv[3]);name,cert=sys.argv[4:]
shutil.copy2(apk,dest/'correct.apk')
r={'packageName':'org.brick.bookhaven.updatelabrollback','versionCode':code,'versionName':name,'minSdk':26,'bytes':apk.stat().st_size,
 'sha256':hashlib.sha256(apk.read_bytes()).hexdigest(),'certificateSha256':cert,'downloadPath':'/__bookhaven/updates/v1/apk/'+str(code),
 'notes':['Synthetic forward-version rollback fixture']}
(dest/'catalog.json').write_text(json.dumps({'correct':{'asset':'fixtures/correct.apk','release':r}}))
