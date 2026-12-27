import pathlib,sys,json,zipfile,hashlib,re
out=pathlib.Path(sys.argv[1]);cert=sys.argv[2];pkg='org.brick.bookhaven.updatelabrollback'
report={'package':pkg,'signerSha256':cert,'androidRuntime':'NOT_RUN','markerRuntime':'NOT_RUN','apk':{}}
data={}
for version,code in [('v1',4961),('v2',4962),('v3',4963)]:
 name='G19-Rollback-'+version;p=out/(name+'.apk');raw=p.read_bytes()
 assert 'certificate SHA-256 digest: '+cert in (out/(name+'.signer.txt')).read_text()
 assert "package: name='"+pkg+"' versionCode='"+str(code)+"'" in (out/(name+'.badging.txt')).read_text()
 assert set(re.findall(r"uses-permission: name='([^']+)'",(out/(name+'.permissions.txt')).read_text()))=={'android.permission.REQUEST_INSTALL_PACKAGES','android.permission.POST_NOTIFICATIONS'}
 with zipfile.ZipFile(p) as z:
  dex=z.read('classes.dex');data[version]=[raw,dex,z.read('assets/fixtures/correct.apk') if version!='v3' else None];r=json.loads(z.read('assets/fixtures/catalog.json'))['correct']['release'] if version!='v3' else None
  if r:assert r['sha256']==hashlib.sha256(data[version][2]).hexdigest() and r['bytes']==len(data[version][2]) and r['versionCode']==code+1 and r['certificateSha256']==cert
 report['apk'][version]={'versionCode':code,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),'dexSha256':hashlib.sha256(dex).hexdigest()}
assert data['v1'][2]==data['v2'][0] and data['v2'][2]==data['v3'][0]
assert data['v1'][1]==data['v3'][1] and data['v1'][1]!=data['v2'][1]
report['exactRollbackDex']=True;report['nestedChainExact']=True
(out/'rollback-report.json').write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))
