"""Build only synthetic exact OCR+native lab; dependencies must be preverified."""
import hashlib,json,pathlib,subprocess,sys,tempfile,zipfile,os,re,secrets
app,lab,cache,out=map(lambda x:pathlib.Path(x).resolve(),sys.argv[1:])
assert not out.exists();out.mkdir()
sdk=cache/'sdk';bt=sdk/'android-15';android=sdk/'android-35/android.jar';ecj=cache/'cache/ecj-3.40.0.jar'
assert hashlib.sha256(ecj.read_bytes()).hexdigest()=='05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b'
def run(*args,capture=False):return subprocess.run([str(x) for x in args],check=True,stdout=subprocess.PIPE if capture else None).stdout
with tempfile.TemporaryDirectory() as t:
 tmp=pathlib.Path(t)
 runtime=[];compile=[];flat=[]
 lock=json.loads((app/'android-build/lab/g17-webkit/dependencies.lock.json').read_text())
 for item in lock['artifacts']:
  name=item['file'];p=cache/'maven'/name
  assert p.stat().st_size==item['bytes'] and hashlib.sha256(p.read_bytes()).hexdigest()==item['sha256']
  if name.endswith('.aar'):
   q=tmp/(name+'.jar')
   with zipfile.ZipFile(p) as z:
    q.write_bytes(z.read('classes.jar'))
    res=tmp/name
    for entry in z.infolist():
     if entry.filename.startswith('res/') and not entry.is_dir():
      assert '..' not in pathlib.PurePosixPath(entry.filename).parts
      d=res/entry.filename;d.parent.mkdir(parents=True,exist_ok=True);d.write_bytes(z.read(entry))
    if (res/'res').is_dir():
     f=tmp/(name+'.flat.zip');run(bt/'aapt2','compile','--dir',res/'res','-o',f);flat.append(f)
  elif name.endswith('.jar'):q=p
  else:continue
  compile.append(q)
  if item['runtime']:runtime.append(q)
 for d in ('gen','classes','dex'):(tmp/d).mkdir()
 run(bt/'aapt2','link','-I',android,'--manifest',lab/'AndroidManifest.xml','--java',tmp/'gen','--extra-packages','androidx.core','--auto-add-overlay','-A',lab/'assets','-o',tmp/'base.apk',*flat)
 v2=app/'labs/native-durable-media/transcript-v2'
 sources=[lab/'src/OcrNativeActivity.java',*sorted((v2/'src/lab/bookhaven/transcript').glob('*.java')),v2/'android/NativePdfProof.java',v2/'android/TranscriptJsonAndroid.java',v2/'android/TranscriptSqlite.java',app/'labs/native-durable-media/game-vertical/StrictJson.java',*sorted((tmp/'gen').rglob('*.java'))]
 run('java','-jar',ecj,'-8','-proc:none','-nowarn','-encoding','UTF-8','-cp',os.pathsep.join(map(str,[android]+compile)),'-d',tmp/'classes',*sources)
 with zipfile.ZipFile(tmp/'lab.jar','w') as z:
  for f in (tmp/'classes').rglob('*.class'):z.write(f,f.relative_to(tmp/'classes').as_posix())
 run(bt/'d8','--min-api','26','--lib',android,'--output',tmp/'dex',tmp/'lab.jar',*runtime)
 with zipfile.ZipFile(tmp/'base.apk','a',compression=zipfile.ZIP_STORED) as z:
  for f in (tmp/'dex').glob('classes*.dex'):z.write(f,f.name)
 run(bt/'zipalign','-p','-f','4',tmp/'base.apk',tmp/'aligned.apk')
 password=secrets.token_hex(24);key=tmp/'disposable.p12'
 run('keytool','-genkeypair','-keystore',key,'-alias','synthetic','-keyalg','RSA','-keysize','2048','-validity','30','-storepass',password,'-keypass',password,'-dname','CN=Disposable OCR Native V2 Lab')
 apk=out/'BookHaven-OcrNativeV2Lab.apk'
 run(bt/'apksigner','sign','--ks',key,'--ks-pass','pass:'+password,'--out',apk,tmp/'aligned.apk')
 sig=run(bt/'apksigner','verify','--verbose','--print-certs',apk,capture=True).decode();assert 'Verified using v2 scheme (APK Signature Scheme v2): true' in sig and 'Verified using v3 scheme (APK Signature Scheme v3): true' in sig and 'Number of signers: 1' in sig
 pkg='org.brick.bookhaven.ocrnativev2lab'
 assert run(bt/'aapt2','dump','permissions',apk,capture=True).decode().strip()=='package: '+pkg
 run(bt/'zipalign','-c','-p','4',apk)
 report={'package':pkg,'sha256':hashlib.sha256(apk.read_bytes()).hexdigest(),'bytes':apk.stat().st_size,'signerSha256':re.search(r'certificate SHA-256 digest: ([a-f0-9]{64})',sig).group(1),'compile':'PASS','runtime':'NOT_RUN'}
 (out/'build-report.json').write_text(json.dumps(report,indent=2));print(json.dumps(report))
