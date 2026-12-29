#!/usr/bin/env python3
"""One disposable API35 Play worker import, native host reader/cold/cancel.
No main comparison, no physical ADB, no public APK, no retry of failed import."""
import copy,importlib.util,json,os,pathlib,re,shutil,subprocess,sys,time
outer=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('smoke',outer/'android-cbz-ci/run-ci.py')
smoke=importlib.util.module_from_spec(spec);spec.loader.exec_module(smoke)
PACKAGE=smoke.PACKAGE;SERIAL=smoke.SERIAL
reader_spec=importlib.util.spec_from_file_location('reader_oracle',pathlib.Path(__file__).with_name('host-oracle.py'))
reader=importlib.util.module_from_spec(reader_spec);reader_spec.loader.exec_module(reader)
SOURCE='c09f477caf79128a6bc7a016253e34cd41496574'
ORDER=('WORKER_BEGIN','WORKER_EXACT_110','NATIVE_READY_RECEIPT','READY_DELIVERED','SELECTED_GRANT_DENIED','SELECTED_ROUTE_DENIED','NATIVE_SEALED','SEALED_DELIVERED','NATIVE_IMPORT_STARTED','NATIVE_COMMITTED','COMMIT_DELIVERED','RECONCILED')
JS=set(('READY_DELIVERED','SELECTED_GRANT_DENIED','SELECTED_ROUTE_DENIED','SEALED_DELIVERED','COMMIT_DELIVERED','RECONCILED'))
def parse(raw):
 events=[]
 for row in raw.splitlines():
  m=re.fullmatch(r'(\d\d-\d\d \d\d:\d\d:\d\d\.\d+)\s+\d+\s+\d+\s+[ID] BH_CBZ_NATIVE\s*:\s*(.{1,100})',row)
  if not m:continue
  ts,msg=m.groups()
  if msg in ORDER and msg not in JS:events.append(dict(wall=ts,event=msg))
  else:
   j=re.fullmatch(r'BH_CBZ_NATIVE ([A-Z_0-9]+) ([0-9]{1,8})',msg)
   if j and j[1] in JS:events.append(dict(wall=ts,event=j[1],ms=int(j[2])))
 names=[x['event'] for x in events]
 assert names==list(ORDER[:len(names)]),'Unexpected, duplicate or stale worker receipt'
 return events
def markers(adb,pid):return parse(adb('logcat','-d','-v','threadtime','--pid='+pid,'-s','BH_CBZ_NATIVE'))
def preflight(a,report,adb):
 assert sys.platform=='linux' and os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('CI')=='true'
 assert os.environ['GITHUB_REPOSITORY']=='brickbuildersit-sudo/brick-bookhaven' and os.environ['GITHUB_REF']=='refs/heads/refactor/r50.5-engineering'
 assert a.adb_port==5037 and a.serial==SERIAL and a.avd_name=='BookHavenCBZCI35' and a.package_name==PACKAGE
 assert subprocess.check_output([a.adb,'-P','5037','devices'],text=True).strip().splitlines()==['List of devices attached',SERIAL+'\tdevice']
 assert adb('emu','avd','name').splitlines()[0].strip()==a.avd_name
 props={k:adb('shell','getprop',k) for k in ('ro.kernel.qemu','ro.build.type','ro.debuggable','ro.build.version.sdk','sys.boot_completed')}
 assert props=={'ro.kernel.qemu':'1','ro.build.type':'user','ro.debuggable':'0','ro.build.version.sdk':'35','sys.boot_completed':'1'}
 assert not 'package:' in adb('shell','pm','path',PACKAGE,check=False)
 assert not re.search(r'account\s*\{',adb('shell','dumpsys','account'),re.I)
 adb('shell','cmd','connectivity','airplane-mode','enable');adb('shell','svc','wifi','disable');adb('shell','svc','data','disable')
 assert adb('shell','settings','get','global','airplane_mode_on')=='1'
 report['ci_device']=dict(props,serial=SERIAL,airplaneMode=True)
 report['exact_git_head']=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
 app=pathlib.Path(os.environ['GITHUB_WORKSPACE'])/'cbz-worker-app-source'
 report['exact_app_revision']=subprocess.check_output(['git','-C',str(app),'rev-parse','HEAD'],text=True).strip();assert report['exact_app_revision']==SOURCE
def wait_worker(a,report,adb,label):
 assert report.get('saf_picker_oracle',{}).get('status')=='SELECTED_EXACT'
 pid=adb('shell','pidof',PACKAGE);assert pid.isdecimal()
 deadline=time.monotonic()+240;out={'pid':pid,'verified':'NOT_RUN','events':[]};report['native_worker_receipt']=out
 while time.monotonic()<deadline:
  assert adb('shell','pidof',PACKAGE)==pid
  out['events']=markers(adb,pid)
  if len(out['events'])==len(ORDER):break
  time.sleep(.8)
 else:raise RuntimeError('Exact native worker terminal receipt missing')
 while time.monotonic()<deadline:
  scope=smoke._commit['scope'](label)
  if scope:out.update(verified='PASS',scope=scope);return
  time.sleep(.5)
 raise RuntimeError('Native worker committed; exact scoped UI absent')
