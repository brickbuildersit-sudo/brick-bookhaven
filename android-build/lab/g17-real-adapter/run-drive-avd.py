#!/usr/bin/env python3
"""Actual native fixture + real game UI in a separate no-permissions AVD lab."""
import argparse,hashlib,json,pathlib,re,subprocess,time,xml.etree.ElementTree as ET
p=argparse.ArgumentParser()
for name in ['adb','serial','avd-name','apk','report','aapt2','sha256']:p.add_argument('--'+name,required=True)
p.add_argument('--adb-port',required=True,type=int)
a=p.parse_args();pkg='org.brick.bookhaven.labsecure6';component=pkg+'/org.brick.bookhaven.r13.MainActivity'
def run(*args):return subprocess.check_output([a.adb,'-P',str(a.adb_port),'-s',a.serial,*args],text=True,stderr=subprocess.STDOUT,timeout=40).strip()
if hashlib.sha256(pathlib.Path(a.apk).read_bytes()).hexdigest()!=a.sha256.lower():raise SystemExit('APK digest mismatch')
if subprocess.check_output([a.aapt2,'dump','permissions',a.apk],text=True).strip()!='package: '+pkg:raise SystemExit('Unexpected package or permissions')
if not a.serial.startswith('emulator-') or run('shell','getprop','ro.kernel.qemu')!='1':raise SystemExit('Refusing non-emulator')
if run('emu','avd','name').splitlines()[0]!=a.avd_name:raise SystemExit('Wrong named AVD')
if 'package:'+pkg in run('shell','pm','list','packages',pkg):raise SystemExit('Refusing existing lab data')
report={'package':pkg,'avd':a.avd_name,'api':run('shell','getprop','ro.build.version.sdk'),'steps':{},'runtime':'NOT_RUN'}
dump='/sdcard/g12-labsecure6.xml'
def find(labels,seconds=35,exact=False,kind=None,optional=False):
 deadline=time.monotonic()+seconds
 while time.monotonic()<deadline:
  try:
   run('shell','uiautomator','dump',dump)
   for n in ET.fromstring(run('shell','cat',dump)).iter('node'):
    if kind and kind not in n.get('class',''):continue
    values=(n.get('text','').strip().lower(),n.get('content-desc','').strip().lower())
    if n.get('enabled','true')!='true':continue
    if labels and not any(any(x.lower()==v if exact else x.lower() in v for v in values) for x in labels):continue
    b=re.findall(r'\d+',n.get('bounds',''))
    if len(b)==4:
     x,y,z,w=map(int,b)
     if z>x and w>y:return n,(x,y,z,w)
  except (subprocess.CalledProcessError,subprocess.TimeoutExpired,ET.ParseError):pass
  time.sleep(.5)
 if optional:return None
 raise RuntimeError('Expected UI absent '+str(labels))
def tap(item):
 _,(x,y,z,w)=item;run('shell','input','tap',str((x+z)//2),str((y+w)//2))
def click(label):tap(find([label],exact=True))
def openDrive():
 click('Sala');click('Biblioteca');click('Luna del librero');click('Importar desde Drive')
def type_key(key):
 find(['Conectar biblioteca sintetica G12'])
 item=find([],kind='EditText')
 if item[0].get('package')!=pkg:raise RuntimeError('Not synthetic native prompt')
 tap(item);run('shell','input','text',key);click('Conectar')
def step(name,action):
 try:action();report['steps'][name]='PASS'
 except Exception as e:report['steps'][name]='FAIL: '+str(e);raise
installed=False
try:
 run('install',a.apk);installed=True;report['runtime']='RUN';run('shell','am','start','-n',component)
 step('game_secure_bootstrap',lambda:find(['SECURE_GAME_READY'],45,exact=True))
 step('open_actual_catalog',openDrive)
 def bad_login():
  type_key('wrong-synthetic-key');find(['clave no fue aceptada','No se pudo'])
 step('wrong_synthetic_auth',bad_login)
 def good_login():
  click('Actualizar catálogo Drive');type_key('G12-synthetic-only');find(['Abrir colección G12 Coleccion sintetica'])
 step('actual_synthetic_login_catalog',good_login)
 def download():
  click('Abrir colección G12 Coleccion sintetica');click('Seleccionar G12 Comic sintetico');click('Descargar seleccionados')
  find(['1 guardado(s) sin conexión'],60)
 step('selected_native_download_and_import',download)
 def read():
  book=find(['Abrir ficha de G12 Comic sintetico'],seconds=5,optional=True,exact=True)
  if not book:
   click('Buscar en la biblioteca');item=find([],kind='EditText');tap(item);run('shell','input','text','G12%sComic%ssintetico');run('shell','input','keyevent','BACK')
  handles=find(['Abrir librero por los tiradores'],seconds=4,optional=True,exact=True)
  if handles:tap(handles)
  click('Abrir ficha de G12 Comic sintetico');click('Leer');find(['Página 1 / 2']);click('Página siguiente');find(['Página 2 / 2'])
 step('actual_cbz_reader_two_pages',read)
 # Keep the evidence package installed. Further cancel/disconnect UI is described in README.
except Exception as e:report['failure']=str(e)
finally:
 if installed:
  try:run('shell','rm','-f',dump)
  except Exception:pass
 pathlib.Path(a.report).write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))
if 'failure' in report:raise SystemExit(1)
