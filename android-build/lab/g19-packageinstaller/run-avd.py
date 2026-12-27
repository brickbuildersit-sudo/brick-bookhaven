#!/usr/bin/env python3
"""Actual self-update via pinned PackageInstaller. Emulator-only, own isolated app; never uninstall."""
import argparse,hashlib,json,pathlib,re,subprocess,time,xml.etree.ElementTree as ET
p=argparse.ArgumentParser()
for arg in ['adb','serial','avd-name','apk','aapt2','sha256','report']:p.add_argument('--'+arg,required=True)
p.add_argument('--adb-port',required=True,type=int)
p.add_argument('--manual-system',action='store_true',help='Pause for reviewer to click actual system permission/installer UI.')
a=p.parse_args()
pkg='org.brick.bookhaven.updatelab';component=pkg+'/org.brick.bookhaven.r13.MainActivity'
report={'package':pkg,'serial':a.serial,'avd':a.avd_name,'steps':{},'androidRuntime':'NOT_RUN'}
def run(*args):
 return subprocess.check_output([a.adb,'-P',str(a.adb_port),'-s',a.serial,*args],text=True,stderr=subprocess.STDOUT,timeout=45).strip()
def preflight():
 if hashlib.sha256(pathlib.Path(a.apk).read_bytes()).hexdigest()!=a.sha256.lower():raise RuntimeError('APK_SHA')
 info=subprocess.check_output([a.aapt2,'dump','badging',a.apk],text=True)
 if "package: name='"+pkg+"' versionCode='4961'" not in info:raise RuntimeError('APK_IDENTITY')
 permissions=subprocess.check_output([a.aapt2,'dump','permissions',a.apk],text=True)
 if set(re.findall(r"uses-permission: name='([^']+)'",permissions))!={'android.permission.REQUEST_INSTALL_PACKAGES','android.permission.POST_NOTIFICATIONS'}:raise RuntimeError('APK_PERMISSIONS')
 if not a.serial.startswith('emulator-') or run('shell','getprop','ro.kernel.qemu')!='1':raise RuntimeError('NOT_EMULATOR')
 actual=run('emu','avd','name').splitlines()[0]
 if actual!=a.avd_name:raise RuntimeError('AVD_MISMATCH')
 if 'package:'+pkg in run('shell','pm','list','packages',pkg):raise RuntimeError('PREEXISTING_LAB_NO_MUTATION')
 report['api']=run('shell','getprop','ro.build.version.sdk')
 if report['api']!='35':raise RuntimeError('EXPECTED_API35')
def version():
 d=run('shell','dumpsys','package',pkg);m=re.search(r'\bversionCode=(\d+)',d);return int(m.group(1)) if m else -1
dump='/sdcard/g19-update-lab-ui.xml'
def tree():
 run('shell','uiautomator','dump',dump)
 return ET.fromstring(run('shell','cat',dump))
def label(n):return (n.get('text','')+' '+n.get('content-desc','')).strip()
def find(root,labels,exact=False):
 wanted=[x.lower() for x in labels]
 for node in root.iter('node'):
  value=label(node).lower()
  if any(value==x if exact else x in value for x in wanted) and node.get('enabled','true')=='true':
   return node
 return None
def wait(labels,seconds=35,exact=False):
 deadline=time.monotonic()+seconds
 while time.monotonic()<deadline:
  try:
   root=tree();node=find(root,labels,exact)
   if node is not None:return root,node
  except (subprocess.CalledProcessError,subprocess.TimeoutExpired,ET.ParseError):pass
  time.sleep(.4)
 raise RuntimeError('UI_EXPECTED_'+str(labels))
