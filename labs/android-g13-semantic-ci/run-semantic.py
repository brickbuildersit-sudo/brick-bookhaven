#!/usr/bin/env python3
"""Disposable CI only. Actual Android AccessibilityNodeInfo action lane, not TalkBack."""
import argparse,hashlib,importlib.util,json,os,pathlib,re,signal,subprocess,sys,time,zipfile
BASE=pathlib.Path(__file__).resolve().parents[1]/'android-g13-ci'/'run-g13-avd.py'
spec=importlib.util.spec_from_file_location('g13_base',BASE);base=importlib.util.module_from_spec(spec);spec.loader.exec_module(base)
PROBE='org.brick.bookhaven.g13semanticprobe'
COMPONENT=PROBE+'/.SemanticProbe'
MODE='Mantener controles de lectura visibles'
# Output is fixed known fields only; never preserve uncontrolled instrumentation output.
FIELDS={'phase','result','reason','stockControl','modeEnableBounds','modeEnableAction','modeDisableBounds','modeDisableAction','modeInitial','modePressed','modeReleased','modeInitialBounds','modeRoleClass','modeCheckable','modeNativeStateDescription','modeFocus','modeFocusBefore','closeBounds','previousBounds','nextBounds','audioToggleBounds','spokenPlayback','modeRoundTrip'}
def require(value,message):
 if not value:raise base.EvidenceError(message)
def parse_probe(raw):
 require(len(raw)<=16000,'Probe output exceeds limit')
 values={}
 for line in raw.splitlines():
  m=re.fullmatch(r'INSTRUMENTATION_RESULT: ([A-Za-z]+)=([^\r\n]{0,300})',line)
  if not m:continue
  key,value=m.groups();require(key in FIELDS and key not in values,'Unapproved/duplicate probe result')
  # Sanitized exact labels, bounds, codes and known native status tokens only.
  if key=='reason':require(re.fullmatch(r'[A-Z_]+(?: (?:Mantener controles de lectura visibles|Cerrar libro|Página anterior|Página siguiente|Audiolibro|modeEnable|modeDisable|modeInitial|close|previous|next|audioToggle))?',value) is not None,'Unapproved failure reason')
  elif key=='modeRoleClass':require(value in {'android.widget.CheckBox','android.widget.Switch','android.widget.Button','android.widget.ToggleButton','android.view.View','OTHER'},'Unapproved role class')
  elif key=='modeCheckable':require(value in {'CHECKABLE','NOT_CHECKABLE'},'Unapproved checkable state')
  elif key=='modeNativeStateDescription':require(value in {'ABSENT','OTHER','ON','OFF','CHECKED','NOT_CHECKED','SELECTED','NOT_SELECTED'},'Unapproved state-description token')
  elif key.endswith('Bounds'):require(re.fullmatch(r'-?\d+ -?\d+ -?\d+ -?\d+',value) is not None,'Invalid probe bounds')
  else:require(value in {'stock','text','pdf','comic','PASS','FAIL','ACCEPTED','VERIFIED','RETAINED','NOT_RUN'},'Unapproved probe value')
  values[key]=value
 codes=re.findall(r'^INSTRUMENTATION_CODE: (-?\d+)$',raw,re.M)
 require(len(codes)==1 and values.get('result') in {'PASS','FAIL'},'Missing instrumentation status')
 if values['result']=='PASS':require(codes==['-1'],'Probe PASS code mismatch')
 else:require(codes!=['-1'],'Probe FAIL code mismatch')
 return values
def mode_actions_pass(actual):
 return (actual.get('result')=='PASS' and actual.get('modeRoundTrip')=='PASS'
  and actual.get('modeRoleClass')=='android.widget.CheckBox' and actual.get('modeCheckable')=='CHECKABLE'
  and bool(actual.get('modeInitialBounds'))
  and actual.get('modeFocus')==actual.get('modeFocusBefore')=='RETAINED'
  and actual.get('modeEnableAction')==actual.get('modeDisableAction')=='ACCEPTED'
  and actual.get('modeInitial')==actual.get('modePressed')==actual.get('modeReleased')=='VERIFIED')
def digest(path):
 return hashlib.sha256(path.read_bytes()).hexdigest()
