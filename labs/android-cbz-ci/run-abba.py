#!/usr/bin/env python3
"""Optional synthetic A/B admission comparison only after full B native smoke.
Never use physical ADB or erase anything outside exact new ephemeral LAB31.
"""
import hashlib,json,os,pathlib,re,statistics,subprocess,sys,time
import importlib.util
p=pathlib.Path(__file__).with_name('run-ci.py')
spec=importlib.util.spec_from_file_location('cbz_smoke',p);smoke=importlib.util.module_from_spec(spec);spec.loader.exec_module(smoke)
P=smoke.PACKAGE;SERIAL=smoke.SERIAL;R=pathlib.Path(os.environ['RUNNER_TEMP'])/'bh-cbz-ci';E=R.parent/'bh-cbz-evidence'
base=['adb','-P','5037','-s',SERIAL]
def adb(*args,check=True,timeout=45):return subprocess.run([*base,*args],check=check,capture_output=True,text=True,encoding='utf-8',errors='replace',timeout=timeout).stdout.strip()
def installed():
 path=adb('shell','pm','path',P);assert path.startswith('package:') and '\n' not in path
 return adb('shell','sha256sum',path.removeprefix('package:')).split()[0]
def guard():
 assert sys.platform=='linux' and os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('CI')=='true'
 assert os.environ['GITHUB_REPOSITORY']=='brickbuildersit-sudo/brick-bookhaven' and os.environ['GITHUB_REF']=='refs/heads/refactor/r50.5-engineering'
 assert subprocess.check_output(['adb','-P','5037','devices'],text=True).strip().splitlines()==['List of devices attached',SERIAL+'\tdevice']
 assert adb('emu','avd','name').splitlines()[0]=='BookHavenCBZCI35'
 assert adb('shell','getprop','ro.kernel.qemu')=='1' and adb('shell','getprop','ro.build.type')=='user' and adb('shell','getprop','ro.debuggable')=='0' and adb('shell','getprop','ro.build.version.sdk')=='35'
 assert adb('shell','settings','get','global','airplane_mode_on')=='1'
 assert not re.search(r'account\s*\{',adb('shell','dumpsys','account'),re.I)
 assert installed() in hashes
def trace(process):
 raw=adb('logcat','-d','--pid='+process,'-s','BH_CBZ_SAF',check=False)
 get=lambda name:[int(x) for x in re.findall(r"BH_CBZ_SAF "+name+r" (\d+)\s*$",raw,re.M)]
 return dict(submit=get('importer-submit'),grants=get('wire-ack-libraryIssueSelectedRange'),seal=get('wire-ack-librarySealSelectedRange'),importAck=get('wire-ack-libraryStartLargeImport'),poll=get('wire-ack-libraryPollLargeImport'),nativePreparation=[len(re.findall(r'BH_CBZ_SAF:\s*'+x+r'\s*$',raw,re.M)) for x in ('PREP_BEGIN','HASH_PROOF_DONE','READY_RANGE')])
def pss(process):
 raw=adb('shell','dumpsys','meminfo',process);m=re.search(r'TOTAL PSS:\s*(\d+)',raw)
 return int(m[1]) if m else None
