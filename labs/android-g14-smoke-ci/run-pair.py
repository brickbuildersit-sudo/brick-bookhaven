#!/usr/bin/env python3
"""One bounded PDF smoke per exact synthetic A/B, actual user actions. No p95."""
import hashlib,json,os,pathlib as P,re,subprocess as S,sys,time,zipfile
from provider_oracle import parse_provider,marker,assert_same
from native_bootstrap import room_controls,png_receipt
ADB,R,T=sys.argv[1],P.Path(sys.argv[2]),P.Path(sys.argv[3]);SER='emulator-5554'
PKGS={a:'org.brick.bookhaven.g14perf'+a for a in ('base','candidate')}
OUT=R/'runtime'; remote='/sdcard/Download/new.pdf'
def require(x,m):
 if not x:raise RuntimeError(m)
def cmd(*x,timeout=30):
 return S.check_output([ADB,'-s',SER,*x],text=True,stderr=S.PIPE,timeout=timeout).strip()
def no_pid(pkg):return cmd('shell','pidof '+pkg+' || true')==''
def own(pkg):
 pid=cmd('shell','pidof',pkg);require(pid.isdecimal(),'OWN_PID_UNKNOWN');return pid
def identity(pkg):
 pid=own(pkg);raw=cmd('shell','cat','/proc/'+pid+'/stat');m=re.fullmatch(r'(\d+) \(.*\) [A-Za-z] (.+)',raw)
 require(m and m[1]==pid and len(m[2].split())>=19 and m[2].split()[18].isdigit(),'PROCESS_START_UNKNOWN')
 return {'pid':int(pid),'ticks':int(m[2].split()[18])}
def foreground(pkg):
 return any(pkg+'/' in x for x in cmd('shell','dumpsys','window').splitlines() if 'mCurrentFocus=' in x)
def scope(arm,phase):
 call=[sys.executable,str(T/'offline-oracle.py'),'--adb',ADB,'--serial',SER,'--report',str(OUT/f'offline-{arm}-{phase}.json')]
 S.run(call,check=True,stdout=S.PIPE,stderr=S.PIPE,timeout=55)
def invoke(argv,timeout=45):
 r=S.run(argv,text=True,capture_output=True,timeout=timeout);lines=r.stdout.splitlines()
 require(bool(lines),'NO_STRUCTURED_RESULT')
 try:j=json.loads(lines[-1])
 except (json.JSONDecodeError,TypeError):raise RuntimeError('INVALID_STRUCTURED_RESULT') from None
 return r.returncode,j
class ActionFailure(RuntimeError):
 def __init__(self,act,evidence):
  super().__init__('UI_'+act.upper().replace(' ','_')+'_FAILED');self.action=act;self.evidence=evidence
def action(pkg,act,wait=0):
 until=time.monotonic()+wait;attempts=0;first=None;last=None
 while True:
  attempts+=1
  try:rc,j=invoke(['node',str(T/'ui-action.mjs'),json.dumps(dict(adb=ADB,serial=SER,package=pkg,action=act))],timeout=40)
  except Exception as e:
   host_code='HOST_ACTION_TIMEOUT' if isinstance(e,S.TimeoutExpired) else 'HOST_ACTION_RESULT_UNAVAILABLE'
   last={'phase':'HOST_ACTION','failureCode':host_code}
   raise ActionFailure(act,{'attempts':attempts,'first':first or last,'last':last}) from None
  if rc==0 and j.get('status')=='PASS':return j
  # ui-action returns only allowlisted phase/failure codes and finite diagnostic
  # observations (no raw logs, URLs, response/body or wall-clock samples).
  last={k:j[k] for k in ('phase','failureCode','diagnostic') if k in j};first=first or last
  if time.monotonic()>=until:raise ActionFailure(act,{'attempts':attempts,'first':first,'last':last})
  # Observation only after prior action; never retry a tap.
  require(act in ('ready','receipt','page1','page2'),'ACTION_RETRY_FORBIDDEN')
  time.sleep(.5)
