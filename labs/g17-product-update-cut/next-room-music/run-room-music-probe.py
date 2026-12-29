#!/usr/bin/env python3
"""Actual caller-frame + product staged local speech DAST. Disposable API35 AVD only."""
import argparse,hashlib,json,pathlib,re,subprocess,time,zipfile
PKG='org.brick.bookhaven.g17musiccut'
ACT=PKG+'/org.brick.bookhaven.r13.MusicProbeActivity'
def check(v,msg):
 if not v:raise RuntimeError(msg)
def main():
 p=argparse.ArgumentParser()
 for n in ('adb','serial','avd-name','aapt2','apk','sha256','report-dir'):p.add_argument('--'+n,required=True)
 a=p.parse_args()
 base=[a.adb,'-s',a.serial];dest=pathlib.Path(a.report_dir);dest.mkdir(parents=True,exist_ok=False)
 r={'result':'FAIL','scope':'isolated AndroidX WebView actual sound settings and MediaPlayer synthetic tones, actual installed offline TTS if available','observations':[]}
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
  required='G17_MUSIC_UNSUPPORTED_PASS' if forced else 'G17_MUSIC_PROBE_PASS'
  lines=[]
  for _ in range(240):
   lines=cmd('logcat','--pid='+pid,'-d','-s','BH_G17_MUSIC:I','*:S').splitlines()
   if any(required in x or 'G17_MUSIC_PROBE_FAIL' in x for x in lines):break
   time.sleep(.5)
  # Retain only fixed synthetic codes, no raw system log.
  codes=[m.group(1) for line in lines if (m:=re.search(r'BH_G17_MUSIC: ([A-Za-z0-9_]+)$',line))]
  r['observations'].append({'forcedUnsupported':forced,'pid':pid,'codes':codes})
  snapshot('unsupported' if forced else 'positive')
  check(required in codes,'Missing exact UI terminal oracle')
  if forced:check(not any(x.startswith('ALLOW_') or x.startswith('GAIN_') for x in codes),'Unsupported native call')
  else:
   check('G17_MUSIC_FRAME_ATTEMPTED' in codes and 'DENY_FRAME' in codes,'Same-origin iframe denial missing')
   check(codes.count('DENY_PROTOCOL')>=3,'Generation/replay/duplicate denial missing')
   for tag in ('G17_MUSIC_AUTOSTART_PASS','G17_MUSIC_SWITCH_PASS','G17_MUSIC_MUTE_PASS','GAIN_2805','GAIN_0'):check(tag in codes,'Missing '+tag)
   check('GAIN_10000' not in codes,'Unauthorized maximum gain')
   if 'G17_MUSIC_TTS_NOT_RUN' in codes:r['limitations']='No installed offline English TTS; actual TTS duck/restore NOT_RUN'
   else:
    for tag in ('G17_MUSIC_TTS_DUCK_PASS','G17_MUSIC_TTS_RESTORE_PASS','GAIN_365'):check(tag in codes,'Missing '+tag)
   # Home/resume only in exact isolated emulator, same process and a new observed gain ramp.
   before=len(codes);cmd('shell','input','keyevent','KEYCODE_HOME');time.sleep(1)
   cmd('shell','am','start','-W','-n',ACT)
   check(cmd('shell','pidof',PKG).strip()==pid,'Process unexpectedly changed across home/resume')
   after=[]
   for _ in range(40):
    lines=cmd('logcat','--pid='+pid,'-d','-s','BH_G17_MUSIC:I','*:S').splitlines()
    after=[m.group(1) for line in lines if (m:=re.search(r'BH_G17_MUSIC: ([A-Za-z0-9_]+)$',line))][before:]
    if 'LIFECYCLE_PAUSE' in after and 'LIFECYCLE_RESUME' in after and 'GAIN_0' in after and 'GAIN_2805' in after:break
    time.sleep(.5)
   r['observations'][-1]['lifecycleCodes']=after;snapshot('resume')
   check('LIFECYCLE_PAUSE' in after and 'LIFECYCLE_RESUME' in after and 'GAIN_0' in after and 'GAIN_2805' in after,'Lifecycle observed gain missing')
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
   check({n for n in names if n.startswith('assets/')}=={'assets/prototype/'+n for n in ['index.html','frame.html','frame.mjs','fixture.mjs','sound-runtime.mjs','sound-mixer.mjs','room-music-port.mjs','speech-port.mjs']}|{'assets/assets/music/herbs.ogg','assets/assets/music/snow-queen.ogg'},'Unexpected bundled assets')
   for n,d in [('herbs.ogg','4269b7d1864efca20281250ea7955e262ddc685c9a7602887a14b0d4930a6867'),('snow-queen.ogg','32df0f83333ab8093c8c6f4e6f1d8cc675cdafb7639451f3232c88d920d14c58')]:check(hashlib.sha256(z.read('assets/assets/music/'+n)).hexdigest()==d and z.getinfo('assets/assets/music/'+n).compress_type==zipfile.ZIP_STORED,'Synthetic tone digest/storage')
  check('Success' in cmd('install',a.apk,timeout=90),'Install failed')
  installed=cmd('shell','pm','path',PKG).strip().removeprefix('package:')
  check(installed.startswith('/data/app/') and '\n' not in installed,'Invalid package path')
  check(cmd('shell','sha256sum',installed).split()[0]==a.sha256,'Installed APK mismatch')
  run(False);run(True);r['result']='PASS'
 except Exception as err:r['failure']=str(err)[:250]
 finally:(dest/'report.json').write_text(json.dumps(r,indent=2)+'\n')
 print(json.dumps(r,indent=2));return 0 if r['result']=='PASS' else 1
if __name__=='__main__':raise SystemExit(main())
