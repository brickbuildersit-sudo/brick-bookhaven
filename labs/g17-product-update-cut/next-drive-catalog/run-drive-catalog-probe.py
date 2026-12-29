#!/usr/bin/env python3
"""Disposable API35 user AVD only. Real native dialog uses known synthetic fixture key, not a real credential."""
import argparse,hashlib,json,pathlib,re,subprocess,time,zipfile,xml.etree.ElementTree as ET
PKG='org.brick.bookhaven.g17drivecatalog';ACT=PKG+'/org.brick.bookhaven.r13.DriveCatalogProbeActivity'
def check(v,msg):
 if not v:raise RuntimeError(msg)
def dialog_targets(xml,screen,require_focus=False):
 """Return only exact fixture-owned password + positive controls; no input content inspection."""
 width,height=screen;nodes=list(ET.fromstring(xml).iter('node'));owned=[n for n in nodes if n.attrib.get('package')==PKG]
 check(any(n.attrib.get('text')=='Conectar biblioteca original' for n in owned),'Exact fixture dialog title absent')
 fields=[n for n in owned if n.attrib.get('class')=='android.widget.EditText' and n.attrib.get('password')=='true' and n.attrib.get('enabled')=='true'];buttons=[n for n in owned if n.attrib.get('text','').strip().lower()=='conectar' and n.attrib.get('class')=='android.widget.Button' and n.attrib.get('enabled')=='true' and n.attrib.get('clickable')=='true']
 check(len(fields)==1 and len(buttons)==1,'Exact synthetic dialog controls unavailable')
 if require_focus:check(fields[0].attrib.get('focused')=='true','Password control no longer focused after keyboard input')
 def bounds(n):
  m=re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]',n.attrib.get('bounds',''));check(m is not None,'Synthetic dialog bounds unavailable');x1,y1,x2,y2=map(int,m.groups());check(0<=x1<x2<=width and 0<=y1<y2<=height,'Synthetic dialog control off-screen');return (x1,y1,x2,y2)
 return bounds(fields[0]),bounds(buttons[0])
