"""Only a pre-approved private AVD. No uninstall, clear, overwrite or product package."""
import argparse,hashlib,pathlib,subprocess,time,json
p=argparse.ArgumentParser()
for arg in ('serial','avd-name','apk','sha256','report'):p.add_argument('--'+arg,required=True)
p.add_argument('--adb',default='adb');p.add_argument('--adb-port',type=int,required=True);a=p.parse_args()
pkg='org.brick.bookhaven.verticalstoragelab';component=pkg+'/org.brick.bookhaven.r13.VerticalLabActivity'
apk=pathlib.Path(a.apk)
if not a.serial.startswith('emulator-') or hashlib.sha256(apk.read_bytes()).hexdigest()!=a.sha256:raise SystemExit('Unverified AVD/APK')
def adb(*args,check=True):
 r=subprocess.run([a.adb,'-P',str(a.adb_port),'-s',a.serial,*args],check=check,capture_output=True,text=True,timeout=120);return r.stdout.strip()+'\n'+r.stderr.strip()
def prop(k):return adb('shell','getprop',k).strip()
if prop('ro.kernel.qemu')!='1' and prop('ro.boot.qemu')!='1':raise SystemExit('Non-emulator')
if adb('emu','avd','name').splitlines()[0].strip()!=a.avd_name or prop('sys.boot_completed')!='1':raise SystemExit('Wrong or unavailable AVD')
if 'package:' in adb('shell','pm','path',pkg,check=False):raise SystemExit('Existing lab; STOP no overwrite')
report={'runtime':'NOT_RUN','apk_sha256':a.sha256,'package':pkg,'api':prop('ro.build.version.sdk'),'cases':[]}
def wait(phase):
 until=time.monotonic()+150
 while time.monotonic()<until:
  logs=adb('logcat','-d','-v','brief','-s','BH_VERTICAL:I','BH_G17_REAL:I','*:S',check=False)
  if 'FAIL vertical workflow' in logs or 'FAIL native setup' in logs:raise RuntimeError('Native/renderer failure; inspect device log')
  marker='PASS '+phase+' rows=4 pdf=2 txt=1 legacy=2'
  if marker in logs:return next(l for l in logs.splitlines() if marker in l)
  time.sleep(.5)
 raise RuntimeError('Missing phase '+phase)
try:
 if 'Success' not in adb('install',str(apk.resolve())):raise RuntimeError('Install failed')
 for phase in ('prepare','verify'):
  if phase=='verify':
   adb('shell','am','force-stop',pkg)
   for _ in range(20):
    if not adb('shell','pidof',pkg,check=False).strip():break
    time.sleep(.5)
   else:raise RuntimeError('Package did not stop')
   report['cases'].append({'force_stop_verified':True})
  adb('shell','am','start','-W','-n',component,'--es','command',phase)
  report['cases'].append({'phase':phase,'result':wait(phase)})
 report['runtime']='PASS'
except Exception as e:report['runtime']='FAIL';report['error']=str(e)
finally:
 report['cleanup']='Keep fresh synthetic lab and logs; no clear/uninstall'
 pathlib.Path(a.report).write_text(json.dumps(report,indent=2)+'\n')
print(report['runtime'])
if report['runtime']!='PASS':raise SystemExit(1)