def bootstrap_native_diagnostic(pkg):
 # Only the exact app on verified fresh CI AVD; collect finite visible controls
 # and hash-only screenshot, never raw XML/PNG on network or logs.
 result={'scope':'OWN_SYNTHETIC_APP_ONLY','nativeRoom':{'status':'NOT_RUN'},'screenshot':{'status':'NOT_RUN'}}
 if not foreground(pkg):return result
 try:
  raw=S.check_output([ADB,'-s',SER,'exec-out','screencap','-p'],timeout=15,stderr=S.PIPE)
  require(foreground(pkg),'DIAGNOSTIC_FOREGROUND_CHANGED')
  result['screenshot']=png_receipt(raw)
 except Exception:result['screenshot']={'status':'UNAVAILABLE'}
 path='/sdcard/g14-bootstrap-room.xml';created=False
 try:
  require(foreground(pkg),'DIAGNOSTIC_FOREGROUND_CHANGED')
  require(cmd('shell','test -e '+path+' && echo PRESENT || true')=='','DIAGNOSTIC_XML_EXISTS')
  require('dumped to' in cmd('shell','uiautomator','dump',path,timeout=18),'DIAGNOSTIC_XML_DUMP_FAILED');created=True
  require(foreground(pkg),'DIAGNOSTIC_FOREGROUND_CHANGED')
  raw=cmd('shell','cat',path,timeout=10);require(foreground(pkg),'DIAGNOSTIC_FOREGROUND_CHANGED')
  result['nativeRoom']=room_controls(raw,pkg)
 except Exception:result['nativeRoom']={'status':'UNAVAILABLE'}
 finally:
  if created:
   try:cmd('shell','rm',path,timeout=8)
   except Exception:result['cleanup']='XML_CLEANUP_UNVERIFIED'
 return result
def start(pkg,ev,phase):
 require(no_pid(pkg),'COLD_PROCESS_ALREADY_RUNNING')
 cmd('shell','am','start','-W','-n',pkg+'/org.brick.bookhaven.r13.MainActivity')
 end=time.monotonic()+25
 while time.monotonic()<end and not foreground(pkg):time.sleep(.5)
 require(foreground(pkg),'FOREGROUND_UNREADY')
 obs=action(pkg,'ready',wait=20)
 ev.setdefault('bootstrap',{})[phase]=obs.get('diagnostic',{})
 return identity(pkg)
def stop(pkg):
 old=identity(pkg);cmd('shell','am','force-stop',pkg);require(no_pid(pkg),'FORCE_STOP_UNVERIFIED');return old
def preview(pkg,from_room,events):
 # Source mountShelf automatically reselects initialId on reader return. Do
 # not close already open doors or reselect the exact already-inspected book.
 used=set()
 decisions={'OPEN_LIBRARY':'Biblioteca','OPEN_MOON':'Luna del librero','OPEN_TITLE':'Abrir ficha de new PDF fixture','OPEN_SEARCH':'Buscar en la biblioteca','TYPE_SEARCH':'search-fixture'}
 for i in range(6):
  j=action(pkg,'navigation');state=j['decision'];events.append({'decision':state,'witness':j['witness']})
  if i==0 and from_room:require(state=='OPEN_LIBRARY','EXPECTED_COLD_ROOM')
  if state=='PREVIEW_READY':return
  require(state in decisions and state not in used,'NAVIGATION_REFUSED_OR_REPEATED')
  used.add(state);action(pkg,decisions[state])
 raise RuntimeError('NAVIGATION_ACTION_BUDGET')
def visual(pkg,arm,phase,n):
 require(foreground(pkg),'VISUAL_FOREGROUND')
 png=S.check_output([ADB,'-s',SER,'exec-out','screencap','-p'],timeout=20,stderr=S.PIPE);require(png[:8]==b'\x89PNG\r\n\x1a\n' and 0<len(png)<10_000_000 and foreground(pkg),'VISUAL_CAPTURE')
 f=OUT/f'{arm}-{phase}.png';require(not f.exists(),'VISUAL_CLASH');f.write_bytes(png)
 rc,j=invoke([sys.executable,str(T/'verify-visual.py'),'--png',str(f),'--format','pdf','--expected',f'new synthetic page {n}','--forbidden',f'new synthetic page {3-n}'],timeout=25)
 return rc,j
def timed(pkg,arm,mode,n,phase,events):
 spec=dict(adb=ADB,serial=SER,avd='BookHavenG14PDFCI',format='pdf',mode=mode,package=pkg,target='pdf:'+str(n),timeoutMs=45000,action='Página siguiente' if mode=='transition' else 'Leer')
 rc,j=invoke(['node',str(T/'cdp-sample.mjs'),json.dumps(spec)],timeout=70)
 # Collect independent actual pixels even if readiness failed, as long as our app remains foreground.
 evidence={'timing':j,'timingExit':rc,'visual':{'status':'NOT_RUN'}}
 events[phase]=evidence
 if foreground(pkg):
  vr,v=visual(pkg,arm,phase,n);evidence['visual']=v;evidence['visualExit']=vr
 require(rc==0 and j.get('status')=='PASS' and j.get('trustedAction') is True and evidence['visual'].get('visual')=='PASS','SAMPLE_FAILED_'+phase.upper())
