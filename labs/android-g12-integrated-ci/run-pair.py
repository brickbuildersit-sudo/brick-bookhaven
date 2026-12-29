#!/usr/bin/env python3
"""Strict actual UI runner for one isolated synthetic product-shell arm. No private data,
no CDP, no JS writes, no account, no installer or external network. Known labels only."""
import argparse,hashlib,json,pathlib,re,subprocess,time,xml.etree.ElementTree as ET
from flow_evidence import parse_marker,safe_label,snapshot_markers,valid_bounds,hit_intersection,foreground_allowed,select_unique
p=argparse.ArgumentParser()
for x in ('adb','serial','avd-name','aapt2','apksigner','apk','fixture','report'):p.add_argument('--'+x,required=True)
p.add_argument('--adb-port',required=True,type=int);p.add_argument('--ci-attestation');p.add_argument('--arm',choices=['base','cand'],required=True)
a=p.parse_args();pkg='org.brick.bookhaven.g12flow'+a.arm;component=pkg+'/org.brick.bookhaven.r13.MainActivity'
HASHES={'base':('539cace63f2139f549b9518e097b534aaa438078c5cda21ca62b616095b307dc','7e0b144487e1826e7e55cdaa84ed40b09d8cfebfd4ea5b37d840307cf5c6eb7e'),'cand':('f2896b87ff81e4ee92139a57007ca57502eec3d20e5ef83a5700f34c557a8b40','c55b142ece383c112fddab5fa920af9d2e6b307a0a56edd5ca1e264ef54a71f9')}
sha,signer=HASHES[a.arm]
if a.ci_attestation:
 require_ci=__import__('os').environ.get('GITHUB_ACTIONS')=='true'
 if not require_ci:raise SystemExit('CI generated digest attestation only in isolated runner')
 att=json.load(open(a.ci_attestation));assert att['arm']==a.arm and att['package']==pkg
 sha,signer=att['apk_sha256'],att['signer']
 assert re.fullmatch(r'[a-f0-9]{64}',sha) and re.fullmatch(r'[a-f0-9]{64}',signer)
fixture_sha='b5eafbf384a909de82451b5976e0bf942e9b9d2de2cb5f1c0a67fa172089f841'
docui={'com.google.android.documentsui','com.android.documentsui'}
fixture_name='g12-integrated-synthetic.txt';remote='/sdcard/Download/'+fixture_name;dump='/sdcard/g12flow-'+a.arm+'-isolated.xml'
report={'arm':a.arm,'scope':'actual synthetic product shell; candidate update overlay only; no physical/production/private/authenticated network/full native storage/acoustic/installer','apk_sha256':sha,'signer':signer,'fixture_sha256':fixture_sha,'steps':{},'runtime':'NOT_RUN'}
def require(x,msg):
 if not x:raise RuntimeError(msg)
def adb(*args,timeout=40):return subprocess.check_output([a.adb,'-P',str(a.adb_port),'-s',a.serial,*args],text=True,stderr=subprocess.STDOUT,timeout=timeout).strip()
def sha256(p):return hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
def marker():
 pid=adb('shell','pidof',pkg);require(re.fullmatch(r'\d+',pid),'Own PID missing')
 lines=adb('logcat','-d','-v','brief','--pid='+pid,'-s','BH_G12_FLOW:I','BH_G17_UPD:I','*:S').splitlines()
 return [m for l in lines if (m:=parse_marker(l)) is not None]
def foreground(packages):
 # Read only exact resumed activity line; never publish other app identities.
 try:raw=adb('shell',"dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity'")
 except subprocess.CalledProcessError:return False
 return foreground_allowed(raw,packages)
def viewport():
 size=adb('shell','wm','size');dims=re.findall(r'(\d+)x(\d+)',size)
 require(bool(dims),'Viewport missing');return tuple(map(int,dims[-1]))
def accounts_empty():
 try:raw=adb('shell',"dumpsys account | grep -E '^ *Accounts: [0-9]+$'")
 except subprocess.CalledProcessError:return False
 counts=re.findall(r'^ *Accounts: ([0-9]+)$',raw,re.M)
 return bool(counts) and all(x=='0' for x in counts)