pair=json.loads((E/'pair-proof.json').read_text());hashes={pair['fused']['sha256'],pair['baseline']['sha256']}
smoke_report=json.loads((E/'native-report.json').read_text());assert not smoke_report.get('error') and smoke_report.get('large_cold_last')=='PASS' and smoke_report.get('native_range_negatives')=='PASS' and smoke_report.get('admission',{}).get('verified')=='PASS'
assert [x['page'] for x in smoke_report['ci_pixels']]==[1,2,110,109,110,110]
deadline=int(os.environ['BH_CBZ_RUNTIME_START'])+25*60
out={'scope':'same synthetic emulator isolated A/B fresh admission, NOT main p95/reading; conditional on full fused smoke','order':'ABBA','pair':pair,'arms':[],'status':'PARTIAL'}
def save():(E/'abba-report.json').write_text(json.dumps(out,indent=2)+'\n')
guard();assert installed()==pair['fused']['sha256']
app=pathlib.Path(os.environ['GITHUB_WORKSPACE'])/'cbz-app-source'
original=app/'labs/native-durable-media/game-vertical/run-native-game-avd.py'
src=smoke.patch(original.read_text());anchor='\nif a.cbr:report["source_checkpoint"]';assert src.count(anchor)==1
prefix=compile(src.split(anchor)[0],str(original),'exec')
bt=R/'sdk/android-15'
for ix,kind in enumerate(('A','B','B','A'),1):
 if time.time()+420>deadline:out['blocked']='Runtime budget insufficient before full arm';break
 role='baseline' if kind=='A' else 'fused';apk=R/('baseline-stage/Comparable.apk' if kind=='A' else 'stage/NativeGameLab.apk');h=pair[role]['sha256'];expect=223 if kind=='A' else 113
 row={'arm':ix,'kind':kind,'apkSha':h,'source':pair[role]['source'],'status':'NOT_RUN'};out['arms'].append(row);save();process=None;scope=None
 try:
  guard();assert hashlib.sha256(apk.read_bytes()).hexdigest()==h
  # Install only the exact pair with a shared signer, already verified. This
  # fresh ephemeral app/package has synthetic data only; preserve smoke+prior
  # measurements in host evidence before clearing its own sandbox.
  assert 'Success' in adb('install','-r',str(apk),timeout=120);assert installed()==h;guard()
  assert adb('shell','pm','clear',P)=='Success';assert installed()==h
  report_path=E/f'arm-{ix}-runtime.json'
  sys.argv=[str(original),'--apk',str(apk),'--sha256',h,'--aapt2',str(bt/'aapt2'),'--apksigner',str(bt/'apksigner'),'--signer-sha256',pair['signerSha256'],'--report',str(report_path),'--adb','adb','--adb-port','5037','--serial',SERIAL,'--avd-name','BookHavenCBZCI35','--package-name',P,'--cbz','--range-cbz','--large-range-cbz','--large-range-hundred','--saf']
  scope=dict(vars(smoke),__file__=str(original),__name__='__main__');exec(prefix,scope)
  scope['verify_apk']()
  adb('shell','am','start','-W','-n',P+'/org.brick.bookhaven.r13.NativeGameLabActivity');process=adb('shell','pidof',P);assert process.isdecimal()
  scope['wait_label']('NATIVE_GAME_READY',seconds=90)
  row['initialAppPssKiB']=pss(process);scope['library']();scope['wait_label']('2 libros descargados')
  scope['tap'](scope['wait_label']('Elegir archivo QA'));packages=('com.android.documentsui','com.google.android.documentsui')
  item=scope['find'](('new.cbz',),seconds=15,packages=packages)
  if not item:
   menu=scope['find'](('Show roots','Mostrar raíces','Abrir desde'),seconds=5,packages=packages)
   if menu:scope['tap'](menu)
   root=scope['find'](('BookHaven synthetic','BookHaven QA'),seconds=10,packages=packages,exact=False)
   if root:scope['tap'](root)
   item=scope['find'](('new.cbz',),seconds=15,packages=packages)
  assert item,'Synthetic provider item absent'
  start=time.monotonic();smoke.ci_pick_exact(scope['a'],scope['report'],scope['adb'])
  try:smoke.ci_wait_commit(scope['a'],scope['report'],scope['adb'],scope['label'])
  except RuntimeError:row['censoredAtMs']=round((time.monotonic()-start)*1000);raise
  row['userVisibleImportMs']=round((time.monotonic()-start)*1000);t=trace(process);row['trace']=t
  assert t['nativePreparation']==[1,1,1] and scope['report']['saf_picker_oracle']['status']=='SELECTED_EXACT'
  assert len(t['grants'])==expect and len(t['submit'])==len(t['seal'])==len(t['importAck'])==1 and t['poll'],'Exact grants/seal/commit phases absent'
  assert t['submit'][0]<=t['grants'][0]<=t['grants'][-1]<=t['seal'][0]<=t['importAck'][0]<=t['poll'][-1]
  row['grants']=expect;row['submitToSealMs']=t['seal'][0]-t['submit'][0];row['submitToFinalPollAckMs']=t['poll'][-1]-t['submit'][0]
  scope['search']('QA High Count Comic');scope['ready_page'](1)
  # ci_verify_page names screenshots page-... by default. Move to unique arm
  # path immediately so the already preserved smoke images cannot be overwritten.
  row['page1']=scope['report']['ci_pixels'][-1];row['appPssAfterPageKiB']=pss(process)
  row['status']='PASS'
 except Exception as exc:
  row['status']='FAIL';row['error']=type(exc).__name__+': '+(str(exc)[:140] if isinstance(exc,(RuntimeError,AssertionError)) and '/' not in str(exc) else 'COMMAND_OR_UNEXPECTED_FAILURE')
  if process and process.isdecimal():
   try:row['trace']=trace(process)
   except Exception:pass
  if scope:
   try:(E/f'arm-{ix}-failure.png').write_bytes(smoke.screenshot(scope['a'],scope['adb']))
   except Exception:pass
  save();break
 finally:
  if scope:
   try:smoke.ci_trace(scope['a'],scope['report'],scope['adb'])
   except Exception:scope['report']['phaseCapture']='UNAVAILABLE'
   try:(E/f'arm-{ix}-runtime.json').write_text(json.dumps(scope['report'],ensure_ascii=False,indent=2))
   except Exception:pass
  save()
if len(out['arms'])==4 and all(x['status']=='PASS' for x in out['arms']):
 out['status']='PASS';out['summary']={k:{'n':2,'submitToSealMedianMs':statistics.median(x['submitToSealMs'] for x in out['arms'] if x['kind']==k),'commitAckMedianMs':statistics.median(x['submitToFinalPollAckMs'] for x in out['arms'] if x['kind']==k)} for k in ('A','B')}
save();print(json.dumps({'status':out['status'],'arms':[{'kind':x['kind'],'status':x['status'],'grants':x.get('grants'),'submitToSealMs':x.get('submitToSealMs'),'error':x.get('error')} for x in out['arms']],'summary':out.get('summary'),'blocked':out.get('blocked')},ensure_ascii=False))
if out['status']!='PASS':raise SystemExit(1)