def tap(node):
 b=re.findall(r'\d+',node.get('bounds',''))
 if len(b)!=4:raise RuntimeError('NO_TAP_BOUNDS')
 x,y,z,w=map(int,b);run('shell','input','tap',str((x+z)//2),str((y+w)//2))
def click(name):tap(wait([name],exact=True)[1])
def state(text):return wait([text])[1]
def exact_marker():
 return label(wait(['G19_MARKER_'])[1])
def still_old():assert version()==4961 and exact_marker()==report['marker']
def stage(name,expected):
 click(name);state(expected);still_old()
def system_permission():
 click('Install verified update')
 # First explicit permission is shown by real production controller.
 click('Abrir ajustes')
 if a.manual_system:
  input('On isolated AVD allow only BookHaven Update Lab from this source, then Back; Enter afterwards: ')
 else:
  root,n=wait(['Allow from this source','Permitir desde esta fuente'])
  if find(root,['BookHaven Update Lab']) is None:raise RuntimeError('UNKNOWN_INSTALL_PERMISSION_APP')
  switches=[x for x in root.iter('node') if x.get('checkable')=='true' and x.get('enabled')=='true' and x.get('package')=='com.android.settings']
  if len(switches)==1 and switches[0].get('checked')=='false':tap(switches[0])
  elif len(switches)!=1:tap(n) # matching exact system-labelled row and exact lab app, not unrelated settings
  root,_=wait(['Allow from this source','Permitir desde esta fuente'])
  if not any(x.get('checked')=='true' and x.get('checkable')=='true' and x.get('package')=='com.android.settings' for x in root.iter('node')):raise RuntimeError('INSTALL_PERMISSION_NOT_CONFIRMED')
  run('shell','input','keyevent','BACK')
 state('STATE:ready')
 click('Install verified update')
 # Optional post-install notification permission explicitly declined, not required.
 click('Ahora no')
def confirm_installer(accept):
 if a.manual_system:
  input(('Accept' if accept else 'Cancel')+' the actual installer for BookHaven Update Lab on this AVD, then Enter: ')
  return
 root,_=wait(['BookHaven Update Lab'])
 candidates=['Update','Install','Actualizar','Instalar'] if accept else ['Cancel','Cancelar']
 n=find(root,candidates,True)
 if n is None:raise RuntimeError('UNKNOWN_INSTALLER_CONFIRMATION')
 # Require Android-owned package and the exact lab label before clicking.
 owner=n.get('package','')
 if owner==pkg or not ('packageinstaller' in owner or 'permissioncontroller' in owner):raise RuntimeError('UNVERIFIED_INSTALLER_UI')
 tap(n)
def step(name,fn):
 try:fn();report['steps'][name]='PASS'
 except Exception as e:report['steps'][name]='FAIL: '+str(e);raise
validated=False
try:
 preflight();validated=True;run('install',a.apk);run('shell','am','start','-n',component)
 state('VERSION_CODE=4961');report['marker']=exact_marker()
 report['androidRuntime']='RUN'
 step('wrong_hash',lambda:stage('Stage wrong hash','LAB_REJECT_UPDATE_INTEGRITY'))
 step('truncated',lambda:stage('Stage truncated','LAB_REJECT_UPDATE_LENGTH'))
 step('foreign_signer',lambda:stage('Stage foreign signer','LAB_REJECT_UPDATE_SIGNATURE'))
 step('downgrade',lambda:stage('Stage downgrade','LAB_REJECT_UPDATE_INCOMPATIBLE'))
 def cancel_stage():
  root,slow=wait(['Stage slow'],exact=True);cancel=find(root,['Cancel staging'],True)
  if cancel is None:raise RuntimeError('CANCEL_CONTROL_ABSENT')
  tap(slow);time.sleep(.15);tap(cancel);state('LAB_CANCELLED');still_old()
 step('cancel_local_stage',cancel_stage)
 step('retry_stage',lambda:stage('Stage correct','LAB_VERIFIED'))
 def restart():
  run('shell','am','force-stop',pkg);run('shell','am','start','-n',component)
  state('STATE:unlinked');still_old()
 step('restart_keeps_marker',restart)
 step('restage',lambda:stage('Stage correct','LAB_VERIFIED'))
 def tamper():
  click('Tamper verified fixture');state('LAB_TAMPERED_BEFORE_INSTALL')
  system_permission();state('No se pudo instalar. Puedes reintentar.');still_old()
 step('permission_and_final_hash_recheck',tamper)
 step('retry_after_tamper',lambda:stage('Stage correct','LAB_VERIFIED'))
 def cancel_install():
  click('Install twice verified');confirm_installer(False)
  state('Instalación no completada. Puedes reintentar.');still_old()
 step('actual_system_cancel_and_duplicate_submission',cancel_install)
 def update():
  click('Install twice verified');confirm_installer(True)
  deadline=time.monotonic()+60
  while time.monotonic()<deadline and version()!=4962:time.sleep(1)
  if version()!=4962:raise RuntimeError('UPDATE_NOT_INSTALLED')
 step('actual_v1_to_v2_install',update)
 try:
  state('UPDATED_UI_READY');report['steps']['auto_return']='PASS'
 except Exception:
  report['steps']['auto_return']='NOT_OBSERVED'
  run('shell','am','start','-n',component);state('UPDATED_UI_READY')
 step('post_update_marker_preserved',lambda: (version()==4962 and exact_marker()==report['marker']) or (_ for _ in ()).throw(RuntimeError('MARKER_NOT_PRESERVED')))
except Exception as e:report['failure']=str(e)
finally:
 # Only our synthetic dump, never uninstall or alter any other package. Leave lab installed for evidence.
 if validated:
  try:run('shell','rm','-f',dump)
  except Exception:pass
 pathlib.Path(a.report).write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))
if 'failure' in report:raise SystemExit(1)
