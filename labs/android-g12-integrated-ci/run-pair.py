#!/usr/bin/env python3
"""Strict actual UI runner for one isolated synthetic product-shell arm. No private data,
no CDP, no JS writes, no account, no installer or external network. Known labels only."""
import argparse,hashlib,json,pathlib,re,subprocess,time,xml.etree.ElementTree as ET
p=argparse.ArgumentParser()
for x in ('adb','serial','avd-name','aapt2','apksigner','apk','fixture','report'):p.add_argument('--'+x,required=True)
p.add_argument('--adb-port',required=True,type=int);p.add_argument('--ci-attestation');p.add_argument('--arm',choices=['base','cand'],required=True)
a=p.parse_args();pkg='org.brick.bookhaven.g12flow'+a.arm;component=pkg+'/org.brick.bookhaven.r13.MainActivity'
HASHES={'base':('ad9105fd3b4a53ad02a9833e90179d30dfa3cdf5e7a9760cc81da55388069478','3c0fe8747ede065b24f775c84298d7513d5233fede5d144aab8eba81694816d7'),'cand':('67a38c8661b352009c393c273afe95b156981d8bacc799dd620b46b2152779a8','21600cd3a1d521bbeaad3fc6ea9f2c57a513fbe01b3cf4dffed6ceb9b4b58f06')}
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
 lines=adb('logcat','-d','--pid='+pid,'-s','BH_G12_FLOW:I','BH_G17_UPD:I','*:S').splitlines()
 out=[]
 for l in lines:
  m=re.search(r'BH_G12_FLOW:\s*(gain=[0-9.]+|speech=(?:start|end|error)|update=(?:idle|unlinked|checking|current|incompatible|available|error|downloading|ready|installing))$',l)
  if m:out.append(m.group(1));continue
  m=re.search(r'BH_G17_UPD:\s*((?:ALLOW|DENY)_[a-zA-Z_]+)$',l)
  if m:out.append(m.group(1))
 return out
def foreground(packages):
 # Read only exact resumed activity line; never publish other app identities.
 try:raw=adb('shell',"dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity'")
 except subprocess.CalledProcessError:return False
 names=set(re.findall(r'\bu\d+\s+([A-Za-z0-9_.]+)/',raw))
 return bool(names) and len(names)==1 and names<=set(packages)
def viewport():
 size=adb('shell','wm','size');dims=re.findall(r'(\d+)x(\d+)',size)
 require(bool(dims),'Viewport missing');return tuple(map(int,dims[-1]))
def accounts_empty():
 try:raw=adb('shell',"dumpsys account | grep -E '^ *Accounts: [0-9]+$'")
 except subprocess.CalledProcessError:return False
 counts=re.findall(r'^ *Accounts: ([0-9]+)$',raw,re.M)
 return bool(counts) and all(x=='0' for x in counts)
def bounds(node,view):
 match=re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]',node.get('bounds',''))
 if not match:return None
 b=tuple(map(int,match.groups()));x,y,z,w=b;vw,vh=view
 return b if 0<=x<z<=vw and 0<=y<w<=vh and z-x>=8 and w-y>=8 else None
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
    x,y,z,w=b;lx,ly,lz,lw=label_bounds
    hit=(max(x,lx),max(y,ly),min(z,lz),min(w,lw))
    if hit[2]-hit[0]>=8 and hit[3]-hit[1]>=8:matches[id(target)]=(target,b,hit)
   if action:
    if len(matches)>1:raise RuntimeError('Ambiguous visible semantic action: '+str(labels or kind))
    if len(matches)==1:return next(iter(matches.values()))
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
def step(key,fn,critical=False):
 try:
  result=fn()
  report['steps'][key]=result if isinstance(result,str) else 'PASS';return not str(result).startswith('NOT_RUN')
 except Exception as e:
  report['steps'][key]='FAIL: '+str(e)[:180]
  if critical:raise
  return False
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
 wait_mark(lambda v:any(x=='gain=0.0' for x in v),before,12)
 before=len(marker());click('Música de fondo',scroll=True)
 wait_mark(lambda v:any(x.startswith('gain=') and float(x[5:])>.05 for x in v),before,12)
 # Native gain confirms on/off, not track identity; selected visible theme is separate.
 click('Tema musical',scroll=True);click('The Snow Queen')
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
 tap(target)
 # Real local batch receipt is transient; no receipt means this step is unproved.
 find('1 nuevo(s)',seconds=12)
 find(['g12-integrated-synthetic','g12 integrated synthetic'],substring=True,seconds=45)
 return 'PASS: exact single SAF fixture selection, actual app receipt 1 nuevo(s), shelf title witnessed'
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
 tap(find([],kind='EditText',action=True));adb('shell','input','text','G12-synthetic-only');click('Conectar')
 click('Abrir colección G12 Coleccion sintetica')
 click('Seleccionar G12 Comic sintetico');click('Descargar seleccionados')
 find(['1 guardado(s) sin conexión','1 guardado sin conexión'],substring=True,seconds=60)
 try:click('Cerrar catálogo Drive',seconds=4)
 except RuntimeError:pass
 open_ficha('Abrir ficha de G12 Comic sintetico','G12%sComic%ssintetico');click('Leer')
 find('Página 1 / 2');click('Página siguiente');find('Página 2 / 2')
def update():
 room();click('Ajustes');click('Actualizaciones');click('Vincular')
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
