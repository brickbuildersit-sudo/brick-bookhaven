#!/usr/bin/env python3
"""Build only a freshly staged synthetic native game from pinned public dependencies."""
import argparse,pathlib,subprocess,os,sys,json,zipfile,hashlib,re
p=argparse.ArgumentParser()
for k in ('checkout','stage','sdk','jdk','deps','package'):p.add_argument('--'+k,required=True)
p.add_argument('--ecj');a=p.parse_args()
source,stage,sdk,jdk,deps=map(lambda x:pathlib.Path(x).resolve(),(a.checkout,a.stage,a.sdk,a.jdk,a.deps))
assert re.fullmatch(r'org\.brick\.bookhaven\.nativegamelab[0-9]{1,3}',a.package)
assert (stage/'assets/prototype/game.mjs').is_file() and (stage/'src').is_dir()
for d in ('gen','classes','dex','jars','res'):assert not (stage/d).exists()
assert not (stage/'AndroidManifest.xml').exists()
if (stage/'selected-vendor-overlay-required').exists():
 assert (stage/'selected-vendor-static.json').is_file(),'Selected vendor overlay must be validated before compile'
 import importlib.util
 spec=importlib.util.spec_from_file_location('selected',source/'labs/stage-g18-selected-native-assets.py');mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
 expected=json.loads((stage/'selected-vendor-static.json').read_bytes());assert mod.m.inventory(mod.m.tree(stage/'assets'))==expected['stageAssetFiles'],'Selected stage drift'
 assert expected['selectedProfileSHA256']=='9e635258522d5e74d153c31974463c8d8e467eda2d6253b003a59cd20ceb8d3a','Selected profile mismatch'
 vi=mod.m.inventory(mod.m.tree(stage/'assets/prototype/vendor'));assert mod.m.sha(mod.m.enc(vi))=='63823fd3ba0beae9778bb42457311024b72907a1a9cbec7fa766ee3a78b1edd7','Selected vendor drift'
 assert mod.m.sha((stage/'assets/prototype/rar-worker-r49.js').read_bytes())=='11162ca7390dbf2db218acca477a9c1f0a35c5ea8ad482b4866e6de9ceae7040','Selected RAR worker drift'
bt=sdk/'build-tools/android-15';android=sdk/'platforms/android-35-ext15/android.jar'
if a.ecj:
 bt=sdk/'android-15';android=sdk/'android-35/android.jar'
 assert hashlib.sha256(pathlib.Path(a.ecj).read_bytes()).hexdigest()=='05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b'
env=dict(os.environ,JAVA_HOME=str(jdk),PATH=str(jdk/'bin')+os.pathsep+os.environ['PATH'])
def tool(root,name):
 for ext in ('.exe','.bat',''):
  f=root/(name+ext)
  if f.exists():return str(f)
 raise RuntimeError(name)
def run(*args,capture=False):return subprocess.run([str(x) for x in args],env=env,check=True,stdout=subprocess.PIPE if capture else None).stdout
def java(name):return tool(jdk/'bin',name)
def build(name):return tool(bt,name)
lab=source/'labs/native-durable-media/game-vertical'
if (stage/'large-profile-name').is_file():
 profile_name=(stage/'large-profile-name').read_text(encoding='utf8')
 profiles=json.loads((lab/'large-comic-profiles.json').read_bytes());assert profile_name in ('seven','hundred','pdf','cbr')
 assert a.package==(('org.brick.bookhaven.nativegamelab52' if (stage/'synthetic-library-raster-enabled').exists() else 'org.brick.bookhaven.nativegamelab50') if (stage/'synthetic-cbr-phase-enabled').exists() and profile_name=='cbr' else 'org.brick.bookhaven.nativegamelab'+profiles[profile_name]['packageSuffix']),'Exact large synthetic package'