def verify_worker(a,report,adb):
 record=report.get('native_worker_receipt',{});assert record.get('verified')=='PASS'
 assert record['pid']==adb('shell','pidof',PACKAGE) and len(markers(adb,record['pid']))==len(ORDER)
 report['admission']={'verified':'PASS','selectedGrant':'DENIED','selectedRoute':'DENIED','nativePixelProof':110,'perPageAdmissionGrants':0,'scope':'exact worker receipt'}
def trace(a,report,adb):
 smoke.ci_trace(a,report,adb)
 pid=adb('shell','pidof',PACKAGE,check=False)
 if pid.isdecimal():
  report.setdefault('native_worker_trace',[]).append({'pid':pid,'events':markers(adb,pid)})
  report.setdefault('native_reader_host_trace',[]).append({'pid':pid,'events':host_events(adb,pid)})
def host_events(adb,pid):
 assert pid.isdecimal()
 return reader.parse(adb('logcat','-d','-v','threadtime','--pid='+pid,'-s','BH_NATIVE_READER_LAB'),pid)
def await_event(adb,pid,predicate,seconds=120):
 deadline=time.monotonic()+seconds
 while time.monotonic()<deadline:
  e=host_events(adb,pid)
  if predicate(e):return e
  time.sleep(.15)
 raise RuntimeError('Exact native host receipt missing')
def app_foreground(adb,pid):
 assert adb('shell','pidof',PACKAGE)==pid
 active=adb('shell','dumpsys','activity','activities')
 assert any(PACKAGE+'/' in line and ('mResumedActivity' in line or 'topResumedActivity' in line) for line in active.splitlines()),'Synthetic reader not foreground'