def center(rect):x1,y1,x2,y2=rect;return str((x1+x2)//2),str((y1+y2)//2)
def main():
 p=argparse.ArgumentParser()
 for n in ('adb','serial','avd-name','aapt2','apk','sha256','report-dir'):p.add_argument('--'+n,required=True)
 a=p.parse_args();base=[a.adb,'-s',a.serial];dest=pathlib.Path(a.report_dir);dest.mkdir(parents=True,exist_ok=False)
 dialogDumpCreated=False
 r={'result':'FAIL','scope':'isolated native auth/catalog UI, actual native dialog and offline fixture transport + revocable read, not real provider','apkSha256':a.sha256,'package':PKG,'observations':[]}
 def cmd(*args,binary=False,timeout=30):return subprocess.check_output([*base,*args],timeout=timeout,text=not binary,stderr=subprocess.STDOUT)
 def prop(k):return cmd('shell','getprop',k).strip()
 def codes(pid):return [m.group(1) for line in cmd('logcat','--pid='+pid,'-d','-s','BH_G17_DRIVE:I','*:S').splitlines() if (m:=re.search(r'BH_G17_DRIVE: ([A-Za-z0-9_]+)$',line))]
 def until(pid,tag,timeout=60):
  for _ in range(timeout*2):
   c=codes(pid)
   if tag in c or 'G17_DRIVE_PROBE_FAIL' in c:return c
   time.sleep(.5)
  return codes(pid)
 def foreground():
  focus=cmd('shell','dumpsys','activity','activities');top=[x for x in focus.splitlines() if 'topResumedActivity' in x or 'mResumedActivity' in x];return any(PKG in x for x in top)
 def snapshot(name):
  if foreground():(dest/(name+'.png')).write_bytes(cmd('exec-out','screencap','-p',binary=True))
 def login_fixture():
  nonlocal dialogDumpCreated
  dims=re.findall(r'(?:Physical|Override) size: (\d+)x(\d+)',cmd('shell','wm','size'));check(dims,'Screen size unknown');screen=tuple(map(int,dims[-1]))
  def read_targets(focused=False):
   nonlocal dialogDumpCreated
   check(foreground(),'Fixture not foreground for dialog input');cmd('shell','uiautomator','dump','/sdcard/g17-drive-dialog.xml');dialogDumpCreated=True
   return dialog_targets(cmd('shell','cat','/sdcard/g17-drive-dialog.xml'),screen,focused)
  for _ in range(18):
   try:field,initial_positive=read_targets();break
   except (subprocess.CalledProcessError,ET.ParseError,RuntimeError):time.sleep(.5)
  else:raise RuntimeError('Exact synthetic native password dialog not found; no input sent')
  # Re-check foreground before input. Read CURRENT hierarchy after IME reposition; do not reuse pre-input positive bounds.
  check(foreground(),'Fixture no longer foreground before input');cmd('shell','input','tap',*center(field));cmd('shell','input','text','G12-synthetic-only')
  current=None
  for _ in range(12):
   try:_,positive=read_targets(True);current=positive;break
   except (subprocess.CalledProcessError,ET.ParseError,RuntimeError):time.sleep(.5)
  check(current is not None,'Synthetic positive control unavailable after keyboard input; no submit attempted')
  check(foreground(),'Fixture no longer foreground before submit');cmd('shell','input','tap',*center(current));cmd('shell','rm','-f','/sdcard/g17-drive-dialog.xml');dialogDumpCreated=False
  return initial_positive!=current
 def run(forced):
  cmd('shell','am','force-stop',PKG);start=cmd('shell','am','start','-W','-n',ACT,'--ez','forceUnsupported',str(forced).lower());check('Status: ok' in start,'Activity not launched');pid=cmd('shell','pidof',PKG).strip();check(re.fullmatch('[0-9]+',pid),'Exact package PID missing')
  if not forced:
   c=until(pid,'G17_DRIVE_WAIT_SYNTHETIC_DIALOG',30);r['observations'].append({'pid':pid,'forcedUnsupported':forced,'preAuthCodes':c});check('G17_DRIVE_WAIT_SYNTHETIC_DIALOG' in c and 'PROMPT_SHOWN' in c,'Typed native dialog request not reached');r['observations'][-1]['positiveBoundsChangedAfterInput']=login_fixture();positive=until(pid,'PROMPT_POSITIVE',10);r['observations'][-1]['afterSubmitCodes']=positive;check('PROMPT_POSITIVE' in positive,'Actual native positive handler not reached');auth=until(pid,'PROMPT_LOGIN_OK',30);r['observations'][-1]['afterLoginCodes']=auth;check('PROMPT_LOGIN_OK' in auth,'Synthetic native login did not succeed')
  required='G17_DRIVE_UNSUPPORTED_PASS' if forced else 'G17_DRIVE_PROBE_PASS';c=until(pid,required,90)
  if forced:r['observations'].append({'pid':pid,'forcedUnsupported':forced,'codes':c})
  else:r['observations'][-1]['codes']=c
  snapshot('unsupported' if forced else 'positive');check(required in c,'Exact terminal oracle missing')
  if forced:check(not any(s.startswith('ALLOW_') for s in c),'Unsupported native command')
  else:
   for tag in ('G17_DRIVE_FRAME_ATTEMPTED','DENY_FRAME','G17_DRIVE_NESTED_PASS','G17_DRIVE_UNTYPED_EVENT_DENIED','G17_DRIVE_CONSTRAINTS_WIFI','G17_DRIVE_CONSTRAINTS_BYTES_AVAILABLE','G17_DRIVE_DOWNLOAD_ADMITTED','G17_DRIVE_IMPORT_PASS','G17_DRIVE_LEGACY_CANCEL_IGNORED_PASS','G17_DRIVE_TYPED_CANCEL_PASS','G17_DRIVE_DISCONNECT_PASS','G17_DRIVE_MEMBERSHIP_DENY_PASS'):check(tag in c,'Missing '+tag)
   check(c.count('DENY_PROTOCOL')>=3,'Stale/replay/duplicate denial missing');check(c.count('ALLOW_connect')==1,'Unauthorized duplicate connection')
 try:
  check(re.fullmatch('emulator-[0-9]+',a.serial),'Physical device refused');check(cmd('emu','avd','name').splitlines()[0].strip()==a.avd_name,'AVD mismatch');check(prop('ro.kernel.qemu')=='1' and prop('ro.debuggable')=='0' and prop('ro.build.type')=='user' and prop('ro.build.version.sdk')=='35','Not API35 user AVD');check(cmd('shell','settings','get','global','airplane_mode_on').strip()=='1' and cmd('shell','settings','get','global','wifi_on').strip()=='0','AVD not offline');check(PKG not in cmd('shell','pm','list','packages',PKG),'Existing package refused')
  apk=pathlib.Path(a.apk);check(hashlib.sha256(apk.read_bytes()).hexdigest()==a.sha256,'APK digest mismatch');check(subprocess.check_output([a.aapt2,'dump','permissions',a.apk],text=True).strip()=='package: '+PKG,'Unexpected package permission')
  with zipfile.ZipFile(apk) as z:
   names=z.namelist();check(len(names)==len(set(names)) and z.testzip() is None,'Bad ZIP');check({n for n in names if n.startswith('assets/')}=={'assets/fixtures/g17.cbz'}|{'assets/prototype/'+n for n in ['index.html','frame.html','frame.mjs','fixture.mjs','book-formats.mjs','drive-catalog-event-schema.mjs','drive-catalog-port.mjs','library-catalog-r49.mjs','original-catalog-r49.mjs','rar-signature.mjs']},'Unexpected bundle assets');r['syntheticComicSha256']=hashlib.sha256(z.read('assets/fixtures/g17.cbz')).hexdigest()
  check('Success' in cmd('install',a.apk,timeout=90),'Install failed');installed=cmd('shell','pm','path',PKG).strip().removeprefix('package:');check(installed.startswith('/data/app/') and '\n' not in installed,'Package path mismatch');check(cmd('shell','sha256sum',installed).split()[0]==a.sha256,'Installed APK mismatch');run(False);run(True);r['result']='PASS'
 except Exception as e:r['failure']=str(e)[:250]
 finally:
  # Only fixture dialog XML path, ephemeral AVD; do not collect or publish raw UI XML.
  try:
   if dialogDumpCreated and re.fullmatch('emulator-[0-9]+',a.serial) and prop('ro.kernel.qemu')=='1' and cmd('emu','avd','name').splitlines()[0].strip()==a.avd_name:cmd('shell','rm','-f','/sdcard/g17-drive-dialog.xml')
  except Exception:pass
  (dest/'report.json').write_text(json.dumps(r,indent=2)+'\n')
 print(json.dumps(r,indent=2));return 0 if r['result']=='PASS' else 1
if __name__=='__main__':raise SystemExit(main())