lock=json.loads((source/'android-build/lab/g17-webkit/dependencies.lock.json').read_bytes())
runtime=[];compile=[];flat=[]
for d in ('gen','classes','dex','jars','res'):(stage/d).mkdir()
for artifact in lock['artifacts']:
 name=artifact['file'];q=deps/name
 assert q.stat().st_size==artifact['bytes'] and hashlib.sha256(q.read_bytes()).hexdigest()==artifact['sha256'],'Dependency mismatch '+name
 if name.endswith('.aar'):
  jar=stage/'jars'/(name+'.jar');res=stage/'res'/name
  with zipfile.ZipFile(q) as z:
   jar.write_bytes(z.read('classes.jar'))
   for item in z.infolist():
    if not item.filename.startswith('res/') or item.is_dir():continue
    assert '\\' not in item.filename and '..' not in item.filename.split('/')
    dest=res/item.filename;dest.parent.mkdir(parents=True,exist_ok=True);dest.write_bytes(z.read(item))
  if (res/'res').is_dir():
   dest=stage/(name+'.flat.zip');run(build('aapt2'),'compile','--dir',res/'res','-o',dest);flat.append(dest)
 elif name.endswith('.jar'):jar=q
 else:continue
 compile.append(jar)
 if artifact['runtime']:runtime.append(jar)
manifest=(lab/'AndroidManifest.xml').read_text(encoding='utf8')
assert manifest.count('package="org.brick.bookhaven.nativegamelab"')==1
if (stage/'synthetic-foreground-speech-enabled').exists():
 assert a.package==('org.brick.bookhaven.nativegamelab55' if (stage/'synthetic-loopback-tls-enabled').exists() else 'org.brick.bookhaven.nativegamelab47' if (stage/'synthetic-composed-host-negative-enabled').exists() else 'org.brick.bookhaven.nativegamelab45' if (stage/'synthetic-library-raster-enabled').exists() else 'org.brick.bookhaven.nativegamelab43' if (stage/'synthetic-shelf-timing-enabled').exists() else 'org.brick.bookhaven.nativegamelab42' if (stage/'synthetic-pdf-preview-prefetch-enabled').exists() else 'org.brick.bookhaven.nativegamelab41' if (stage/'synthetic-pdf-visual-gate-enabled').exists() else 'org.brick.bookhaven.nativegamelab40' if (stage/'synthetic-pdf-occlusion-enabled').exists() else 'org.brick.bookhaven.nativegamelab39' if (stage/'synthetic-pdf-warm-wire-enabled').exists() else 'org.brick.bookhaven.nativegamelab38' if (stage/'synthetic-pdf-warm-diagnostic-enabled').exists() else 'org.brick.bookhaven.nativegamelab37' if (stage/'synthetic-update-status-enabled').exists() else 'org.brick.bookhaven.nativegamelab36' if (stage/'synthetic-composed-capabilities-enabled').exists() else 'org.brick.bookhaven.nativegamelab35'),'Dedicated foreground speech profile'
 assert manifest.count('<application')==1
 manifest=manifest.replace('<application','<queries><intent><action android:name="android.intent.action.TTS_SERVICE"/></intent></queries>\n <application')
if (stage/'synthetic-saf-enabled').exists():
 provider=' <provider android:name="org.brick.bookhaven.r13.SyntheticDocumentsProvider" android:authorities="'+a.package+'.synthetic" android:exported="true" android:grantUriPermissions="true" android:permission="android.permission.MANAGE_DOCUMENTS"><intent-filter><action android:name="android.content.action.DOCUMENTS_PROVIDER"/></intent-filter></provider>'
 assert manifest.count('</application>')==1;manifest=manifest.replace('</application>',provider+'\n </application>')
if (stage/'synthetic-multiwriter-enabled').exists():
 assert manifest.count('</application>')==1
 services=''.join(' <service android:name="lab.bookhaven.logical.MultiwriterService$Writer'+role+'" android:exported="false" android:process=":writer'+role+'"/>' for role in ('A','B'))
 manifest=manifest.replace('</application>',services+'\n </application>')
if (stage/'synthetic-combined-writers-enabled').exists():
 assert a.package=='org.brick.bookhaven.nativegamelab27' and manifest.count('</application>')==1
 services=''.join(' <service android:name="lab.bookhaven.logical.CombinedWriter$Writer'+role+'" android:exported="false" android:process=":combinedWriter'+role+'"/>' for role in ('A','B'))
 manifest=manifest.replace('</application>',services+'\n </application>')
if (stage/'synthetic-cbr-pack-enabled').exists():
 assert a.package==(('org.brick.bookhaven.nativegamelab52' if (stage/'synthetic-library-raster-enabled').exists() else 'org.brick.bookhaven.nativegamelab50') if (stage/'synthetic-cbr-phase-enabled').exists() else 'org.brick.bookhaven.nativegamelab34') and manifest.count('</application>')==1
 manifest=manifest.replace('</application>','<service android:name="lab.bookhaven.cbr.CbrService" android:exported="false" android:isolatedProcess="true"/>\n </application>')
