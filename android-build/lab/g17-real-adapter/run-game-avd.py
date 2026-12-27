#!/usr/bin/env python3
"""Synthetic actual-game variant. Refuse physical devices or preexisting lab data."""
import argparse,hashlib,json,pathlib,re,subprocess,time,xml.etree.ElementTree as ET
p=argparse.ArgumentParser()
for name in ['adb','serial','apk','report','aapt2','sha256']:p.add_argument('--'+name,required=True)
p.add_argument('--adb-port',required=True,type=int);p.add_argument('--avd-name',required=True);p.add_argument('--package',choices=['org.brick.bookhaven.labsecure2','org.brick.bookhaven.labsecure5'],required=True)
a=p.parse_args();package=a.package;component=package+'/org.brick.bookhaven.r13.MainActivity'
def run(*args,check=True):
 return subprocess.run([a.adb,'-P',str(a.adb_port),'-s',a.serial,*args],check=check,capture_output=True,text=True,timeout=30).stdout.strip()
if hashlib.sha256(pathlib.Path(a.apk).read_bytes()).hexdigest()!=a.sha256.lower():raise SystemExit('APK digest mismatch')
permissions=subprocess.check_output([a.aapt2,'dump','permissions',a.apk],text=True).strip()
if permissions!='package: '+package:raise SystemExit('APK identity or permissions mismatch')
if not a.serial.startswith('emulator-') or run('shell','getprop','ro.kernel.qemu')!='1':raise SystemExit('Refusing non-emulator device')
if run('emu','avd','name').splitlines()[0].strip()!=a.avd_name:raise SystemExit('Refusing wrong AVD profile')
if run('shell','getprop','sys.boot_completed')!='1':raise SystemExit('AVD not booted')
if 'package:' in run('shell','pm','path',package,check=False):raise SystemExit('Refusing pre-existing lab data')
report={'package':package,'api':run('shell','getprop','ro.build.version.sdk'),'boot':'NOT_RUN','library':'NOT_RUN','reader':'NOT_RUN','unsupported':'NOT_RUN'}
dump_counter=0
def find(labels,seconds=45,exact=False):
 global dump_counter
 deadline=time.monotonic()+seconds
 while time.monotonic()<deadline:
  time.sleep(1)
  try:
   dump_counter+=1;dump='/sdcard/g17-game-'+package.split('.')[-1]+'-'+str(dump_counter)+'.xml'
   if 'dumped to' not in run('shell','uiautomator','dump',dump):continue
   raw=run('shell','cat',dump)
   for node in ET.fromstring(raw).iter('node'):
    if any((label.lower() in (node.get('text','').lower(),node.get('content-desc','').lower())) if exact else label.lower() in (node.get('text','')+' '+node.get('content-desc','')).lower() for label in labels):
     bounds=re.findall(r'\d+',node.get('bounds',''))
     if len(bounds)==4:
      box=tuple(map(int,bounds))
      if box[2]>box[0] and box[3]>box[1]:return box
  except (subprocess.CalledProcessError,subprocess.TimeoutExpired,ET.ParseError):pass
 return None
def tap(box):
 if not box:raise RuntimeError('Expected synthetic UI control absent')
 x,y,z,w=box;run('shell','input','tap',str((x+z)//2),str((y+w)//2))
installed=False
try:
 run('install',a.apk);installed=True
 run('shell','am','start','-n',component)
 boot=find(['SECURE_GAME_READY'],45,exact=True);report['boot']='PASS' if boot else 'FAIL'
 if not boot and find(['SECURE_GAME_BLOCKED'],seconds=3,exact=True):report['boot_reason']='SECURE_GAME_BLOCKED'
 if boot:
  tap(find(['Biblioteca'],exact=True))
  report['library']='PASS' if find(['Librero local','Seleccionar archivo de libro','Colecciones']) else 'FAIL'
  tap(find(['Sala'],exact=True))
  tap(find(['Abrir libro','Continúa tu lectura']))
  report['reader']='PASS' if find(['Lector de El búho de la luna','Cerrar libro']) else 'FAIL'
 run('shell','am','force-stop',package)
 run('shell','am','start','-n',component,'--ez','forceUnsupported','true')
 report['unsupported']='PASS' if find(['SECURE_FEATURE_UNAVAILABLE']) else 'FAIL'
except Exception as e:
 report['error']=type(e).__name__
finally:
 if installed:report['cleanup']='retained lab package and evidence; no uninstall'
 pathlib.Path(a.report).write_text(json.dumps(report,indent=2))
 print(json.dumps(report))
if any(report[k]!='PASS' for k in ['boot','library','reader','unsupported']):raise SystemExit(1)