def apk_receipt(apk,report,pkg,aapt2,apksigner,revision=None):
 r=json.loads(report.read_text())
 require(r['package']==pkg and r['compile']=='PASS' and r['permissions']==[] and re.fullmatch('[a-f0-9]{64}',r['sha256']) and re.fullmatch('[a-f0-9]{64}',r['signerSha256']),'Invalid build receipt')
 if revision:require(r['revision']==revision,'Wrong probe source revision')
 require(digest(apk)==r['sha256'],'APK digest mismatch')
 sig=subprocess.check_output([apksigner,'verify','--verbose','--print-certs',str(apk)],text=True,timeout=60)
 require('Number of signers: 1' in sig and 'Verified using v2 scheme (APK Signature Scheme v2): true' in sig and 'Verified using v3 scheme (APK Signature Scheme v3): true' in sig,'Unexpected signature scheme')
 require(re.findall(r'certificate SHA-256 digest: ([a-f0-9]{64})',sig)==[r['signerSha256']],'Signer receipt mismatch')
 require(subprocess.check_output([aapt2,'dump','permissions',str(apk)],text=True).strip().splitlines()==['package: '+pkg],'Unexpected permissions or package')
 if pkg==PROBE:
  with zipfile.ZipFile(apk) as z:
   names=z.namelist();require(z.testzip() is None and len(names)==len(set(names)) and 'classes.dex' in names,'Invalid probe APK ZIP')
   require(all(not n.startswith(('assets/','lib/','res/')) for n in names),'Unexpected probe payload')
 return r