if (stage/'synthetic-loopback-tls-enabled').exists():
 assert a.package=='org.brick.bookhaven.nativegamelab55' and (stage/'selected-vendor-static.json').is_file()
 manifest=manifest.replace('<application','<uses-permission android:name="android.permission.INTERNET"/><application',1)
(stage/'AndroidManifest.xml').write_text(manifest.replace('package="org.brick.bookhaven.nativegamelab"','package="'+a.package+'"'),encoding='utf8')
activity=stage/'src/org/brick/bookhaven/r13/NativeGameLabActivity.java'
text=activity.read_text(encoding='utf8');anchor='PACKAGE="org.brick.bookhaven.nativegamelab"'
assert text.count(anchor)==1;activity.write_text(text.replace(anchor,'PACKAGE="'+a.package+'"'),encoding='utf8')
run(build('aapt2'),'link','-I',android,'--manifest',stage/'AndroidManifest.xml','--java',stage/'gen','--extra-packages','androidx.core','--auto-add-overlay','-o',stage/'undexed.apk',*sorted(flat))
cp=os.pathsep.join(map(str,[android]+compile));files=sorted((stage/'src').rglob('*.java'))+sorted((stage/'gen').rglob('*.java'))
if a.ecj:
 run(java('java'),'-jar',a.ecj,'-8','-proc:none','-encoding','UTF-8','-cp',cp,'-d',stage/'classes',*files)
 with zipfile.ZipFile(stage/'lab-code.jar','w') as z:
  for f in sorted((stage/'classes').rglob('*.class')):z.write(f,f.relative_to(stage/'classes').as_posix())
else:
 run(java('javac'),'-source','8','-target','8','-encoding','UTF-8','-classpath',cp,'-d',stage/'classes',*files)
 run(java('jar'),'cf',stage/'lab-code.jar','-C',stage/'classes','.')
run(sys.executable,lab/'verify-secure-host.py',stage/'classes')
run(build('d8'),'--min-api','26','--lib',android,'--output',stage/'dex',stage/'lab-code.jar',*runtime)
run(sys.executable,lab/'append-forward-assets.py','--base',stage/'undexed.apk','--stage',stage,'--out',stage/'unsigned.apk')
alignment=['-P','16'] if (stage/'synthetic-cbr-pack-enabled').exists() else ['-p']
run(build('zipalign'),'-f',*alignment,'4',stage/'unsigned.apk',stage/'aligned.apk')
key=stage/'disposable.p12';assert not key.exists()
run(java('keytool'),'-genkeypair','-storetype','PKCS12','-keystore',key,'-alias','synthetic','-keyalg','RSA','-keysize','2048','-validity','10','-storepass','synthetic-lab-only','-keypass','synthetic-lab-only','-dname','CN=Disposable '+a.package)
apk=stage/'NativeGameLab.apk';run(build('apksigner'),'sign','--ks',key,'--ks-pass','pass:synthetic-lab-only','--out',apk,stage/'aligned.apk')
sig=run(build('apksigner'),'verify','--verbose','--print-certs',apk,capture=True).decode(errors='replace')
assert 'Verified using v2 scheme (APK Signature Scheme v2): true' in sig and 'Verified using v3 scheme (APK Signature Scheme v3): true' in sig and 'Number of signers: 1' in sig
match=re.search(r'certificate SHA-256 digest: ([a-f0-9]{64})',sig);assert match
perms=run(build('aapt2'),'dump','permissions',apk,capture=True).decode().strip();assert perms.splitlines()==['package: '+a.package]+(['uses-permission: name=\'android.permission.INTERNET\''] if (stage/'synthetic-loopback-tls-enabled').exists() else [])
run(build('zipalign'),'-c',*alignment,'4',apk)
report={'package':a.package,'sha256':hashlib.sha256(apk.read_bytes()).hexdigest(),'bytes':apk.stat().st_size,'signerSha256':match.group(1),'sdk':'35','permissions':['android.permission.INTERNET'] if (stage/'synthetic-loopback-tls-enabled').exists() else [],'compile':'PASS','runtime':'NOT_RUN'}
(stage/'build-report.json').write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))
