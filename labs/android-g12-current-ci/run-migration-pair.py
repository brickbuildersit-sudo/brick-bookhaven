#!/usr/bin/env python3
"""One exact G12 A->B migration smoke. UI evidence only, no private assets, network or production package."""
import argparse, hashlib, json, pathlib, re, subprocess, time, uuid, xml.etree.ElementTree as ET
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
 try:return foreground_allowed(adb('shell',"dumpsys activity activities | grep -E 'topResumedActivity|mResumedActivity'"),pkgs)
 except subprocess.CalledProcessError:return False
class WitnessError(RuntimeError):
 pass
class LookupFailure(RuntimeError):
 def __init__(self,labels,action,counts):
  super().__init__('Expected exact label not verified: '+('/'.join(labels)))
  self.diagnostic={'action_required':action,'observations':counts}
def viewport():
 dims=re.findall(r'(\d+)x(\d+)',adb('shell','wm','size'));req(dims,'Viewport missing');return tuple(map(int,dims[-1]))
def nodes(pkgs):
 if not foreground(pkgs):raise WitnessError('FOREGROUND_NOT_VERIFIED')
 dump='/sdcard/g12-migration-'+uuid.uuid4().hex+'.xml'
 # Existing G13/G14 approach: fresh exclusive XML receipt, never stale AX.
 if adb('shell','test -e '+dump+' && echo PRESENT || true')!='':raise WitnessError('FRESH_DUMP_PATH_EXISTS')
 try:
  status=adb('shell','uiautomator','dump',dump,timeout=20)
  if 'dumped to' not in status:raise WitnessError('FRESH_DUMP_NOT_CONFIRMED')
  if not foreground(pkgs):raise WitnessError('FOREGROUND_CHANGED')
  x=ET.fromstring(adb('shell','cat',dump,timeout=10))
  if not foreground(pkgs):raise WitnessError('FOREGROUND_CHANGED')
  return list(x.iter('node'))
 finally:
  try:adb('shell','rm','-f',dump,timeout=8)
  except subprocess.SubprocessError:raise WitnessError('FRESH_DUMP_CLEANUP_UNVERIFIED')
def candidate(labels,pkgs,action=True):
 labels={x.casefold() for x in labels}
 ns=nodes(pkgs);parents={c:n for n in ns for c in n}
 view=viewport();found={};exact=0
 for n in ns:
  if n.get('package') not in pkgs:continue
  if not ({n.get('text','').strip().casefold(),n.get('content-desc','').strip().casefold()}&labels):continue
  exact+=1
  if n.get('enabled','true')!='true':continue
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
 if len(found)!=1:raise WitnessError('AMBIGUOUS_TARGET' if found else 'EXACT_LABEL_NOT_ACTIONABLE_OR_VISIBLE' if exact else 'EXACT_LABEL_ABSENT')
 return next(iter(found))
def find(labels,pkgs={P},action=True,seconds=30):
 if isinstance(labels,str):labels=[labels]
 until=time.monotonic()+seconds;counts={}
 while time.monotonic()<until:
  try:return candidate(labels,pkgs,action)
  except WitnessError as ex:reason=str(ex)
  except ET.ParseError:reason='AX_PARSE_FAILED'
  except subprocess.TimeoutExpired:reason='OBSERVATION_TIMEOUT'
  except subprocess.SubprocessError:reason='ADB_OBSERVATION_FAILED'
  except RuntimeError:reason='OTHER_WITNESS_FAILED'
  counts[reason]=counts.get(reason,0)+1;time.sleep(.5)
 raise LookupFailure(labels,action,counts)
