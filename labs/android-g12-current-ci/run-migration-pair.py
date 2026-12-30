#!/usr/bin/env python3
"""One exact G12 A->B migration smoke. UI evidence only, no private assets, network or production package."""
import argparse, hashlib, json, pathlib, re, subprocess, time, xml.etree.ElementTree as ET
from flow_evidence import foreground_allowed, valid_bounds, hit_intersection, KNOWN_SYSTEM_PACKAGES, provider_preflight_outputs
P='org.brick.bookhaven.refactorcandidate'
COMP=P+'/org.brick.bookhaven.r13.MainActivity'
DOC={'com.google.android.documentsui','com.android.documentsui'}
FIX='g12-h2-new.txt'
REMOTE='/sdcard/Download/'+FIX
HASH='799e45afabd1656d81a11d2e780d776f5452ba9e1c0b02fa90847f44222e9e46'
p=argparse.ArgumentParser()
for field in ('adb','serial','avd-name','aapt2','apksigner','build','fixture','report'):p.add_argument('--'+field,required=True)
p.add_argument('--adb-port',type=int,required=True)
a=p.parse_args()
report={'scope':'Actual exact synthetic A->B local TXT smoke; not full migration or release certification','runtime':'NOT_RUN','steps':{}}
report_file=pathlib.Path(a.report)
def req(v,msg):
 if not v:raise RuntimeError(msg)
def command(*args,timeout=45):
 return subprocess.check_output(args,text=True,stderr=subprocess.STDOUT,timeout=timeout).strip()
def adb(*args,timeout=40):return command(a.adb,'-P',str(a.adb_port),'-s',a.serial,*args,timeout=timeout)
def sha(p):return hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
def foreground(pkgs):
 return foreground_allowed(adb('shell',"dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity'"),pkgs)
def viewport():
 dims=re.findall(r'(\d+)x(\d+)',adb('shell','wm','size'));req(dims,'Viewport missing');return tuple(map(int,dims[-1]))
def nodes(pkgs):
 req(foreground(pkgs),'Unexpected foreground')
 dump='/sdcard/g12-migration-unique.xml'
 adb('shell','uiautomator','dump',dump)
 req(foreground(pkgs),'Foreground changed during observation')
 x=ET.fromstring(adb('shell','cat',dump))
 return list(x.iter('node'))
def candidate(labels,pkgs,action=True):
 labels={x.casefold() for x in labels}
 ns=nodes(pkgs);parents={c:n for n in ns for c in n}
 view=viewport();found={}
 for n in ns:
  if n.get('package') not in pkgs or n.get('enabled','true')!='true':continue
  if not ({n.get('text','').strip().casefold(),n.get('content-desc','').strip().casefold()}&labels):continue
  b=valid_bounds(n.get('bounds',''),view);target=n
  if not b:continue
  if action:
   while target is not None and target.get('clickable')!='true':target=parents.get(target)
   if target is None or target.get('package')!=n.get('package') or target.get('enabled')!='true':continue
   t=valid_bounds(target.get('bounds',''),view)
   if not t:continue
   b=hit_intersection(b,t)
   if not b:continue
  found[(target.get('package'),b)]=b
 req(len(found)==1,'Exact unique visible '+('/'.join(labels))+' absent/ambiguous')
 return next(iter(found))
def find(labels,pkgs={P},action=True,seconds=30):
 if isinstance(labels,str):labels=[labels]
 until=time.monotonic()+seconds
 while time.monotonic()<until:
  try:return candidate(labels,pkgs,action)
  except (RuntimeError,subprocess.SubprocessError,ET.ParseError):time.sleep(.5)
 raise RuntimeError('Expected exact label not verified: '+('/'.join(labels)))
