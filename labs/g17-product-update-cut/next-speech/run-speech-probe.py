#!/usr/bin/env python3
"""Actual caller-frame + product staged local speech DAST. Disposable API35 AVD only."""
import argparse,hashlib,json,pathlib,re,subprocess,time,zipfile
PKG='org.brick.bookhaven.g17speechcut'
ACT=PKG+'/org.brick.bookhaven.r13.SpeechProbeActivity'
def check(v,msg):
 if not v:raise RuntimeError(msg)
def main():
 p=argparse.ArgumentParser()
 for n in ('adb','serial','avd-name','aapt2','apk','sha256','report-dir'):p.add_argument('--'+n,required=True)
 a=p.parse_args()
 base=[a.adb,'-s',a.serial];dest=pathlib.Path(a.report_dir);dest.mkdir(parents=True,exist_ok=False)
 r={'result':'FAIL','scope':'isolated AndroidX WebView staged decor UI, real installed offline TTS only','observations':[]}
 def cmd(*args,binary=False,timeout=30):return subprocess.check_output([*base,*args],timeout=timeout,text=not binary)
 def prop(k):return cmd('shell','getprop',k).strip()
 def foreground():
  lines=cmd('shell','dumpsys','window','windows').splitlines()
  return any('mCurrentFocus=' in line and PKG in line for line in lines)
 def snapshot(name):
  if foreground(): (dest/(name+'.png')).write_bytes(cmd('exec-out','screencap','-p',binary=True))
 def run(forced):
  cmd('shell','am','force-stop',PKG)
  start=cmd('shell','am','start','-W','-n',ACT,'--ez','forceUnsupported',str(forced).lower());check('Status: ok' in start,'Activity not launched')
  pid=cmd('shell','pidof',PKG).strip();check(re.fullmatch('[0-9]+',pid),'Missing exact package PID')
  required='G17_SPEECH_UNSUPPORTED_PASS' if forced else 'G17_SPEECH_PROBE_PASS'
  lines=[]
  for _ in range(240):
   lines=cmd('logcat','--pid='+pid,'-d','-s','BH_G17_SPEECH:I','*:S').splitlines()
   if any(required in x or 'G17_SPEECH_PROBE_FAIL' in x for x in lines):break
   time.sleep(.5)
  # Retain only fixed synthetic codes, no raw system log.
  codes=[m.group(1) for line in lines if (m:=re.search(r'BH_G17_SPEECH: ([A-Za-z0-9_]+)$',line))]
  r['observations'].append({'forcedUnsupported':forced,'pid':pid,'codes':codes})
  snapshot('unsupported' if forced else 'positive')
  check(required in codes,'Missing exact UI terminal oracle')
  if forced:check(not any(x.startswith('ALLOW_') or x=='ENGINE_ACCEPT' for x in codes),'Unsupported native call')
  else:
   check('G17_SPEECH_FRAME_ATTEMPTED' in codes and 'DENY_FRAME' in codes,'Same-origin iframe denial missing')
   check(codes.count('DENY_PROTOCOL')>=3,'Generation/replay/duplicate denial missing')
   check('G17_SPEECH_INVALID_VOICE_PASS' in codes,'Unknown voice denial missing')
   check('G17_SPEECH_EN_PASS' in codes or 'G17_SPEECH_EN_NOT_RUN' in codes,'English status missing')
   if 'G17_SPEECH_EN_PASS' in codes:check('G17_SPEECH_CANCEL_PASS' in codes and 'ENGINE_STOP_ACK' in codes,'Cancellation incomplete')
   check(('G17_SPEECH_ES_DECOR_PASS' in codes)!=('G17_SPEECH_ES_DECOR_UNAVAILABLE' in codes),'Spanish status missing or conflicting')
   if 'G17_SPEECH_EN_NOT_RUN' in codes or 'G17_SPEECH_ES_DECOR_UNAVAILABLE' in codes:r['limitations']='Actual oral parity incomplete for unavailable installed offline locale; explicit denial verified only' 
 try:
  check(re.fullmatch('emulator-[0-9]+',a.serial),'Physical device refused')
  check(cmd('emu','avd','name').splitlines()[0].strip()==a.avd_name,'AVD mismatch')
  check(prop('ro.kernel.qemu')=='1' and prop('ro.debuggable')=='0' and prop('ro.build.type')=='user' and prop('ro.build.version.sdk')=='35','Not API35 user AVD')
  check(cmd('shell','settings','get','global','airplane_mode_on').strip()=='1' and cmd('shell','settings','get','global','wifi_on').strip()=='0','AVD not offline')
  check(PKG not in cmd('shell','pm','list','packages',PKG),'Existing package refused')
  apk=pathlib.Path(a.apk)
  check(hashlib.sha256(apk.read_bytes()).hexdigest()==a.sha256,'APK digest mismatch')
  check(subprocess.check_output([a.aapt2,'dump','permissions',a.apk],text=True).strip()=='package: '+PKG,'APK permission/identity mismatch')
  with zipfile.ZipFile(apk) as z:
   names=z.namelist();check(len(names)==len(set(names)) and z.testzip() is None,'Invalid APK ZIP')
   check({n for n in names if n.startswith('assets/')}=={'assets/prototype/'+n for n in ['index.html','frame.html','frame.mjs','fixture.mjs','decor-runtime.mjs','decor-catalog.mjs','sound-mixer.mjs','speech-port.mjs']},'Unexpected bundled assets')
  check('Success' in cmd('install',a.apk,timeout=90),'Install failed')
  installed=cmd('shell','pm','path',PKG).strip().removeprefix('package:')
  check(installed.startswith('/data/app/') and '\n' not in installed,'Invalid package path')
  check(cmd('shell','sha256sum',installed).split()[0]==a.sha256,'Installed APK mismatch')
  run(False);run(True);r['result']='PASS'
 except Exception as err:r['failure']=str(err)[:250]
 finally:(dest/'report.json').write_text(json.dumps(r,indent=2)+'\n')
 print(json.dumps(r,indent=2));return 0 if r['result']=='PASS' else 1
if __name__=='__main__':raise SystemExit(main())