def click(labels,pkgs={P},seconds=25):
 if isinstance(labels,str):labels=[labels]
 first=find(labels,pkgs,seconds=seconds);second=find(labels,pkgs,seconds=4)
 req(first==second and foreground({second[0]}),'Target moved before input')
 x,y,z,w=second[1];adb('shell','input','tap',str((x+z)//2),str((y+w)//2))
def visible(labels,seconds=25):return find(labels,action=False,seconds=seconds)
def native_positive(nodes):
 # Android AlertDialog applies all-caps presentation to its positive button.
 matches=[n for n in nodes if n.get('package')==P and n.get('class')=='android.widget.Button' and n.get('text','').strip().casefold()=='confirmar']
 req(len(matches)==1,'Native consent button not verified')
 resource=matches[0].get('resource-id','')
 req(not resource or resource=='android:id/button1','Native consent positive resource not verified')
 return matches[0]
def room_and_library(seconds=35):
 # Same 60s cold readiness as current G12; retain exact actionable dock witnesses.
 for label in ['Sala','Biblioteca','Ajustes']:find(label,seconds=seconds)
 click('Biblioteca');click('Luna del librero')
def app_start():
 out=adb('shell','am','start','-W','-n',COMP)
 req(('Status: ok' in out or 'Complete' in out) and 'Error:' not in out,'Explicit activity launch failed')
 req(re.fullmatch(r'\d+',adb('shell','pidof',P)),'App PID absent')
def installed_hash():
 lines=adb('shell','pm','path',P).splitlines();req(len(lines)==1 and re.fullmatch(r'package:/data/app/[^ ]+/base\.apk',lines[0]),'Installed exact APK path unavailable')
 return adb('shell','sha256sum',lines[0][8:]).split()[0]
def mark(k):report['steps'][k]='PASS'

def canonical_text(value):
 return ' '.join(value.split())
def reader_labels(n):return {canonical_text(n.get(k,'')) for k in ('text','content-desc')}
def exact_reader_region(ns,view):
 def labels(n):return reader_labels(n)
 roots=[n for n in ns if n.get('package')==P and 'Lector de g12-h2-new' in labels(n) and valid_bounds(n.get('bounds',''),view)]
 regions=[n for n in ns if n.get('package')==P and 'Texto del libro' in labels(n) and valid_bounds(n.get('bounds',''),view)]
 receipt={'reader_roots':len(roots),'reader_regions':len(regions)}
 if (len(roots)!=1 or len(regions)!=1 or roots[0] is regions[0] or regions[0] not in list(roots[0].iter('node')) or
     roots[0].get('visible-to-user','').strip().casefold()=='false' or regions[0].get('visible-to-user','').strip().casefold()=='false'):
  return None,{**receipt,'status':'EXACT_READER_REGION_UNVERIFIED','reader_scope_verified':False}
 return regions[0],{**receipt,'reader_scope_verified':True}
def reader_text_receipt(ns,view,expected,fixture):
 # G13 ordered AX descendants or exact Android aggregate reader text.
 region,receipt=exact_reader_region(ns,view)
 if region is None:return receipt
 box=valid_bounds(region.get('bounds',''),view)
 raw_own=canonical_text(region.get('text',''))
 own=raw_own if raw_own!='Texto del libro' else ''
 desc=canonical_text(region.get('content-desc',''))
 child_count=sum(child.tag=='node' for child in region)
 receipt.update(region_text_chars=len(raw_own),region_text_sha256=hashlib.sha256(raw_own.encode()).hexdigest(),
  region_text_nonlabel=bool(own),region_desc_label=desc=='Texto del libro',region_children=child_count)
 if desc and desc!='Texto del libro':return {**receipt,'status':'REGION_DESCRIPTION_CONFLICT'}
 def labels(n):return reader_labels(n)
 def collect(n):
  if n.get('package')!=P:raise WitnessError('FOREIGN_READER_DESCENDANT')
  parts=[p for child in n if child.tag=='node' for p in collect(child)]
  values=labels(n)-{''}
  if (values or parts) and n.get('visible-to-user','').strip().casefold()=='false':raise WitnessError('READER_TEXT_NOT_VISIBLE')
  if len(values)>1:raise WitnessError('AMBIGUOUS_TEXT_FIELDS')
  if not values:return parts
  value=next(iter(values));bounds=valid_bounds(n.get('bounds',''),view)
  if not bounds or hit_intersection(bounds,box)!=bounds:raise WitnessError('READER_TEXT_NOT_VISIBLE')
  # A coalesced parent may repeat the exact child text. Count it once, never
  # silently discard disagreement or duplicate presentation.
  if parts:
   if value!=canonical_text(' '.join(parts)):raise WitnessError('PARENT_CHILD_TEXT_DISAGREES')
   return parts
  return [value]
 try:parts=[p for child in region if child.tag=='node' for p in collect(child)]
 except WitnessError as ex:return {**receipt,'status':str(ex)}
 expected=canonical_text(expected);fixture=canonical_text(fixture)
 actual=canonical_text(' '.join(parts))
 receipt.update(fragment_count=len(parts),expected_paragraph_sha256=hashlib.sha256(expected.encode()).hexdigest())
 if own and child_count and (not parts or own!=actual):
  return {**receipt,'status':'REGION_AGGREGATE_DESCENDANTS_DISAGREE'}
 source='ANDROID_REGION_AGGREGATE' if own else 'ORDERED_DESCENDANTS'
 if own:actual=own
 receipt.update(text_source=source,visible_chars=len(actual),visible_sha256=hashlib.sha256(actual.encode()).hexdigest())
 if own:
  boundary=actual[:len(expected)]==expected and (len(actual)==len(expected) or len(actual)>len(expected) and actual[len(expected)]==' ')
 else:
  prefix='';boundary=False
  for part in parts:
   prefix=canonical_text(prefix+' '+part)
   if prefix==expected:boundary=True
 continuation_ok=bool(actual) and actual==fixture[:len(actual)] and (len(actual)==len(fixture) or fixture[len(actual)]==' ')
 receipt.update(exact_paragraph_boundary=boundary,pinned_fixture_prefix=continuation_ok)
 receipt['status']='PASS_ORDERED_EXACT_PARAGRAPH' if boundary and continuation_ok else 'FULL_EXACT_PARAGRAPH_UNVERIFIED'
 return receipt
def visual_only_eligible(receipt):
 # No missing heading, wrong text, contradictory fields, or foreign/hidden
 # descendants may continue. Only actual no-text AX exposure can use visuals.
 return (receipt.get('reader_scope_verified') is True and receipt.get('status')=='FULL_EXACT_PARAGRAPH_UNVERIFIED'
  and receipt.get('fragment_count')==0 and receipt.get('region_text_nonlabel') is False)
def webview_provider_version():
 try:
  raw=adb('shell','dumpsys','webviewupdate')
  found=re.search(r'Current WebView package \(name, version\): \((com\.google\.android\.webview|com\.android\.webview|com\.android\.chrome),\s*([0-9]+(?:\.[0-9]+){1,4})\)',raw)
  if found:return {'provider':found.group(1),'version':found.group(2)}
 except subprocess.SubprocessError:pass
 return {'status':'UNAVAILABLE'}
def capture_reader_failure(prefix):
 # Disposable GHA synthetic CI only, exact installed B and zero accounts,
 # no raw AX or logs. Never capture a local/personal device.
 if __import__('os').environ.get('GITHUB_ACTIONS')!='true' or a.avd_name!='BookHavenLabCI35' or report['steps'].get('preflight')!='PASS':return {'status':'NOT_RUN'}
 try:
  counts=adb('shell',"dumpsys account | grep -E '^ *Accounts: [0-9]+$'").splitlines()
  req(counts and all(re.fullmatch(r'\s*Accounts: 0',x) for x in counts),'Account preflight changed')
  req(sha(a.fixture)==HASH and installed_hash()==B['apk_sha256'],'Synthetic fixture/APK changed')
  req(adb('shell','settings','get','global','airplane_mode_on')=='1' and adb('shell','settings','get','global','wifi_on')=='0','Isolation changed')
  pid=adb('shell','pidof',P);req(re.fullmatch(r'\d+',pid) and foreground({P}),'Own foreground/PID unverified')
  region,scope=exact_reader_region(nodes({P}),viewport());req(region is not None and scope['reader_scope_verified'],'Reader scope not verified before capture')
  png=subprocess.check_output([a.adb,'-P',str(a.adb_port),'-s',a.serial,'exec-out','screencap','-p'],timeout=15)
  req(foreground({P}) and adb('shell','pidof',P)==pid and installed_hash()==B['apk_sha256'],'Capture ownership changed')
  region,scope=exact_reader_region(nodes({P}),viewport());req(region is not None and scope['reader_scope_verified'],'Reader scope changed after capture')
  req(png[:8]==b'\x89PNG\r\n\x1a\n' and len(png)<=8*1024*1024,'Invalid screenshot')
  req(prefix in ('candidate','candidate_cold'),'Invalid screenshot phase')
  file=report_file.parent/('failure-'+prefix+'-reader.png');file.parent.mkdir(parents=True,exist_ok=True)
  with file.open('xb') as f:f.write(png)
  return {'status':'CAPTURED_SYNTHETIC_ONLY','name':file.name,'sha256':hashlib.sha256(png).hexdigest()}
 except Exception:return {'status':'UNAVAILABLE'}
def verify_reader_text(prefix,excerpt,seconds=12,force_visual=False):
 req(sha(a.fixture)==HASH,'Fixture hash mismatch')
 fixture=pathlib.Path(a.fixture).read_text(encoding='utf-8')
 req(canonical_text(fixture.split('\n\n',1)[0])==canonical_text(excerpt),'Expected exact fixture paragraph changed')
 report.setdefault('reader_webview',{})[prefix]=webview_provider_version()
 until=time.monotonic()+seconds;last={'status':'AX_OBSERVATION_UNAVAILABLE'}
 observations=0
 while time.monotonic()<until:
  try:
   last=reader_text_receipt(nodes({P}),viewport(),excerpt,fixture);observations+=1
   if last['status']=='PASS_ORDERED_EXACT_PARAGRAPH':
    report.setdefault('reader_text_witness',{})[prefix]={**last,'observations':observations}
    if force_visual:report.setdefault('reader_failure_png',{})[prefix]=capture_reader_failure(prefix)
    return True
  except (RuntimeError,ET.ParseError,subprocess.SubprocessError):pass
  time.sleep(.5)
 report.setdefault('reader_text_witness',{})[prefix]={**last,'observations':observations}
 capture=capture_reader_failure(prefix);report.setdefault('reader_failure_png',{})[prefix]=capture
 if visual_only_eligible(last) and capture.get('status')=='CAPTURED_SYNTHETIC_ONLY':return False
 raise RuntimeError('Full exact synthetic paragraph not verified in reader region')

def read_candidate_fixture(prefix,excerpt,force_visual=False):
 # Each exact actionable tap uses two fresh app-owned AX receipts. Entered reader
 # is witnessed separately from the tap and exact full synthetic text.
 click('Abrir ficha de g12-h2-new');mark(prefix+'_ficha_tapped')
 click('Leer');mark(prefix+'_read_tapped')
 visible('Texto del libro',seconds=45);mark(prefix+'_reader_body')
 exact=verify_reader_text(prefix,excerpt,force_visual=force_visual)
 if exact:mark(prefix+'_fixture_text')
 else:report['steps'][prefix+'_fixture_text']='PARTIAL_AX_TEXT_UNAVAILABLE'
 return exact

def runtime_failure():
 """Bounded synthetic diagnostic; no raw AX labels, screenshots, app data or log lines leave runner."""
 out={}
 try:
  pid=adb('shell','pidof '+P+' || true')
  out['pid_present']=bool(re.fullmatch(r'\d+',pid))
  out['app_foreground']=foreground({P})
  out['saf_foreground']=foreground(DOC)
 except Exception:
  out['process_observation']='UNAVAILABLE'
  pid=''
 if out.get('app_foreground') or out.get('saf_foreground'):
  try:
   allowed={P} if out.get('app_foreground') else DOC
   ns=[n for n in nodes(allowed) if n.get('package') in allowed];view=viewport()
   expected=('Migrar biblioteca','Verificar y migrar','Sala','Biblioteca','Ajustes','Recuperar biblioteca','Confirmar biblioteca','Importar desde dispositivo','Luna del librero','Abrir ficha de g12-h2-new','Leer','Mostrar raíces','Show roots','Descargas','Downloads','g12-h2-new.txt',
    'No se pudo iniciar BookHaven de forma segura.','Biblioteca nativa no disponible. Tus datos se conservan.',
    'Biblioteca anterior dañada; se conserva intacta.','Biblioteca anterior requiere recuperación.','Autoridad de biblioteca inválida.',
    'Biblioteca nativa no confirmada.','Catálogo anterior inválido.','No se pudo confirmar la biblioteca. Tus datos se conservan.',
    'CATALOG_HOST_CLOSED','CATALOG_ACTIVATION_DENIED','CATALOG_COMMAND_DENIED','CATALOG_TIMEOUT')
   reader_labels=('Girar g12-h2-new con flechas; también puedes deslizar.','Desliza para girar','g12-h2-new','Leer',
    'Lector de g12-h2-new','Texto del libro','Lectura','Abriendo el libro…','El texto nativo no está disponible.',
    'No se pudo confirmar el contenido del libro.','No se pudo confirmar el registro de lectura.','No se pudo abrir el lector de forma segura.')
   expected=expected+reader_labels
   observed={n.get(k,'').strip() for n in ns for k in ('text','content-desc')}
   out['known_reader_nodes']=[{'label':lab,'enabled':n.get('enabled')=='true','clickable':n.get('clickable')=='true',
    'visible_bounds':bool(valid_bounds(n.get('bounds',''),view))}
    for n in ns if n.get('package')==P for lab in reader_labels if lab in (n.get('text','').strip(),n.get('content-desc','').strip())]
   out['exact_known_labels']=[x for x in expected if x in observed]
   out['allowed_ax_nodes']=len(ns)
   out['webview_nodes']=sum(n.get('class')=='android.webkit.WebView' for n in ns)
   out['known_native_consent_nodes']=[{'label':n.get('text','').strip().casefold(),
    'button_class':n.get('class')=='android.widget.Button','resource_present':bool(n.get('resource-id')),
    'positive_id':n.get('resource-id')=='android:id/button1','negative_id':n.get('resource-id')=='android:id/button2'}
    for n in ns if n.get('package')==P and n.get('text','').strip().casefold() in ('confirmar','cancelar')]
  except Exception:out['ax_observation']='UNAVAILABLE'
 if re.fullmatch(r'\d+',pid):
  try:
   raw=adb('logcat','-d','--pid='+pid,'-t','400')
   fixed=('MediaLab.java','ProductCatalogHost.java','NormalizedStateStore.java','IOException','CATALOG_ACTIVATION_DENIED',
    'CATALOG_HOST_CLOSED','CATALOG_COMMAND_DENIED','CATALOG_TIMEOUT','CATALOG_DENIED','CATALOG_REVOKED','CATALOG_REPLY_LIMIT',
    'CATALOG_WINDOW_CORRELATION','CATALOG_FRAME_HEADER','CATALOG_FRAME_SIZE','Uncaught (in promise) Error','Uncaught TypeError','Uncaught SyntaxError','Uncaught ReferenceError',
    'Failed to load module script','Failed to fetch','FATAL EXCEPTION','net::ERR_')
   out['known_process_log_markers']=[x for x in fixed if x in raw]
  except Exception:out['process_log_observation']='UNAVAILABLE'
 try:
  raw=adb('logcat','-d','-b','crash','-t','100')
  out['candidate_crash_record']=bool(re.search(r'Process:\s*'+re.escape(P)+r',\s*PID:',raw))
 except Exception:out['crash_observation']='UNAVAILABLE'
 return out

phase='preflight'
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
 phase='base_startup'
 adb('install',A['apk'],timeout=90);req(installed_hash()==A['apk_sha256'],'Base install mismatch');report['runtime']='RUN';mark('base_installed');app_start()
 room_and_library(seconds=60);phase='base_import_read';click('Importar desde dispositivo')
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
 phase='candidate_startup'
 adb('install','-r',B['apk'],timeout=90);req(installed_hash()==B['apk_sha256'],'Candidate update mismatch');mark('in_place_update')
 app_start()
 visible('Migrar biblioteca',seconds=60);mark('migration_prompt')
 phase='candidate_migration';click('Verificar y migrar')
 # Native confirmation only for the exact one-book synthetic migration and exact package.
 visible('Confirmar biblioteca',seconds=45)
 visible('Se verificaron los datos de 1 libro(s) en esta versión de prueba. ¿Confirmas migrar la biblioteca?',seconds=12)
 native_positive(nodes({P}));click('Confirmar');mark('native_synthetic_consent')
 phase='candidate_read';room_and_library();find('Abrir ficha de g12-h2-new',seconds=45);mark('candidate_exact_shelf_title')
 candidate_exact=read_candidate_fixture('candidate',excerpt)
 phase='candidate_cold_restart'
 req(foreground({P}),'Candidate foreground changed before restart');old=adb('shell','pidof',P);adb('shell','am','force-stop',P);req(not adb('shell','pidof '+P+' || true'),'Candidate PID survived');app_start();req(adb('shell','pidof',P)!=old,'Candidate PID not changed')
 room_and_library();find('Abrir ficha de g12-h2-new',seconds=45);mark('candidate_cold_shelf_retained')
 cold_exact=read_candidate_fixture('candidate_cold',excerpt,force_visual=not candidate_exact)
 if candidate_exact and cold_exact:report['status']='PASS_VISIBLE_TXT_MIGRATION_SMOKE'
 else:
  visual=report.get('reader_failure_png',{})
  both=all(visual.get(k,{}).get('status')=='CAPTURED_SYNTHETIC_ONLY' for k in ('candidate','candidate_cold'))
  report['status']='VISUAL_REVIEW_PENDING' if both else 'PARTIAL_AX_TEXT_UNAVAILABLE'
  report['machine_ax']='NOT_PASS';report['visual_review']='PENDING_INDEPENDENT_QA'
except Exception as ex:
 report['status']='FAIL_OR_NOT_RUN';report['stop']=str(ex)[:240];report['failure_phase']=phase
 if isinstance(ex,LookupFailure):report['failed_lookup']=ex.diagnostic
 if report['steps'].get('preflight')=='PASS':
  report['failure_diagnostic']=runtime_failure()
finally:
 report['not_proven']='native ledger/hash proof, other formats, exact anchor/collection/cover/preferences, cancel/quota, full G12/G13/G17 and physical device tests'
 report_file.parent.mkdir(parents=True,exist_ok=True)
 with report_file.open('x',encoding='utf8') as f:json.dump(report,f,indent=2,ensure_ascii=False)
 print(json.dumps(report,ensure_ascii=True))
if report['status']!='PASS_VISIBLE_TXT_MIGRATION_SMOKE':raise SystemExit(1)