class SemanticLab(base.Lab):
 def __init__(self,a,receipts):
  super().__init__(a);self.receipts=receipts;self.installed=[]
  self.report.update(scope='Disposable API35 user AVD; actual native AX actions; no physical/spoken TalkBack',nativeGraphicTransitions='NOT_RUN',spokenTalkBack='NOT_RUN',receipts=receipts,cleanup='NOT_RUN')
 def preflight(self):
  super().preflight()
  require(not self.command('shell','pm','path',PROBE,check=False).startswith('package:'),'Refusing pre-existing probe')
  counts=self.command('shell',"dumpsys account | grep -E '^ *Accounts: [0-9]+$'")
  values=re.findall(r'^ *Accounts: (\d+)$',counts,re.M)
  require(values and all(v=='0' for v in values),'Account-free AVD unverified')
  self.report['accountControl']='PASS'
 def install_owned(self,apk,pkg):
  require('Success' in self.command('install',str(apk),timeout=90),'Install failed')
  self.installed.append(pkg)
  self.verify_installed(pkg)
 def verify_installed(self,pkg):
  path=self.command('shell','pm','path',pkg).removeprefix('package:')
  require(path.startswith('/data/app/') and '\n' not in path,'Installed APK path mismatch')
  require(self.command('shell','sha256sum',path).split()[0]==self.receipts[pkg]['sha256'],'Installed SHA mismatch')
 def instrument(self,phase):
  # No shell-specified arbitrary component/selector.
  require(phase in {'stock','text'},'Invalid probe phase')
  output=self.command('shell','am','instrument','-w','-e','phase',phase,COMPONENT,timeout=90)
  return parse_probe(output)
 def stock_exact(self):
  self.command('shell','am','start','-W','-a','android.settings.SETTINGS')
  nodes=self.wait(base.stock_positive,'com.android.settings',seconds=20)
  require(base.stock_positive(nodes),'Stock positive control unavailable')
  actual=self.instrument('stock')
  self.report['stockProbe']=actual
  require(actual.get('result')==actual.get('stockControl')=='PASS','Stock native probe failed')
  negative=self.instrument('text');self.report['wrongWindowNegative']=negative
  require(negative.get('result')=='FAIL' and negative.get('reason')=='FOREGROUND_NOT_EXPECTED_PACKAGE','Wrong foreground negative failed')
  self.report['stockControl']='PASS'
  self.command('shell','input','keyevent','HOME')
 def profile(self,name,scale):
  row={'profile':name,'fontScale':scale,'result':'FAIL','screens':{}}
  self.report['profiles'].append(row);self.profile_deadline=time.monotonic()+240
  try:
   self.command('shell','am','force-stop',base.PKG)
   self.set_screen('0',scale)
   self.command('shell','am','start','-W','-n',base.ACTIVITY)
   ready=self.wait(lambda n:any('NATIVE_GAME_READY' in base.labels(x) for x in n),seconds=90)
   require(any('NATIVE_GAME_READY' in base.labels(x) for x in ready),'Room readiness not verified')
   row['screens']['room']=self.screenshot(name+'-room');self.viewport=tuple(row['screens']['room']['px'])
   require(self.viewport[0]<self.viewport[1],'Portrait profile not realized')
   book=self.room_book();row['bookReachability']=self.book_reachability
   x1,y1,x2,y2=base.bounds(book)
   require(self.foreground(),'Foreground changed')
   self.command('shell','input','tap',str((x1+x2)//2),str((y1+y2)//2))
   self.wait_label(base.READER)
   require(self.has_no_chrome(self.wait(self.has_no_chrome,seconds=15)),'Reader not chrome-hidden')
   row['screens']['hidden']=self.screenshot(name+'-hidden')
   actual=self.instrument('text');row['nativeActions']=actual
   require(mode_actions_pass(actual),'Native semantic action oracle failed')
   require(self.has_chrome(self.wait(self.has_chrome,seconds=12)),'Chrome not shown after explicit mode round trip')
   row['screens']['afterMode']=self.screenshot(name+'-afterMode')
   self.center_reader_tap(self.wait_label(base.READER))
   require(self.has_no_chrome(self.wait(self.has_no_chrome,seconds=12)),'Ordinary touch hide regressed')
   self.center_reader_tap(self.wait_label(base.READER))
   require(self.has_chrome(self.wait(self.has_chrome,seconds=12)),'Ordinary touch reveal regressed')
   self.tap('Cerrar libro');self.room_book()
   row['ordinaryTouch']='PASS';row['result']='PASS'
  except Exception as ex:
   row['reason']=str(ex)[:200] if isinstance(ex,base.EvidenceError) else type(ex).__name__
   try:row['screens']['failure']=self.screenshot(name+'-failure')
   except Exception:row['failureScreenshot']='UNAVAILABLE'
  finally:self.profile_deadline=float('inf');self.save()
 def cleanup(self):
  status={}
  for pkg in reversed(self.installed):
   try:
    self.verify_installed(pkg)
    require('Success' in self.command('uninstall',pkg),'Uninstall failed')
    status[pkg]=not self.command('shell','pm','path',pkg,check=False).startswith('package:')
   except Exception:status[pkg]=False
  self.report['cleanup']='PASS' if len(status)==2 and all(status.values()) else 'FAIL'
  self.report['cleanupPackages']=status

def main():
 require(os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('RUNNER_OS')=='Linux','Disposable CI only')
 p=argparse.ArgumentParser()
 for field in ('adb','aapt2','apksigner','serial','avd-name','revision'):p.add_argument('--'+field,required=True)
 for field in ('apk','apk-report','probe','probe-report','report-dir'):p.add_argument('--'+field,required=True,type=pathlib.Path)
 p.add_argument('--adb-port',type=int,required=True);a=p.parse_args()
 require(re.fullmatch('[a-f0-9]{40}',a.revision),'Exact revision required')
 receipts={base.PKG:apk_receipt(a.apk,a.apk_report,base.PKG,a.aapt2,a.apksigner),PROBE:apk_receipt(a.probe,a.probe_report,PROBE,a.aapt2,a.apksigner,a.revision)}
 a.sha256=receipts[base.PKG]['sha256'];base.synthetic_apk(a.apk,a.sha256,a.aapt2)
 a.report_dir.mkdir(parents=True,exist_ok=False);lab=SemanticLab(a,receipts)
 def stop(signum,_):raise KeyboardInterrupt('Termination')
 signal.signal(signal.SIGTERM,stop)
 try:
  lab.preflight();lab.install_owned(a.probe,PROBE);lab.install_owned(a.apk,base.PKG);lab.stock_exact()
  for name,scale in [('portrait1','1.0'),('portrait2','2.0')]:lab.profile(name,scale)
 except Exception as ex:lab.report['error']=str(ex)[:200] if isinstance(ex,base.EvidenceError) else type(ex).__name__
 finally:lab.restore();lab.cleanup();lab.save()
 passed=all(lab.report.get(k)=='PASS' for k in ('preflight','accountControl','stockControl','restoration','cleanup')) and len(lab.report['profiles'])==2 and all(x['result']=='PASS' for x in lab.report['profiles'])
 print(json.dumps(lab.report,ensure_ascii=False));raise SystemExit(0 if passed else 1)
if __name__=='__main__':main()