def host_page(a,report,adb,wait_label,pid,page):
 wait_label(str(page)+' / 110',seconds=120)
 await_event(adb,pid,lambda events:any(x['event']=='FRAME_PRESENT' and x.get('page')==page for x in events))
 box=wait_label('Página del cómic QA',seconds=15)
 for _ in range(5):
  app_foreground(adb,pid);raw=smoke.screenshot(a,adb);app_foreground(adb,pid)
  w,h=__import__('struct').unpack('>II',raw[16:24]);x,y,z,b=box
  assert 0<=x<z<=w and 0<=y<b<=h,'Native image bounds outside viewport'
  # Native ImageView FIT_CENTER, sample central area only; independent RGB.
  roi=(x+(z-x)//5,y+(b-y)//5,z-(z-x)//5,b-(b-y)//5)
  try:result=smoke.pixels(raw,roi,page);break
  except AssertionError as error:last=str(error);time.sleep(1)
 else:raise AssertionError(last)
 result['pid']=pid;report.setdefault('ci_pixels',[]).append(result)
 pathlib.Path(a.report).with_name('page-'+str(len(report['ci_pixels']))+'-'+str(page)+'.png').write_bytes(raw)
def native_host_flow(a,report,adb,wait_label,tap,label,cold):
 pid=adb('shell','pidof',PACKAGE);assert pid.isdecimal();app_foreground(adb,pid)
 tap(wait_label('Abrir lector nativo QA',seconds=30,button=True))
 host_page(a,report,adb,wait_label,pid,1)
 tap(wait_label('Página siguiente',button=True));host_page(a,report,adb,wait_label,pid,2)
 x,y,z,w=wait_label('Ir a página');app_foreground(adb,pid);adb('shell','input','tap',str(z-8),str((y+w)//2))
 # The exact target must be observed, never assume slider behavior.
 host_page(a,report,adb,wait_label,pid,110)
 tap(wait_label('Página anterior',button=True));host_page(a,report,adb,wait_label,pid,109)
 tap(wait_label('Página siguiente',button=True));host_page(a,report,adb,wait_label,pid,110)
 report['native_reader_first']=reader.check(host_events(adb,pid),[1,2,110,109,110],1)
 cold();pid2=adb('shell','pidof',PACKAGE);assert pid2.isdecimal() and pid2!=pid
 app_foreground(adb,pid2);tap(wait_label('Abrir lector nativo QA',seconds=30,button=True))
 host_page(a,report,adb,wait_label,pid2,110)
 report['native_reader_cold']={'status':'PASS','firstPid':pid,'coldPid':pid2,'position':110}
 back=wait_label('Volver al librero',button=True);previous=wait_label('Página anterior',button=True)
 app_foreground(adb,pid2);tap(previous)
 # Do not force a stale phase or sleep to manufacture cancellation. A real
 # request must have been observed; if work already finished this is NOT_RUN.
 def requested_phase(events):
  indexes=[i for i,x in enumerate(events) if x['event']=='PAGE_REQUEST' and x.get('page')==109]
  return len(indexes)==1 and any(x['event'] in ('SOURCE_PROOF_BEGIN','DECODE_BEGIN','FRAME_PRESENT') for x in events[indexes[0]+1:])
 await_event(adb,pid2,requested_phase,seconds=15)
 app_foreground(adb,pid2);tap(back)
 events=await_event(adb,pid2,lambda e:any(x['event']=='HOST_RELEASE' for x in e),seconds=30)
 report['native_reader_cancel_events']=events
 report['native_reader_visibility_cancel']=reader.check(events,[110],110,cold=True,cancel=True)
 return
def cleanup(a,report,adb):
 if report.get('installed_exact_sha')=='PASS':
  try:trace(a,report,adb)
  except Exception:report['workerTrace']='UNAVAILABLE'
  if report.get('error'):
   try:pathlib.Path(a.report).with_name('first-failure.png').write_bytes(smoke.screenshot(a,adb))
   except Exception:pass
def kill_probe(a,report,adb,library,wait_label,label,tap,find):
 # Prove actual process death before terminal native catalog commit. This is
 # pre-commit rollback/cleanup, not a claim about power loss or mid-CAS.
 library();wait_label('2 libros descargados');tap(wait_label('Elegir archivo QA'))
 system=('com.android.documentsui','com.google.android.documentsui');item=find(('new.cbz',),seconds=15,packages=system)
 if not item:
  menu=find(('Show roots','Mostrar raíces','Abrir desde'),seconds=5,packages=system)
  if menu:tap(menu)
  root=find(('BookHaven synthetic','BookHaven QA'),seconds=10,packages=system,exact=False)
  if root:tap(root)
  item=find(('new.cbz',),seconds=15,packages=system)
 assert item,'No exact synthetic provider item for kill probe'
 old=adb('shell','pidof',PACKAGE);assert old.isdecimal()
 a2=copy.copy(a);a2.report=str(pathlib.Path(a.report).with_name('arm-kill-runtime.json'));kill={'pidBefore':old,'status':'NOT_RUN'};report['worker_precommit_kill']=kill
 smoke.ci_pick_exact(a2,kill,adb)
 deadline=time.monotonic()+30
 while time.monotonic()<deadline:
  events=markers(adb,old)
  if events:break
  time.sleep(.2)
 else:
  kill['reason']='WORKER_START_NOT_OBSERVED';pathlib.Path(a2.report).write_text(json.dumps(kill,indent=2));raise RuntimeError('Worker never started for actual kill proof')
 if any(x['event']=='NATIVE_IMPORT_STARTED' for x in events):
  # Never kill after the native mutation job started, even if the returned
  # COMMITTED receipt is still absent. Complete that same import instead.
  kill['reason']='TOO_FAST_NATIVE_IMPORT_ALREADY_STARTED';kill['eventsBeforeSkip']=events;pathlib.Path(a2.report).write_text(json.dumps(kill,indent=2))
  report['saf_picker_oracle']=kill['saf_picker_oracle'];wait_worker(a,report,adb,label);verify_worker(a,report,adb);return
 adb('shell','am','force-stop',PACKAGE)
 assert not adb('shell','pidof',PACKAGE,check=False),'Process did not exit'
 oldEvents=markers(adb,old)
 if not oldEvents or any(x['event']=='NATIVE_IMPORT_STARTED' for x in oldEvents):
  kill['reason']='NATIVE_IMPORT_START_RACED_FORCE_STOP';kill['eventsBeforeDeath']=oldEvents;pathlib.Path(a2.report).write_text(json.dumps(kill,indent=2));raise RuntimeError('Kill timing uncertain; no rollback assertion')
 kill['eventsBeforeDeath']=oldEvents;kill['phase']='ACTIVE_WORKER' if not any(x['event']=='WORKER_EXACT_110' for x in oldEvents) else 'READY_UNCOMMITTED'
 adb('shell','am','start','-W','-n',PACKAGE+'/org.brick.bookhaven.r13.NativeGameLabActivity');wait_label('NATIVE_GAME_READY',seconds=90)
 new=adb('shell','pidof',PACKAGE);assert new.isdecimal() and new!=old
 library();wait_label('2 libros descargados');assert not label('Abrir ficha de QA High Count Comic',seconds=2)
 kill.update(status='PASS',pidAfter=new,rootCount=2);pathlib.Path(a2.report).write_text(json.dumps(kill,indent=2))
def selftest():
 def line(e):return '12-29 18:00:00.000 123 123 I BH_CBZ_NATIVE: '+('BH_CBZ_NATIVE '+e+' 100' if e in JS else e)
 valid='\n'.join(map(line,ORDER));assert len(parse(valid))==len(ORDER)
 for bad in (valid+'\n'+line(ORDER[-1]),'\n'.join(map(line,ORDER[1:])),line('WORKER_BEGIN')+'\n'+line('NATIVE_COMMITTED')):
  try:parse(bad)
  except AssertionError:pass
  else:raise AssertionError('Stale/duplicate/out-of-order terminal accepted')
 assert len(parse(valid+'\n12-29 18:00:00.000 123 123 I BH_CBZ_NATIVE: PRIVATE token'))==len(ORDER)
 print('PASS exact ordered worker terminal oracle; 3 stale/duplicate/order negatives, unknown text omitted')
def main():
 r=pathlib.Path(os.environ['RUNNER_TEMP'])/'bh-cbz-ci';ev=r.parent/'bh-cbz-evidence';built=json.loads((r/'stage/build-report.json').read_text())
 assert built['package']==PACKAGE and built['permissions']==[] and built['compile']=='PASS'
 sdk=list((r/'sdk').rglob('aapt2'));sign=list((r/'sdk').rglob('apksigner'));assert len(sdk)==len(sign)==1
 source=pathlib.Path(os.environ['GITHUB_WORKSPACE'])/'cbz-worker-app-source/labs/native-durable-media/game-vertical/run-native-game-avd.py'
 selftest();smoke.selftest();reader.selftest()
 sys.argv=[str(source),'--apk',str(r/'stage/NativeGameLab.apk'),'--sha256',built['sha256'],'--aapt2',str(sdk[0]),'--apksigner',str(sign[0]),'--signer-sha256',built['signerSha256'],'--report',str(ev/'native-report.json'),'--adb',shutil.which('adb'),'--adb-port','5037','--serial',SERIAL,'--avd-name','BookHavenCBZCI35','--package-name',PACKAGE,'--cbz','--range-cbz','--large-range-cbz','--large-range-hundred','--saf']
 src=smoke.patch(source.read_text());route='    title=large_profile["title"] if a.large_range_cbz else "new"\n    if not a.range_visible_first:search(title)'
 assert src.count(route)==1
 src=src.replace(route,'    native_host_flow(a,report,adb,wait_label,tap,label,cold);return\n'+route)
 first='    if a.range_cache_proof:range_cache_flow();return\n    if a.range_visible_first:'
 assert src.count(first)==1
 src=src.replace(first,'    if a.range_cache_proof:range_cache_flow();return\n    if report.get("worker_precommit_kill",{}).get("reason")=="TOO_FAST_NATIVE_IMPORT_ALREADY_STARTED" and report.get("admission",{}).get("verified")=="PASS":report["native_range_import"]="PASS"\n    elif a.range_visible_first:')
 anchor='elif a.range_cbz:wait_label("NATIVE_GAME_READY",seconds=90);range_cbz_flow()'
 assert src.count(anchor)==1;src=src.replace(anchor,'elif a.range_cbz:wait_label("NATIVE_GAME_READY",seconds=90);report["worker_precommit_kill"]={"status":"NOT_RUN","reason":"PRIOR_VERIFIED_SEPARATE_RUN"};range_cbz_flow()')
 scope=dict(vars(smoke),__file__=str(source),__name__='__main__',ci_preflight=preflight,ci_wait_commit=wait_worker,ci_assert_admission=verify_worker,ci_trace=trace,ci_cleanup=cleanup,kill_probe=kill_probe,native_host_flow=native_host_flow)
 exec(compile(src,str(source),'exec'),scope)
 result=json.loads((ev/'native-report.json').read_text())
 assert not result.get('error') and result['admission']['verified']=='PASS'
 assert result['worker_precommit_kill']=={'status':'NOT_RUN','reason':'PRIOR_VERIFIED_SEPARATE_RUN'}
 assert [x['page'] for x in result['ci_pixels']]==[1,2,110,109,110,110] and result['ci_pixels'][-1]['pid']!=result['ci_pre_cold_pid']
 assert result['native_reader_first']['status']==result['native_reader_cold']['status']=='PASS'
 assert result['native_reader_visibility_cancel']['visibilityRevoked']==result['native_reader_visibility_cancel']['noLateFrame']=='PASS'
 # In-flight cancellation timing remains separately reported, not silently PASS.
 assert result['native_reader_visibility_cancel']['status']=='PASS','In-flight cancellation NOT_RUN; preserve exact page/cold proof'
 print('PASS exact worker admission, direct native reader pages and actual cold position, stale owner denied, visible cancellation and no late frame. NOT a main p95/memory benchmark.')
if __name__=='__main__':
 if sys.argv[1:]==['--selftest']:selftest()
 else:main()