def bounds(node,view):return valid_bounds(node.get('bounds',''),view)
def find(labels,seconds=25,kind=None,packages=None,substring=False,scroll=False,action=False):
 if isinstance(labels,str):labels=[labels]
 labels=[x.casefold() for x in labels];packages=packages or {pkg}
 stop=time.monotonic()+seconds
 while time.monotonic()<stop:
  nodes=[]
  try:
   if not foreground(packages):time.sleep(.3);continue
   adb('shell','uiautomator','dump',dump);xml=adb('shell','cat',dump)
   tree=ET.fromstring(xml);nodes=list(tree.iter('node'));parents={child:parent for parent in tree.iter() for child in parent}
   view=viewport();matches={}
   for n in nodes:
    if n.get('package') not in packages or n.get('enabled','true')!='true':continue
    if kind and not n.get('class','').endswith(kind):continue
    values=[n.get('text','').strip().casefold(),n.get('content-desc','').strip().casefold()]
    if labels and not any((q in v if substring else q==v) for q in labels for v in values):continue
    label_bounds=bounds(n,view)
    if not label_bounds:continue
    target=n
    if action:
     while target is not None and target.get('clickable')!='true':
      target=parents.get(target)
     if target is None or target.get('package')!=n.get('package') or target.get('enabled','true')!='true':continue
    b=bounds(target,view)
    if not b:continue
    hit=hit_intersection(b,label_bounds)
    if hit:matches[id(target)]=(target,b,hit)
   if action:
    unique=select_unique(matches)
    if unique:return unique
   elif matches:return next(iter(matches.values()))
  except (ET.ParseError,subprocess.SubprocessError):pass
  if scroll and foreground({pkg}) and any(n.get('package')==pkg for n in nodes):
   w,h=viewport();adb('shell','input','swipe',str(w//2),str(int(h*.78)),str(w//2),str(int(h*.35)),'480')
  time.sleep(.3)
 raise RuntimeError('Visible target absent: '+str(labels or kind))
def tap(item):
 n,b,hit=item;p=n.get('package')
 require(p in {pkg}|docui and foreground({p}),'Action foreground changed')
 require(n.get('clickable')=='true' and n.get('enabled','true')=='true' and bounds(n,viewport())==b,'Action target not wholly visible/enabled/clickable')
 x,y,z,w=hit;adb('shell','input','tap',str((x+z)//2),str((y+w)//2))
def click(label,**kw):tap(find(label,action=True,**kw))
def wait_mark(test,after=0,seconds=30):
 end=time.monotonic()+seconds
 while time.monotonic()<end:
  values=marker()[after:]
  if test(values):return values
  time.sleep(.25)
 raise RuntimeError('Expected scoped native marker absent')
def failure_evidence(key):
 # Never capture if no-account preflight or app/known SAF foreground is not confirmed.
 allowed={pkg}|docui
 if report.get('accounts')!='zero verified (sanitized count only)' or not foreground(allowed):return {'foreground':'unconfirmed; no capture'}
 evidence={}
 try:
  adb('shell','uiautomator','dump',dump);tree=ET.fromstring(adb('shell','cat',dump));view=viewport();labels=[]
  for n in tree.iter('node'):
   if n.get('package') not in allowed:continue
   lab=safe_label(n.get('text')) or safe_label(n.get('content-desc'))
   b=bounds(n,view)
   if lab and b:labels.append({'label':lab,'bounds':b,'clickable':n.get('clickable')=='true','enabled':n.get('enabled')=='true','selected':n.get('selected')=='true','checked':n.get('checked')=='true'})
  evidence['allowed_visible_labels']=labels[:100]
 except Exception:evidence['ui']='unavailable'
 if not a.ci_attestation or __import__('os').environ.get('GITHUB_ACTIONS')!='true':return evidence
 if not foreground(allowed):return evidence
 try:
  png=subprocess.check_output([a.adb,'-P',str(a.adb_port),'-s',a.serial,'exec-out','screencap','-p'],timeout=15)
  require(png[:8]==b'\x89PNG\r\n\x1a\n' and len(png)<=8*1024*1024,'Screenshot invalid')
  require(re.fullmatch(r'[a-z_]+',key),'Evidence key')
  file=pathlib.Path(a.report).parent/('failure-'+a.arm+'-'+key+'.png')
  require(not file.exists(),'Evidence would overwrite')
  file.write_bytes(png);evidence['screenshot']={'name':file.name,'sha256':hashlib.sha256(png).hexdigest()}
 except Exception:evidence['screenshot']='unavailable'
 return evidence
def step(key,fn,critical=False):
 try:before=len(marker())
 except Exception:before=0
 try:
  result=fn()
  report['steps'][key]=result if isinstance(result,str) else 'PASS';passed=not str(result).startswith('NOT_RUN')
 except Exception as e:
  report['steps'][key]='FAIL: '+str(e)[:180];passed=False
  report.setdefault('failure_evidence',{})[key]=failure_evidence(key)
  if critical:raise
 finally:
  try:report.setdefault('step_events',{})[key]=snapshot_markers(marker()[before:])
  except Exception:report.setdefault('step_events',{})[key]='unavailable'
 return passed
def room():
 # Close only known app-local panels if present. Never blindly back from another app.
 try:click(['Cerrar libro','Cerrar catálogo Drive','Cerrar'],seconds=3)
 except RuntimeError:pass
 click('Sala',seconds=10)
def open_library():
 room();click('Biblioteca');click('Luna del librero')
def settings():
 room();click('Ajustes')
 before=len(marker());click('Música de fondo',scroll=True)
 wait_mark(lambda v:'music_toggle=false'in v and 'gain=0.0'in v[v.index('music_toggle=false')+1:],before,12)
 before=len(marker());click('Música de fondo',scroll=True)
 wait_mark(lambda v:'music_toggle=true'in v and any(x.startswith('gain=') and float(x[5:])>.05 for x in v[v.index('music_toggle=true')+1:]),before,12)
 # Native gain confirms on/off, not track identity; selected visible theme is separate.
 before=len(marker());click('Tema musical',scroll=True);click('The Snow Queen')
 wait_mark(lambda v:'music_track=snow'in v,before,10)
 return 'PASS: mute/unmute applied gain; visible theme selection only, no native track identity or acoustic assertion'
def local_import():
 click('Importar desde dispositivo')
 # Real SAF, exact resumed DocumentsUI only; single click exact fixture name
 # (no generic confirm/alternate-file tap if this does not return to app).
 try:target=find(fixture_name,packages=docui,seconds=5,action=True)
 except RuntimeError as ex:
  if 'Ambiguous' in str(ex):raise
  require(foreground(docui),'Actual SAF chooser not resumed')
  click(['Mostrar raíces','Show roots'],packages=docui,seconds=5)
  click(['Descargas','Downloads'],packages=docui,seconds=10)
  target=find(fixture_name,packages=docui,seconds=10,action=True)
 before=len(marker());tap(target)
 # Both actual authorized callback and actual JS status completion required. No generic confirmation.
 wait_mark(lambda v:'saf_result=exact_fixture' in v,before,15)
 wait_mark(lambda v:'local_files=1' in v and 'local_receipt imported=1 failed=0 duplicate=0 cancelled=0' in v,before,30)
 try:find('1 nuevo(s)',seconds=3);receipt='visible and app status marker'
 except RuntimeError:receipt='actual app status marker; transient visible receipt not captured'
 find(['g12-integrated-synthetic','g12 integrated synthetic'],substring=True,seconds=45)
 return 'PASS: exact single SAF fixture, actual app receipt ('+receipt+'), shelf title witnessed'
def open_ficha(labels,query):
 try:click(labels,seconds=5)
 except RuntimeError as ex:
  if 'Ambiguous' in str(ex):raise
  click('Buscar en la biblioteca')
  tap(find([],kind='EditText',action=True));adb('shell','input','text',query)
  require(foreground({pkg}),'Search foreground changed')
  try:keyboard=adb('shell',"dumpsys input_method | grep -E 'mInputShown=true'")
  except subprocess.CalledProcessError:keyboard=''
  if keyboard and foreground({pkg}):adb('shell','input','keyevent','BACK')
  click(labels,seconds=15)
def open_local():
 # Title inferred only from actual file name; accept exact visible generated title variations.
 open_ficha(['Abrir ficha de g12-integrated-synthetic','Abrir ficha de g12 integrated synthetic'],'g12-integrated-synthetic')
 click('Leer');find(['The original synthetic book'],substring=True,seconds=20)
def speech():
 if not radio:return 'NOT_RUN: strict offline radio witness absent'
 start=len(marker());click('Audiolibro');click('Reproducir narración')
 try:find(['No hay una voz sin conexión','La voz de Android se está preparando','Idioma no identificado'],substring=True,seconds=4);return 'NOT_RUN: offline voice not available/ready'
 except RuntimeError:pass
 # Defaults in both exact sources: room .2805, reader .1683, narrating .036465.
 # Require ordered observed transitions (starting may duck before TTS starts).
 def low_index(v):
  if 'speech=start' not in v:return None
  first=v.index('speech=start');last=next((i for i in range(first+1,len(v)) if v[i] in ('speech=end','speech=error')),len(v))
  return next((i for i in range(first,last) if v[i].startswith('gain=') and abs(float(v[i][5:])-.036465)<.004),None)
 wait_mark(lambda v:low_index(v) is not None,start,20)
 try:click('Pausar narración',seconds=5)
 except RuntimeError:pass
 wait_mark(lambda v:low_index(v) is not None and any(x.startswith('gain=') and abs(float(x[5:])-.1683)<.007 for x in v[low_index(v)+1:]),start,15)
 return 'PASS: actual TTS start; native low gain while speech active and later reader gain restored; acoustic NOT_RUN'
def drive():
 open_library();click('Importar desde Drive')
 find('Conectar biblioteca original')
 tap(find([],kind='EditText',action=True));adb('shell','input','text','G12-synthetic-only');before=len(marker());click('Conectar')
 wait_mark(lambda v:'drive_fixture=login_ok'in v and 'drive_event=connected'in v,before,20)
 wait_mark(lambda v:'drive_fixture=catalog_root'in v and 'drive_event=catalog'in v,before,30)
 click('Abrir colección G12 Coleccion sintetica')
 click('Seleccionar G12 Comic sintetico');click('Descargar seleccionados')
 find(['1 guardado(s) sin conexión','1 guardado sin conexión'],substring=True,seconds=60)
 try:click('Cerrar catálogo Drive',seconds=4)
 except RuntimeError:pass
 open_ficha('Abrir ficha de G12 Comic sintetico','G12%sComic%ssintetico');click('Leer')
 find('Página 1 / 2');click('Página siguiente');find('Página 2 / 2')
def update():
 room();click('Ajustes');before=len(marker());click('Actualizaciones');wait_mark(lambda v:'update_ui=open'in v,before,12);click('Vincular')
 wait_mark(lambda v:'update_ui=link'in v and 'update_native=link'in v,before,12)
 find('Vincular actualizaciones')
 tap(find([],kind='EditText',action=True));adb('shell','input','text','G12-fixture-only');click('Vincular')
 find('Versión 0.1.1');before=len(marker());click('Descargar')
 try:click('Continuar',seconds=3)
 except RuntimeError:pass
 find(['Descarga verificada','Instalar'],substring=True,seconds=40)
 wait_mark(lambda v:'update=ready'in v,before,20)
 require('update=installing' not in marker(),'Unexpected installer state')
 return 'PASS: metadata-only archive verified ready; installation NOT_RUN'
try:
 require(a.serial.startswith('emulator-') and adb('shell','getprop','ro.kernel.qemu')=='1','Refuse non-AVD')
 require(adb('emu','avd','name').splitlines()[0].strip()==a.avd_name,'Wrong AVD')
 props={k:adb('shell','getprop',k) for k in ['ro.build.type','ro.debuggable','ro.build.version.sdk','sys.boot_completed']}
 require(accounts_empty(),'No-account preflight not verified')
 report['accounts']='zero verified (sanitized count only)'
 require(props=={'ro.build.type':'user','ro.debuggable':'0','ro.build.version.sdk':'35','sys.boot_completed':'1'},'Unexpected runtime');report['properties']=props
 require(sha256(a.apk)==sha and sha256(a.fixture)==fixture_sha,'Fixture/APK hash mismatch')
 perms=subprocess.check_output([a.aapt2,'dump','permissions',a.apk],text=True).strip().splitlines()
 require(perms==['package: '+pkg]+["uses-permission: name='android.permission."+q+"'" for q in ['ACCESS_NETWORK_STATE','FOREGROUND_SERVICE','FOREGROUND_SERVICE_MEDIA_PLAYBACK']],'Unexpected permissions')
 sig=subprocess.check_output([a.apksigner,'verify','--verbose','--print-certs',a.apk],text=True)
 require('Signer #1 certificate SHA-256 digest: '+signer in sig,'Signer mismatch')
 require('package:'+pkg not in adb('shell','pm','list','packages',pkg).splitlines(),'Refuse retained lab package')
 report['radio']={k:adb('shell','settings','get','global',k) for k in ['airplane_mode_on','wifi_on','mobile_data']}
 radio=report['radio']=={'airplane_mode_on':'1','wifi_on':'0','mobile_data':'0'}
 require(report['radio']['airplane_mode_on']=='1' and report['radio']['wifi_on']=='0','Require pre-isolated AVD; do not modify radios')
 # Existing known fixture from previous arm may be used only if exact digest, never overwrite.
 existing=adb('shell','if [ -e '+remote+' ]; then sha256sum '+remote+'; else echo ABSENT; fi')
 if existing=='ABSENT':adb('push',a.fixture,remote);report['fixture_created']=True
 else:require(existing.split()[0]==fixture_sha,'Refuse existing other file')
 require(adb('shell','sha256sum',remote).split()[0]==fixture_sha,'Remote fixture SHA mismatch')
 adb('install',a.apk,timeout=90);report['runtime']='RUN';adb('shell','am','start','-W','-n',component)
 step('cold_room',lambda:find('Biblioteca',seconds=60),critical=True)
 step('default_gain',lambda:wait_mark(lambda v:any(x.startswith('gain=') and float(x[5:])>0 for x in v),seconds=15))
 step('music_settings',settings)
 if step('local_import',lambda:(open_library(),local_import())):
  if step('local_read',open_local):step('reader_tts_gain',speech)
  else:report['steps']['reader_tts_gain']='NOT_RUN: reader prerequisite failed'
 else:
  report['steps']['local_read']='NOT_RUN: local import prerequisite failed'
  report['steps']['reader_tts_gain']='NOT_RUN: local import prerequisite failed'
 drive_ok=step('drive_cbz_read',drive)
 step('update_ready',update)
 def cold():
  old=adb('shell','pidof',pkg);adb('shell','am','force-stop',pkg)
  require(adb('shell','pidof '+pkg+' || true',timeout=10)=='','Old PID survived')
  adb('shell','am','start','-W','-n',component)
  require(adb('shell','pidof',pkg)!=old,'PID did not change')
  find('Biblioteca');open_library()
  find('g12-integrated-synthetic',substring=True,seconds=20)
  open_ficha('Abrir ficha de G12 Comic sintetico','G12%sComic%ssintetico');click('Leer');find('Página 2 / 2')
 if drive_ok:step('cold_persistence',cold)
 else:report['steps']['cold_persistence']='NOT_RUN: Drive CBZ prerequisite failed'
 report['steps']['actual_installer']='NOT_RUN: deliberately no installer permission'
 report['steps']['acoustic']='NOT_RUN: no acoustic capture'
 report['steps']['all_formats_and_network']='NOT_RUN: initial TXT/CBZ fixture slice only'
 # Both arms preserve retained state; cleanup only test fixture after second arm manually.
except Exception as ex:report['stop']=str(ex)[:200]
finally:
 if report['runtime']=='RUN':
  try:report['markers']=marker()
  except Exception as ex:report['marker_error']=str(ex)[:160]
 pathlib.Path(a.report).write_text(json.dumps(report,indent=2))
 print(json.dumps(report,indent=2))
if 'stop'in report or any(str(x).startswith('FAIL') for x in report['steps'].values()):raise SystemExit(1)
