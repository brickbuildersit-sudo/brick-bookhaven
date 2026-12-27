"""Only verified private AVD; never uninstall, clear or overwrite a package."""
import argparse,hashlib,pathlib,secrets,subprocess,time,json
p=argparse.ArgumentParser()
p.add_argument('--adb',default='adb');p.add_argument('--adb-port',type=int,required=True);p.add_argument('--serial',required=True);p.add_argument('--avd-name',required=True);p.add_argument('--apk',required=True);p.add_argument('--sha256',required=True);p.add_argument('--report',required=True)
a=p.parse_args();pkg='org.brick.bookhaven.derivedlab';component=pkg+'/lab.bookhaven.logical.DerivedLabActivity'
apk=pathlib.Path(a.apk)
if not a.serial.startswith('emulator-') or hashlib.sha256(apk.read_bytes()).hexdigest()!=a.sha256:raise SystemExit('Refuse unverified serial/APK')
def adb(*args,check=True):
    r=subprocess.run([a.adb,'-P',str(a.adb_port),'-s',a.serial,*args],check=check,capture_output=True,text=True,timeout=120)
    return r.stdout.strip()+'\n'+r.stderr.strip()
def prop(name):return adb('shell','getprop',name).strip()
if prop('ro.kernel.qemu')!='1' and prop('ro.boot.qemu')!='1':raise SystemExit('Refuse non-emulator')
if adb('emu','avd','name').splitlines()[0].strip()!=a.avd_name or prop('sys.boot_completed')!='1':raise SystemExit('Wrong/inactive AVD')
if 'package:' in adb('shell','pm','path',pkg,check=False):raise SystemExit('Existing lab package; STOP, no overwrite/clear')
run='norm'+secrets.token_hex(7);report={'runtime':'NOT_RUN','package':pkg,'apk_sha256':a.sha256,'run':run,'api':prop('ro.build.version.sdk'),'cases':[]}
def launch(command,phase=None):
    adb('shell','am','force-stop',pkg)
    args=['shell','am','start','-W','-n',component,'--es','command',command,'--es','run',run]
    if phase:args+=['--es','phase',phase]
    adb(*args,check=command!='kill')
def wait(marker,denied):
    deadline=time.monotonic()+120
    while time.monotonic()<deadline:
        logs=adb('logcat','-d','-v','brief','-s','BH_DERIVEDLAB:I','*:S',check=False)
        if denied in logs:raise RuntimeError(denied)
        if marker in logs:return next(line for line in logs.splitlines() if marker in line)
        time.sleep(.5)
    raise RuntimeError('Missing marker: '+marker)
try:
    if 'Success' not in adb('install',str(apk.resolve())):raise RuntimeError('Install failed')
    for phase in ('reserved','staged','renamed','committed'):
        launch('kill',phase);k=wait(f'KILL {run} {phase} pid=',f'FAIL kill {run} {phase}')
        deadline=time.monotonic()+10
        while adb('shell','pidof',pkg,check=False).strip() and time.monotonic()<deadline:time.sleep(.5)
        if adb('shell','pidof',pkg,check=False).strip():raise RuntimeError('Process did not terminate')
        launch('recover',phase);r=wait(f'PASS recover {run} {phase} ',f'FAIL recover {run} {phase}')
        report['cases'].append({'phase':phase,'kill':k,'recovery':r})
    for command in ('profiles',):
        launch(command);r=wait(f'PASS {command} {run} - ',f'FAIL {command} {run}')
        report['cases'].append({'command':command,'result':r})
    report['runtime']='PASS'
except Exception as e:
    report['runtime']='FAIL';report['error']=str(e)
finally:
    report['cleanup']='Lab package and synthetic evidence retained. No uninstall/clear.'
    pathlib.Path(a.report).write_text(json.dumps(report,indent=2)+'\n')
print(report['runtime'])
if report['runtime']!='PASS':raise SystemExit(1)