def main():
 require(os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('GITHUB_REPOSITORY')=='brickbuildersit-sudo/brick-bookhaven' and os.environ.get('GITHUB_REF')=='refs/heads/refactor/r50.5-engineering','EXACT_CI_SCOPE')
 require(cmd('emu','avd','name').splitlines()[0]=='BookHavenG14PDFCI','AVD_IDENTITY')
 require(cmd('shell','wm','size').splitlines()[-1].endswith('786x1704'),'EXACT_VIEWPORT')
 provider=parse_provider(cmd('shell','dumpsys','webviewupdate'))
 provider_name,provider_version=provider
 initial_marker=marker(provider)
 print(json.dumps({'phase':'INITIAL_WEBVIEW_PROVIDER',**initial_marker},sort_keys=True),flush=True)
 def provider_state():
  return assert_same(provider,parse_provider(cmd('shell','dumpsys','webviewupdate')))
 report={'scope':'synthetic retail-source PDF smoke only; no p95/battery/production','provider':initial_marker,'batteryThermal':'NOT_RUN_PHYSICAL_REQUIRED','p95':'NOT_RUN_SMOKE_ONLY','anrLongSession':'NOT_RUN_SMOKE_ONLY','arms':{},'status':'NOT_RUN'}
 try:
  require(cmd('forward','--list')=='' and cmd('reverse','--list')=='','PREEXISTING_FORWARD_OR_REVERSE')
  require(all(('package:'+p) not in cmd('shell','pm','list','packages',p).splitlines() for p in PKGS.values()),'PACKAGE_PREEXISTS')
  fixture=R/'fixtures/new.pdf';require(hashlib.sha256(fixture.read_bytes()).hexdigest()=='449c6bcbbb36d5da66da51c5ec3b5f9c94d6a8a82cfeec52d86b884ff0338496','FIXTURE_HASH')
  require(cmd('shell','test -e '+remote+' && echo PRESENT || true')=='','REMOTE_FIXTURE_PREEXISTS')
  cmd('push',str(fixture),remote);require(cmd('shell','sha256sum',remote).split()[0]=='449c6bcbbb36d5da66da51c5ec3b5f9c94d6a8a82cfeec52d86b884ff0338496','PUSH_HASH')
  for arm,pkg in PKGS.items():
   ev={};report['arms'][arm]=ev;other=next(p for p in PKGS.values() if p!=pkg)
   try:
    require(no_pid(other),'OTHER_ARM_ACTIVE')
    ev['providerPre']=provider_state()
    apk=R/'build-final'/arm/f'G14-{arm}.apk';ev['apkSha256']=hashlib.sha256(apk.read_bytes()).hexdigest()
    S.run([sys.executable,str(T/'verify-stage.py'),str(R/'stages'/arm),arm,str(R/'build-final'/arm)],check=True,stdout=S.PIPE,stderr=S.PIPE,timeout=30)
    require(('package:'+pkg) not in cmd('shell','pm','list','packages',pkg).splitlines(),'PACKAGE_PREEXISTS')
    require(cmd('install',str(apk),timeout=45).endswith('Success'),'INSTALL_FAILED')
    paths=cmd('shell','pm','path',pkg).splitlines();require(len(paths)==1 and paths[0].startswith('package:') and paths[0].endswith('/base.apk'),'EXACT_INSTALLED_PATH')
    require(cmd('shell','sha256sum',paths[0].removeprefix('package:')).split()[0]==ev['apkSha256'],'INSTALLED_HASH_MISMATCH')
    scope(arm,'pre');ev['setupPid']=start(pkg,ev,'setup')
    require(action(pkg,'navigation')['decision']=='OPEN_LIBRARY','EXPECTED_SETUP_ROOM');action(pkg,'Biblioteca');require(action(pkg,'navigation')['decision']=='OPEN_MOON','EXPECTED_SETUP_CLOSED_SHELF');action(pkg,'Luna del librero');action(pkg,'Importar desde dispositivo')
    rc,j=invoke([sys.executable,str(T/'pick-file.py'),ADB,pkg,SER],timeout=90);ev['picker']=j;require(rc==0 and j.get('status')=='PICKER_RETURNED','SAF_PICKER_FAILED')
    ev['importReceipt']=action(pkg,'receipt',wait=50)
    # Receipt is necessary but not sufficient: baseline writes localStorage
    # before asynchronous shelf arrival and final import completion.
    ev['importSettled']=action(pkg,'import-settled')
    action(pkg,'Cerrar');require(action(pkg,'navigation')['decision']=='OPEN_LIBRARY','IMPORT_ROOM_RETURN_UNVERIFIED')
    ev['beforeColdReceipt']=action(pkg,'receipt')
    # Cold starts from durable imported source; warm and transition use same PID.
    old=stop(pkg);ev['coldPid']=start(pkg,ev,'cold');require(old['pid']!=ev['coldPid']['pid'] and old['ticks']!=ev['coldPid']['ticks'],'COLD_IDENTITY_UNVERIFIED')
    ev['coldReceiptBeforePreview']=action(pkg,'receipt',wait=10)
    ev['coldRoute']=[];preview(pkg,True,ev['coldRoute']);timed(pkg,arm,'cold_open',1,'cold',ev)
    require(identity(pkg)==ev['coldPid'],'COLD_PID_CHANGED')
    action(pkg,'Cerrar PDF');ev['warmRoute']=[];preview(pkg,False,ev['warmRoute']);timed(pkg,arm,'warm_open',1,'warm',ev)
    require(identity(pkg)==ev['coldPid'],'WARM_PID_CHANGED')
    timed(pkg,arm,'transition',2,'transition',ev);require(identity(pkg)==ev['coldPid'],'TRANSITION_PID_CHANGED')
    # Separate untimed PSS observation. No inference if exact renderer binding unknown.
    ev['providerPssBefore']=provider_state()
    rc,m=invoke([sys.executable,str(T/'pss.py'),'--adb',ADB,'--serial',SER,'--package',pkg,'--provider',provider_name,'--avd','BookHavenG14PDFCI'],timeout=100);ev['pss']=m
    ev['providerPssAfter']=provider_state()
    # Preserve cold page2 and exact stored file; do not treat one observation as statistical result.
    old=stop(pkg);ev['persistencePid']=start(pkg,ev,'persistence');require(old['pid']!=ev['persistencePid']['pid'] and old['ticks']!=ev['persistencePid']['ticks'],'PERSISTENCE_PID_UNKNOWN')
    ev['coldReceipt']=action(pkg,'receipt',wait=10);ev['persistenceRoute']=[];preview(pkg,True,ev['persistenceRoute']);action(pkg,'Leer');ev['coldPage2DOM']=action(pkg,'page2',wait=30)
    rc2,v=visual(pkg,arm,'cold-page2',2);ev['coldPage2Visual']=v;require(rc2==0,'PERSISTENCE_VISUAL_FAILED')
    scope(arm,'post');ev['status']='PASS_SUBTEST_ONLY' if rc==0 and m.get('combinedKiB',0)>0 else 'INCOMPLETE_PSS'
   except Exception as ex:
    ev['status']='FAIL_OR_INCOMPLETE';ev['failure']=str(ex)[:100] if isinstance(ex,RuntimeError) else type(ex).__name__
    if isinstance(ex,ActionFailure):
     ev['actionFailure']=ex.evidence
     if ex.action=='ready':ev['bootstrapNativeDiagnostic']=bootstrap_native_diagnostic(pkg)
   finally:
    # Never touch other/current official packages, no state clearing.
    if not no_pid(pkg):cmd('shell','am','force-stop',pkg)
    try:ev['providerPost']=provider_state()
    except Exception as ex:
     ev['status']='FAIL_OR_INCOMPLETE';ev['providerPostFailure']=str(ex)[:100] if isinstance(ex,RuntimeError) else type(ex).__name__
   print(json.dumps({'arm':arm,**ev},sort_keys=True),flush=True)
  require(cmd('forward','--list')=='' and cmd('reverse','--list')=='','FORWARD_OR_REVERSE_RESIDUE')
  report['status']='SMOKE_SUBTEST_ONLY' if all(x.get('status')=='PASS_SUBTEST_ONLY' for x in report['arms'].values()) and len(report['arms'])==2 else 'FAIL_OR_INCOMPLETE'
 finally:
  (OUT/'smoke.json').write_text(json.dumps(report,indent=2,sort_keys=True));print(json.dumps({'scope':report['scope'],'status':report['status'],'arms':{a:v.get('status') for a,v in report['arms'].items()}},sort_keys=True),flush=True)
 return 0 if report['status']=='SMOKE_SUBTEST_ONLY' else 1
if __name__=='__main__':sys.exit(main())