def click(labels,pkgs={P},seconds=25):
 if isinstance(labels,str):labels=[labels]
 first=find(labels,pkgs,seconds=seconds);second=find(labels,pkgs,seconds=4)
 req(first==second and foreground({second[0]}),'Target moved before input')
 x,y,z,w=second[1];adb('shell','input','tap',str((x+z)//2),str((y+w)//2))
def visible(labels,seconds=25):return find(labels,action=False,seconds=seconds)
def room_and_library():
 for label in ['Sala','Biblioteca','Ajustes']:find(label,seconds=35)
 click('Biblioteca');click('Luna del librero')
def app_start():
 adb('shell','am','start','-W','-n',COMP)
 req(re.fullmatch(r'\d+',adb('shell','pidof',P)),'App PID absent')
def installed_hash():
 lines=adb('shell','pm','path',P).splitlines();req(len(lines)==1 and re.fullmatch(r'package:/data/app/[^ ]+/base\.apk',lines[0]),'Installed exact APK path unavailable')
 return adb('shell','sha256sum',lines[0][8:]).split()[0]
def mark(k):report['steps'][k]='PASS'

def candidate_start_failure():
 """Bounded synthetic diagnostic; no raw AX labels, screenshots, app data or log lines leave runner."""
 out={}
 try:
  pid=adb('shell','pidof',P)
  out['pid_present']=bool(re.fullmatch(r'\d+',pid))
  out['candidate_foreground']=foreground({P})
 except Exception:
  out['process_observation']='UNAVAILABLE'
  pid=''
 if out.get('candidate_foreground'):
  try:
   ns=[n for n in nodes({P}) if n.get('package')==P]
   expected=('Migrar biblioteca','Verificar y migrar','Sala','Biblioteca','Ajustes','Recuperar biblioteca','Confirmar biblioteca',
    'No se pudo iniciar BookHaven de forma segura.','Biblioteca nativa no disponible. Tus datos se conservan.',
    'Biblioteca anterior dañada; se conserva intacta.','Biblioteca anterior requiere recuperación.','Autoridad de biblioteca inválida.',
    'Biblioteca nativa no confirmada.','Catálogo anterior inválido.','No se pudo confirmar la biblioteca. Tus datos se conservan.',
    'CATALOG_HOST_CLOSED','CATALOG_ACTIVATION_DENIED','CATALOG_COMMAND_DENIED','CATALOG_TIMEOUT')
   observed={n.get(k,'').strip() for n in ns for k in ('text','content-desc')}
   out['exact_known_labels']=[x for x in expected if x in observed]
   out['candidate_ax_nodes']=len(ns)
   out['webview_nodes']=sum(n.get('class')=='android.webkit.WebView' for n in ns)
  except Exception:out['ax_observation']='UNAVAILABLE'
 if re.fullmatch(r'\d+',pid):
  try:
   raw=adb('logcat','-d','--pid='+pid,'-t','400')
   fixed=('MediaLab.java','ProductCatalogHost.java','NormalizedStateStore.java','IOException','CATALOG_ACTIVATION_DENIED',
    'CATALOG_HOST_CLOSED','CATALOG_COMMAND_DENIED','CATALOG_TIMEOUT','Uncaught TypeError','Uncaught SyntaxError','Uncaught ReferenceError',
    'Failed to load module script','Failed to fetch','FATAL EXCEPTION','net::ERR_')
   out['known_process_log_markers']=[x for x in fixed if x in raw]
  except Exception:out['process_log_observation']='UNAVAILABLE'
 try:
  raw=adb('logcat','-d','-b','crash','-t','100')
  out['candidate_crash_record']=bool(re.search(r'Process:\s*'+re.escape(P)+r',\s*PID:',raw))
 except Exception:out['crash_observation']='UNAVAILABLE'
 return out

try:
 req(a.serial.startswith('emulator-') and adb('shell','getprop','ro.kernel.qemu')=='1','Refuse non-AVD')
 req(adb('emu','avd','name').splitlines()[0].strip()==a.avd_name and a.avd_name in ('BookHavenLabCI35','BookHavenLab35PlayUser'),'Wrong AVD')
 props={k:adb('shell','getprop',k) for k in ['ro.build.type','ro.debuggable','ro.build.version.sdk','sys.boot_completed']}
 req(props=={'ro.build.type':'user','ro.debuggable':'0','ro.build.version.sdk':'35','sys.boot_completed':'1'},'Expected API35 user build only')
 counts=adb('shell',"dumpsys account | grep -E '^ *Accounts: [0-9]+$'").splitlines()
 req(counts and all(re.fullmatch(r'\s*Accounts: 0',x) for x in counts),'No-account preflight failed')
 req(adb('shell','settings','get','global','airplane_mode_on')=='1' and adb('shell','settings','get','global','wifi_on')=='0','Require pre-isolated phone; refuse radio changes')
 known=provider_preflight_outputs({n:adb('shell','pm','list','packages','-s',n) for n in KNOWN_SYSTEM_PACKAGES})
 req(any(known[n] for n in KNOWN_SYSTEM_PACKAGES[:2]) and any(known[n] for n in KNOWN_SYSTEM_PACKAGES[2:]),'Known system SAF provider absent')
 build=json.loads(pathlib.Path(a.build).read_text());req(build['status']=='PASS_LOCAL_BUILD','Missing verified pair')
 A,B=[build['results'][n] for n in ('base','candidate')]
 req(A['revision']=='4d84849711d51963e719a6e50d749e483e4dec2f' and re.fullmatch(r'[a-f0-9]{40}',B['revision']),'Wrong source revisions')
 req(A['package']==B['package']==P and A['versionCode']==7001 and B['versionCode']==7002 and A['signer']==B['signer'],'Pair identity mismatch')
 for v in [A,B]:
  req(sha(v['apk'])==v['apk_sha256'],'APK changed')
  sig=command(a.apksigner,'verify','--verbose','--print-certs',v['apk'])
  req('Signer #1 certificate SHA-256 digest: '+v['signer'] in sig,'Signer mismatch')
  perm=command(a.aapt2,'dump','permissions',v['apk']).splitlines()
  req(perm==['package: '+P]+["uses-permission: name='android.permission."+x+"'" for x in ['ACCESS_NETWORK_STATE','FOREGROUND_SERVICE','FOREGROUND_SERVICE_MEDIA_PLAYBACK']],'Unexpected permissions')
 req('package:'+P not in adb('shell','pm','list','packages',P).splitlines(),'Existing candidate package; refuse overwrite or clear')
 req(sha(a.fixture)==HASH,'Fixture hash mismatch')
 req(adb('shell','if [ -e '+REMOTE+' ]; then echo PRESENT; else echo ABSENT; fi')=='ABSENT','Existing fixture; refuse overwrite')
 adb('push',a.fixture,REMOTE);req(adb('shell','sha256sum',REMOTE).split()[0]==HASH,'Fixture changed');mark('preflight')
 adb('install',A['apk'],timeout=90);req(installed_hash()==A['apk_sha256'],'Base install mismatch');report['runtime']='RUN';mark('base_installed');app_start()
 room_and_library();click('Importar desde dispositivo')
 try:target=find(FIX,DOC,seconds=4)
 except RuntimeError:
  req(foreground(DOC),'Real SAF picker not resumed')
  click(['Mostrar raíces','Show roots'],DOC);click(['Descargas','Downloads'],DOC)
 click(FIX,DOC,seconds=12)
 find('Abrir ficha de g12-h2-new',seconds=45);mark('base_exact_saf_book_visible')
 # Verify opening and actual fixture text once; do not create progress through direct state edits.
 click('Abrir ficha de g12-h2-new');click('Leer');mark('base_reader_opened')
 # Expected exact excerpt is the first original fixture block, not a generic reader title.
 excerpt='Párrafo 1. '+'La luz ilumina el rincón de lectura. Un personaje descubre una página y continúa su camino. '*6
 visible(excerpt.strip(),seconds=12);mark('base_fixture_text')
 req(foreground({P}),'Base foreground changed before update');adb('shell','am','force-stop',P);req(not adb('shell','pidof '+P+' || true'),'Base PID survived')
 adb('install','-r',B['apk'],timeout=90);req(installed_hash()==B['apk_sha256'],'Candidate update mismatch');mark('in_place_update')
 try:
  app_start()
  visible('Migrar biblioteca',seconds=30);mark('migration_prompt')
 except Exception:
  report['candidate_start_diagnostic']=candidate_start_failure()
  raise
 click('Verificar y migrar')
 # Native confirmation only for the exact one-book synthetic migration and exact package.
 visible('Confirmar biblioteca',seconds=45)
 visible('Se verificaron los datos de 1 libro(s) en esta versión de prueba. ¿Confirmas migrar la biblioteca?',seconds=12)
 consent=[n for n in nodes({P}) if n.get('package')==P and n.get('class')=='android.widget.Button' and n.get('text')=='Confirmar']
 req(len(consent)==1,'Native consent button not verified');click('Confirmar');mark('native_synthetic_consent')
 room_and_library();find('Abrir ficha de g12-h2-new',seconds=45);mark('candidate_exact_shelf_title')
 click('Abrir ficha de g12-h2-new');click('Leer');visible(excerpt.strip(),seconds=12);mark('candidate_fixture_text')
 req(foreground({P}),'Candidate foreground changed before restart');old=adb('shell','pidof',P);adb('shell','am','force-stop',P);req(not adb('shell','pidof '+P+' || true'),'Candidate PID survived');app_start();req(adb('shell','pidof',P)!=old,'Candidate PID not changed')
 room_and_library();find('Abrir ficha de g12-h2-new',seconds=45);mark('candidate_cold_shelf_retained')
 click('Abrir ficha de g12-h2-new');click('Leer');visible(excerpt.strip(),seconds=12);mark('candidate_cold_fixture_text')
 report['status']='PASS_VISIBLE_TXT_MIGRATION_SMOKE'
except Exception as ex:
 report['status']='FAIL_OR_NOT_RUN';report['stop']=str(ex)[:240]
finally:
 report['not_proven']='native ledger/hash proof, other formats, exact anchor/collection/cover/preferences, cancel/quota, full G12/G13/G17 and physical device tests'
 report_file.parent.mkdir(parents=True,exist_ok=True)
 with report_file.open('x',encoding='utf8') as f:json.dump(report,f,indent=2,ensure_ascii=False)
 print(json.dumps(report,ensure_ascii=True))
if report['status']!='PASS_VISIBLE_TXT_MIGRATION_SMOKE':raise SystemExit(1)
