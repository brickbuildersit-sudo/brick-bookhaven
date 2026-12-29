#!/usr/bin/env python3
"""Strict actual UI runner for one isolated synthetic product-shell arm. No private data,
no CDP, no JS writes, no account, no installer or external network. Known labels only."""
import argparse,hashlib,json,pathlib,re,subprocess,time,xml.etree.ElementTree as ET
from flow_evidence import parse_marker,safe_label,snapshot_markers,valid_bounds,hit_intersection,foreground_allowed,select_unique,KNOWN_SYSTEM_PACKAGES,provider_preflight_outputs,recovery_allowed,verified_new_pid
p=argparse.ArgumentParser()
for x in ('adb','serial','avd-name','aapt2','apksigner','apk','fixture','report'):p.add_argument('--'+x,required=True)
p.add_argument('--adb-port',required=True,type=int);p.add_argument('--ci-attestation');p.add_argument('--arm',choices=['current'],required=True)
p.add_argument('--constraint',choices=['wifi','other','offline','low_space'],required=True);p.add_argument('--update-mode',choices=['GOOD','BAD_HASH','BAD_METADATA','STALE','AUTH_DENIED','SLOW'],required=True);p.add_argument('--scenario',choices=['primary','constraints','update'],required=True);a=p.parse_args();pkg='org.brick.bookhaven.g12currentlab';component=pkg+'/org.brick.bookhaven.r13.MainActivity'
require_ci=__import__('os').environ.get('GITHUB_ACTIONS')=='true'
if not require_ci or not a.ci_attestation:raise SystemExit('current synthetic CI attestation required')
att=json.load(open(a.ci_attestation));assert att['arm']==a.arm and att['package']==pkg
sha,signer=att['apk_sha256'],att['signer'];assert re.fullmatch(r'[a-f0-9]{64}',sha) and re.fullmatch(r'[a-f0-9]{64}',signer)
fixture_sha='b5eafbf384a909de82451b5976e0bf942e9b9d2de2cb5f1c0a67fa172089f841'
docui={'com.google.android.documentsui','com.android.documentsui'}
fixture_name='g12-integrated-synthetic.txt';remote='/sdcard/Download/'+fixture_name;dump='/sdcard/g12flow-'+a.arm+'-isolated.xml'
report={'arm':a.arm,'scope':'actual current cumulative synthetic product; no account/private network/actual radio/physical/installer/acoustic claims','constraint_fixture':a.constraint,'update_fixture':a.update_mode,'scenario':a.scenario,'apk_sha256':sha,'signer':signer,'fixture_sha256':fixture_sha,'steps':{},'runtime':'NOT_RUN'}
def require(x,msg):
 if not x:raise RuntimeError(msg)
def adb(*args,timeout=40):return subprocess.check_output([a.adb,'-P',str(a.adb_port),'-s',a.serial,*args],text=True,stderr=subprocess.STDOUT,timeout=timeout).strip()
def sha256(p):return hashlib.sha256(pathlib.Path(p).read_bytes()).hexdigest()
def observed():
 pid=adb('shell','pidof',pkg);require(re.fullmatch(r'\d+',pid),'Own PID missing')
 lines=adb('logcat','-d','-v','brief','--pid='+pid,'-s','BH_G12_FLOW:I','BH_G17_UPD:I','*:S').splitlines()
 return [m for l in lines if (m:=parse_marker(l)) is not None]
def marker():return [v for v in observed() if not v.startswith(('surface=','frame=','touch=','gesture=','sheet_scroll=','gesture_origin=','pointer=','reader_fixture=','reader_mode='))]
def fresh_surface(expected,seconds=5):
 require(foreground({pkg}),'Unexpected foreground')
 old=len(observed());deadline=time.monotonic()+seconds
 while time.monotonic()<deadline:
  v=observed()[old:];surf=[x[8:] for x in v if x.startswith('surface=')]
  if len(surf)>=2 and surf[-2:]==[expected,expected] and foreground({pkg}):return True
  time.sleep(.25)
 raise RuntimeError('Current DOM surface not verified: '+expected)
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
  if scroll:raise RuntimeError('Unverified sheet swipe forbidden')
  time.sleep(.3)
 raise RuntimeError('Visible target absent: '+str(labels or kind))
def tap(item):
 n,b,hit=item;p=n.get('package')
 require(p in {pkg}|docui and foreground({p}),'Action foreground changed')
 require(n.get('clickable')=='true' and n.get('enabled','true')=='true' and bounds(n,viewport())==b,'Action target not wholly visible/enabled/clickable')
 x,y,z,w=hit;adb('shell','input','tap',str((x+z)//2),str((y+w)//2))
def click(label,**kw):tap(find(label,action=True,**kw))
def webview_bounds():
 require(foreground({pkg}),'WebView foreground changed')
 adb('shell','uiautomator','dump',dump);tree=ET.fromstring(adb('shell','cat',dump));view=viewport()
 values={b for n in tree.iter('node') if n.get('package')==pkg and n.get('class')=='android.webkit.WebView' and (b:=bounds(n,view))}
 require(len(values)==1,'Unique exact WebView viewport unavailable');return next(iter(values))
def settings_sheet_bounds():
 require(foreground({pkg}),'Settings foreground changed')
 adb('shell','uiautomator','dump',dump);tree=ET.fromstring(adb('shell','cat',dump));view=viewport()
 values={b for n in tree.iter('node') if n.get('package')==pkg and 'Ajustes' in (n.get('text'),n.get('content-desc')) and n.get('clickable')!='true' and (b:=bounds(n,view)) and b[2]-b[0]>=view[0]*.6 and b[3]-b[1]>=view[1]*.4}
 require(len(values)==1,'Exact current sheet bounds unavailable');return next(iter(values))
def measured_settings_scroll():
 from strict_touch import latest_gesture,approved_gesture,scroll_progress,parse_gesture,verified_swipe_origin
 fresh_surface('settings');wv=webview_bounds();sheet=settings_sheet_bounds();view=viewport();pid=adb('shell','pidof',pkg);require(re.fullmatch(r'[1-9][0-9]*',pid),'Own PID missing')
 old=len(observed());deadline=time.monotonic()+5;gesture=None
 while time.monotonic()<deadline:
  pair=latest_gesture(observed()[old:]);gesture=approved_gesture(pair,wv,sheet,view)
  if gesture:break
  time.sleep(.2)
 require(gesture is not None,'No exact safe settings gesture; refused swipe')
 require(settings_sheet_bounds()==sheet and webview_bounds()==wv and foreground({pkg}) and adb('shell','pidof',pkg)==pid,'Sheet/viewport/foreground changed')
 pair=latest_gesture(observed()[old:]);require(approved_gesture(pair,wv,sheet,view)==gesture,'Gesture witness changed');expected=parse_gesture(pair[-1]);expected_css=(expected[2],expected[3])
 x,y1,y2,scroll_top=gesture;before=len(observed());adb('shell','input','swipe',str(x),str(y1),str(x),str(y2),'500')
 deadline=time.monotonic()+7
 while time.monotonic()<deadline:
  v=observed()[before:];actions=[e for e in v if e.startswith('pointer=')]
  origins=[e for e in v if e.startswith('gesture_origin=')];report['gesture_evidence']={'origins':origins[:4],'pointer_aliases':actions[:4],'progress':scroll_progress(v,scroll_top)}
  if origins or actions:
   if origins and actions:require(verified_swipe_origin(origins,actions,expected_css),'Actual swipe origin not exact safe sheet; no alternative')
  if verified_swipe_origin(origins,actions,expected_css) and scroll_progress(v,scroll_top) and foreground({pkg}) and adb('shell','pidof',pkg)==pid:return
  time.sleep(.25)
 raise RuntimeError('Settings swipe had no witnessed progress')
def guarded_click(label,surface,alias,seconds=8):
 from strict_touch import approved_point,latest_pair
 fresh_surface(surface)
 # No scroll fallback: absence is a failed/NOT_RUN witness, not permission to blind tap.
 item=find(label,action=True,seconds=seconds);n,b,hit=item;wv=webview_bounds()
 pid=adb('shell','pidof',pkg);require(re.fullmatch(r'[1-9][0-9]*',pid),'Own PID missing')
 old=len(observed());deadline=time.monotonic()+5
 candidate=None
 while time.monotonic()<deadline:
  tail=observed()[old:];samples=latest_pair(tail,surface,alias)
  surfaces=[v[8:] for v in tail if v.startswith('surface=')]
  if surfaces and surfaces[-1]!=surface:raise RuntimeError('DOM panel changed before action')
  if samples:
   candidate=approved_point(*samples,surface,alias,wv,hit,viewport())
   if candidate:break
  time.sleep(.2)
 require(candidate is not None,'No stable unobscured exact DOM/AX hit; refused tap')
 current=find(label,action=True,seconds=3);require(current[1:]==item[1:],'AX target moved before actual action')
 latest=observed()[old:];last_surface=[v[8:] for v in latest if v.startswith('surface=')]
 last_samples=latest_pair(latest,surface,alias)
 require(last_samples and last_surface[-1:]==[surface] and approved_point(*last_samples,surface,alias,wv,current[2],viewport())==candidate,'DOM witness changed before actual action')
 require(foreground({pkg}) and adb('shell','pidof',pkg)==pid,'Foreground/PID changed')
 before=len(observed());adb('shell','input','tap',*[str(c) for c in candidate])
 deadline=time.monotonic()+4
 while time.monotonic()<deadline:
  actions=[v for v in observed()[before:] if v.startswith('pointer=')]
  if actions:
   require(actions==['pointer='+alias],'Actual pointer alias mismatch; no alternate action')
   return
  time.sleep(.2)
 raise RuntimeError('Trusted actual pointer alias absent')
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
  file=pathlib.Path(a.report).parent/('failure-'+a.arm+'-'+a.scenario+'-'+a.constraint+'-'+a.update_mode+'-'+key+'.png')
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
def verify_room(seconds=8):
 require(foreground({pkg}),'Unexpected foreground; refuse navigation')
 # All three room controls must be actionable, not just stale displayed text.
 fresh_surface('room',seconds=max(5,seconds))
 for label in ('Sala','Biblioteca','Ajustes'):find(label,seconds=seconds,action=True)
def room():
 # Never treat visible background/dock accessibility nodes as proof of the room.
 try:verify_room(5);return
 except RuntimeError:pass
 require(foreground({pkg}),'Unexpected foreground; refuse close')
 old=len(observed());deadline=time.monotonic()+6
 while time.monotonic()<deadline:
  v=[x[8:] for x in observed()[old:] if x.startswith('surface=')]
  if len(v)>=2 and v[-1]==v[-2]:
   current=v[-1]
   if current=='room':verify_room(5);return
   if current in ('settings','reader','library','updates'):
    guarded_click('Cerrar',current,'close');verify_room(5);return
   break
  time.sleep(.25)
 raise RuntimeError('Room not verified; no alternate navigation')
def restart_room(reason):
 # Only exact current lab package and known own PID; preserve synthetic state.
 require(foreground({pkg}),'Unexpected foreground; refuse scoped restart')
 old=adb('shell','pidof',pkg);require(recovery_allowed(pkg,pkg,old),'No own stable PID')
 prior=snapshot_markers(marker())
 require(foreground({pkg}),'Foreground changed before scoped restart')
 adb('shell','am','force-stop',pkg)
 require(adb('shell','pidof '+pkg+' || true')=='','Old PID survived')
 adb('shell','am','start','-W','-n',component,'--es','g12_constraint',a.constraint,'--es','g12_update',a.update_mode)
 new=adb('shell','pidof',pkg);require(verified_new_pid(old,new),'Fresh PID unverified')
 verify_room(35)
 report.setdefault('recovery',[]).append({'reason':reason,'new_pid_verified':True,'retained_state':True,'prior_process_events':prior})
def prepare_independent(label,previous_ok):
 try:
  if previous_ok:
   try:room()
   except RuntimeError:restart_room(label+'_close_failed')
  else:restart_room(label+'_previous_action_failed')
  return True
 except Exception as ex:
  report['steps'][label]='NOT_RUN: independent room recovery failed'
  report.setdefault('recovery',[]).append({'reason':label,'result':'FAIL: '+str(ex)[:120]})
  return False
def open_library():
 room();before=len(marker());guarded_click('Biblioteca','room','library');wait_mark(lambda v:'panel=library'in v,before,15);click('Luna del librero')
def open_settings(require_music=True):
 room();before=len(marker());guarded_click('Ajustes','room','settings')
 wait_mark(lambda v:'panel=settings'in v,before,12)
 fresh_surface('settings')
 if require_music:find('Música de fondo',seconds=12,action=True)
def settings():
 open_settings()
 before=len(marker());guarded_click('Música de fondo','settings','music')
 wait_mark(lambda v:'music_toggle=false'in v and 'gain=0.0'in v[v.index('music_toggle=false')+1:],before,12)
 before=len(marker());guarded_click('Música de fondo','settings','music')
 wait_mark(lambda v:'music_toggle=true'in v and any(x.startswith('gain=') and float(x[5:])>.05 for x in v[v.index('music_toggle=true')+1:]),before,12)
 try:report['steps']['music_track']=select_track()
 except RuntimeError as e:report['steps']['music_track']='NOT_RUN: '+str(e)[:100]
 return 'PASS: actual UI mute/unmute and ordered native applied gains; track result separate, acoustic NOT_RUN'
def select_track():
 before=len(marker());guarded_click('Tema musical','settings','track')
 require(foreground({pkg}),'Native selector foreground mismatch')
 adb('shell','uiautomator','dump',dump);tree=ET.fromstring(adb('shell','cat',dump));parents={c:p for p in tree.iter() for c in p};view=viewport();rows=[]
 for node in tree.iter('node'):
  if node.get('package')!=pkg or node.get('class')!='android.widget.CheckedTextView' or node.get('text')!='The Snow Queen' or node.get('enabled')!='true' or node.get('checkable')!='true':continue
  b=bounds(node,view);parent=parents.get(node)
  while parent is not None and parent.get('class')!='android.widget.ListView':parent=parents.get(parent)
  if parent is None or parent.get('package')!=pkg:continue
  pb=bounds(parent,view)
  if b and pb and hit_intersection(b,pb)==b:rows.append(b)
 require(len(rows)==1,'No unique checkable native selector row in actual list popup')
 require(foreground({pkg}),'Popup foreground changed');x,y,z,w=rows[0];adb('shell','input','tap',str((x+z)//2),str((y+w)//2))
 wait_mark(lambda v:'music_track=snow'in v and 'music_open=snow'in v and 'music_started=snow'in v,before,18)
 return 'PASS: actual unique native selector row and MediaPlayer start (no acoustic claim)'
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
 # Actual receipt+visible exact title can prove a local substep independently.
 # Strict native provider/name proof is still a separate mandatory import oracle.
 wait_mark(lambda v:'local_files=1' in v and 'local_receipt imported=1 failed=0 duplicate=0 cancelled=0' in v,before,30)
 try:find('1 nuevo(s)',seconds=3);receipt='visible and app status marker'
 except RuntimeError:receipt='actual app status marker; transient visible receipt not captured'
 find('Abrir ficha de g12-integrated-synthetic',seconds=45,action=True)
 report['local_visible_receipt']={'imported':1,'failed':0,'duplicates':0,'cancelled':0,'exact_shelf_title':True,'status':receipt}
 wait_mark(lambda v:'saf_result=exact_fixture' in v and any(x.startswith('saf_provider=verified_system_') for x in v),before,15)
 return 'PASS: exact single SAF fixture + verified known system provider + actual app receipt and shelf title'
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
 click('Leer');fresh_surface('reader',seconds=15)
 visual='NOT_RUN';old=len(observed());deadline=time.monotonic()+10
 while time.monotonic()<deadline:
  if 'reader_fixture=visible_exact_excerpt' in observed()[old:]:visual='PASS';break
  time.sleep(.25)
 report['steps']['local_read_visual']=visual
 require(visual=='PASS','Exact synthetic rendered excerpt not verified')
 # Actual explicit accessibility action, not an OS checkbox-state inference.
 click('Mantener controles de lectura visibles',seconds=12);start=len(observed());deadline=time.monotonic()+8
 while time.monotonic()<deadline:
  if 'reader_mode=active'in observed()[start:]:break
  time.sleep(.25)
 else:raise RuntimeError('Actual reader accessibility toggle not active')
 find('Página siguiente',seconds=8,action=True);report['steps']['reader_mode']='PASS: actual explicit checkbox action, independent DOM and visible controls; native checked flag separate'
 try:
  find('G12 synthetic reading fixture',substring=True,seconds=12);find('The original synthetic book has three short paragraphs.',substring=True,seconds=12);report['steps']['local_read_ax']='PASS'
 except RuntimeError:report['steps']['local_read_ax']='FAIL: expected synthetic native AX text fragment absent'
 return 'PASS: exact rendered excerpt and actual accessibility controls; AX result separate'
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
def connect_catalog():
 open_library();prompt_start=len(marker());click('Importar desde Drive')
 find('Conectar biblioteca original')
 wait_mark(lambda v:'drive_prompt=SHOWN'in v,prompt_start,8)
 field=find([],kind='EditText',action=True);require(field[0].get('password')=='true','Expected exact password field');tap(field)
 # Do not send keystrokes while IME/layout is still opening. Require exact focused password twice.
 for _ in range(2):
  find('Conectar biblioteca original',seconds=5);focused=find([],kind='EditText',action=True,seconds=5)
  require(focused[0].get('password')=='true' and focused[0].get('focused')=='true' and foreground({pkg}),'Synthetic field focus not verified before typing')
  time.sleep(.25)
 input_start=len(marker());adb('shell','input','text','G12-synthetic-only')
 # Native finite observer proves exact fixture input, not masked AX or string length inference.
 wait_mark(lambda v:'drive_field=EXACT'in v and [x for x in v if x.startswith('drive_field=')][-1:] == ['drive_field=EXACT'],input_start,8)
 # Re-read focused input and positive action after keyboard/layout change; no password text output.
 find('Conectar biblioteca original',seconds=5);current=find([],kind='EditText',action=True,seconds=5)
 require(current[0].get('password')=='true' and current[0].get('focused')=='true','Post-keyboard focused password field missing')
 positive=find('Conectar',action=True,seconds=5);require([m for m in marker()[input_start:] if m.startswith('drive_field=')][-1:]==['drive_field=EXACT'],'Actual fixture input no longer exact; no submit');before=len(marker());tap(positive)
 wait_mark(lambda v:'drive_prompt=POSITIVE'in v,before,8)
 wait_mark(lambda v:'drive_fixture=login_ok'in v and 'drive_event=connected'in v,before,20)
 wait_mark(lambda v:all(k in v for k in ('drive_fixture=catalog_root','drive_fixture=catalog_cursor','drive_fixture=catalog_folder','drive_event=catalogV2','catalog_native=root_first 1 0 true owner=current','catalog_native=root_next 0 0 false owner=current','catalog_native=folder 0 5 false owner=current','catalog_ui=root_first 1 0 true owner=current','catalog_ui=root_next 0 0 false owner=current','catalog_ui=folder 0 5 false owner=current')),before,30)
 find('Abrir colección G12 Coleccion sintetica',seconds=12,action=True)
 click('Abrir colección G12 Coleccion sintetica')
 require(disabled('Seleccionar G12 No compatible'),'Incompatible fixture selectable')
def drive():
 connect_catalog();before=len(marker());click('Seleccionar G12 Comic sintetico');click('Descargar seleccionados');wait_mark(lambda v:'drive_range=good'in v and 'drive_event=importReady'in v,before,60)
 find(['1 guardado(s) sin conexión','1 guardado sin conexión'],substring=True,seconds=60)
 try:click('Cerrar catálogo Drive',seconds=4)
 except RuntimeError:pass
 open_ficha('Abrir ficha de G12 Comic sintetico','G12%sComic%ssintetico');click('Leer')
 find('Página 1 / 2');click('Página siguiente');find('Página 2 / 2')
def disabled(label,seconds=8):
 deadline=time.monotonic()+seconds
 while time.monotonic()<deadline:
  require(foreground({pkg}),'Unexpected foreground');adb('shell','uiautomator','dump',dump);tree=ET.fromstring(adb('shell','cat',dump));view=viewport()
  nodes=[n for n in tree.iter('node') if n.get('package')==pkg and label in (n.get('text'),n.get('content-desc')) and bounds(n,view)]
  if len(nodes)==1:return nodes[0].get('enabled')=='false'
  time.sleep(.2)
 return False
def no_transfer(before,seconds=2):
 end=time.monotonic()+seconds
 while time.monotonic()<end:
  require(not any(m.startswith('drive_range=') or m=='drive_event=importReady' for m in marker()[before:]),'Unexpected transfer after refused/cancelled consent');time.sleep(.25)
def drive_constraints():
 connect_catalog();report['steps']['local_exclusion']='PASS' if disabled('Ya descargado G12 Comic sintetico') else 'FAIL: retained downloaded item exclusion unverified'
 target='Seleccionar G12 Segundo comic' if a.constraint=='other' else 'Seleccionar G12 Rango invalido'
 click(target);before=len(marker())
 if a.constraint=='offline':
  require(disabled('Descargar seleccionados'),'Offline download enabled');find('Sin conexión.',seconds=8);no_transfer(before);return 'PASS: fixture offline UI refusal, no transfer'
 if a.constraint=='low_space':
  require(disabled('Descargar seleccionados'),'Low-space download enabled');find('Espacio local insuficiente.',seconds=8);no_transfer(before);return 'PASS: fixture low-space UI refusal, no transfer'
 require(a.constraint=='other','Wrong constraint scenario')
 click('Solo Wi-Fi');require(disabled('Descargar seleccionados'),'WiFi-only mobile download enabled');no_transfer(before);click('Solo Wi-Fi')
 click('Descargar seleccionados');find('Usar datos móviles');click('Cancelar');no_transfer(before)
 click('Descargar seleccionados');find('Usar datos móviles');click('Descargar con datos móviles')
 wait_mark(lambda v:'drive_range=good2'in v and 'drive_event=importReady'in v,before,60)
 require(not any(m in ('drive_range=good','drive_range=bad','drive_range=slow') for m in marker()[before:]),'Transfer escaped selected fixture scope')
 find(['1 guardado(s) sin conexión','1 guardado sin conexión'],substring=True,seconds=60)
 return 'PASS: WiFi-only refused, mobile cancel no transfer, explicit selected-only mobile fixture transfer'
def drive_bad_range():
 connect_catalog();before=len(marker());click('Seleccionar G12 Rango invalido');click('Descargar seleccionados')
 wait_mark(lambda v:'drive_range=bad'in v and 'drive_event=error'in v,before,60)
 require('drive_event=importReady' not in marker()[before:],'Malformed range exposed import');return 'PASS: malformed range fails closed'
def drive_cancel():
 connect_catalog();before=len(marker());click('Seleccionar G12 Cancelacion');click('Descargar seleccionados')
 wait_mark(lambda v:'drive_range=slow'in v,before,20);click('Cancelar importación',seconds=5)
 time.sleep(3);require('drive_event=importReady' not in marker()[before:],'Cancelled operation exposed import');return 'PASS: actual slow fixture cancel, no import grant observed (full late completion separate)'
def update_open():
 open_settings(require_music=False);before=len(marker());measured_settings_scroll();guarded_click('Actualizaciones','settings','updates');wait_mark(lambda v:'update_ui=open'in v and 'panel=updates'in v,before,12)
def update_link():
 before=len(marker());click('Vincular');wait_mark(lambda v:'update_ui=link'in v and 'update_native=link'in v,before,12)
 find('Vincular actualizaciones')
 field=find([],kind='EditText',action=True);require(field[0].get('password')=='true','Expected updater password');tap(field)
 for _ in range(2):
  focused=find([],kind='EditText',action=True,seconds=5);require(focused[0].get('password')=='true' and focused[0].get('focused')=='true' and foreground({pkg}),'Updater field focus unverified');time.sleep(.25)
 start=len(marker());adb('shell','input','text','G12-fixture-only');wait_mark(lambda v:[x for x in v if x.startswith('update_field=')][-1:]==['update_field=EXACT'],start,8)
 positive=find('Vincular',action=True,seconds=5);require([x for x in marker()[start:] if x.startswith('update_field=')][-1:]==['update_field=EXACT'],'Updater fixture input not exact');tap(positive)
def update_policy():
 update_open();mode=a.update_mode;before=len(marker())
 # The app's own panel exposes either actual link or check; no direct native command.
 try:find('Vincular',seconds=3,action=True);linked=False
 except RuntimeError:linked=True
 if not linked:update_link()
 else:click('Buscar',seconds=8)
 if mode=='AUTH_DENIED':
  wait_mark(lambda v:'update=unlinked'in v,before,20);return 'PASS: fixture authorization denial unlinks actual updater'
 if mode=='BAD_METADATA':
  wait_mark(lambda v:'update=error'in v,before,20);require('update=ready' not in marker()[before:],'Bad metadata accepted');return 'PASS: wrong package metadata rejected'
 if mode=='STALE':
  wait_mark(lambda v:'update=current'in v,before,20);return 'PASS: stale fixture treated as current'
 find('Versión 0.1.1');before=len(marker());click('Descargar')
 try:click('Continuar',seconds=3)
 except RuntimeError:pass
 if mode=='BAD_HASH':
  wait_mark(lambda v:'update=error'in v,before,30);require('update=ready' not in marker()[before:],'Bad archive hash accepted');return 'PASS: wrong archive digest rejected'
 if mode=='SLOW':
  wait_mark(lambda v:'update=downloading'in v,before,15);click('Cancelar',seconds=5);wait_mark(lambda v:'update=available'in v,before,20);require('update=ready' not in marker()[before:],'Cancelled update accepted');return 'PASS: actual updater cancellation'
 require(mode=='GOOD','Unexpected update fixture')
 find(['Descarga verificada','Instalar'],substring=True,seconds=40);wait_mark(lambda v:'update=ready'in v,before,20)
 require('update=installing' not in marker(),'Unexpected installer state');return 'PASS: metadata-only verified archive ready; installation NOT_RUN' 
try:
 require(a.serial.startswith('emulator-') and adb('shell','getprop','ro.kernel.qemu')=='1','Refuse non-AVD')
 require(adb('emu','avd','name').splitlines()[0].strip()==a.avd_name,'Wrong AVD')
 props={k:adb('shell','getprop',k) for k in ['ro.build.type','ro.debuggable','ro.build.version.sdk','sys.boot_completed']}
 require(accounts_empty(),'No-account preflight not verified')
 report['accounts']='zero verified (sanitized count only)'
 known=provider_preflight_outputs({n:adb('shell','pm','list','packages','-s',n) for n in KNOWN_SYSTEM_PACKAGES})
 require(any(known[n] for n in KNOWN_SYSTEM_PACKAGES[:2]) and any(known[n] for n in KNOWN_SYSTEM_PACKAGES[2:]),'Known system DocumentsUI/provider package preflight unavailable')
 report['known_system_provider_packages']=known
 require(props=={'ro.build.type':'user','ro.debuggable':'0','ro.build.version.sdk':'35','sys.boot_completed':'1'},'Unexpected runtime');report['properties']=props
 require(sha256(a.apk)==sha and sha256(a.fixture)==fixture_sha,'Fixture/APK hash mismatch')
 perms=subprocess.check_output([a.aapt2,'dump','permissions',a.apk],text=True).strip().splitlines()
 require(perms==['package: '+pkg]+["uses-permission: name='android.permission."+q+"'" for q in ['ACCESS_NETWORK_STATE','FOREGROUND_SERVICE','FOREGROUND_SERVICE_MEDIA_PLAYBACK']],'Unexpected permissions')
 sig=subprocess.check_output([a.apksigner,'verify','--verbose','--print-certs',a.apk],text=True)
 require('Signer #1 certificate SHA-256 digest: '+signer in sig,'Signer mismatch')
 retained='package:'+pkg in adb('shell','pm','list','packages',pkg).splitlines()
 require((a.scenario=='primary')!=retained,'Current scenario package lineage mismatch')
 if retained:
  paths=adb('shell','pm','path',pkg).splitlines();require(len(paths)==1 and paths[0].startswith('package:') and re.fullmatch(r'/data/app/[^ ]+/base\.apk',paths[0][8:]),'Exact installed APK path unavailable')
  require(adb('shell','sha256sum',paths[0][8:]).split()[0]==sha,'Installed APK identity mismatch')
  adb('shell','am','force-stop',pkg);require(not adb('shell','pidof '+pkg+' || true'),'Old lab PID survived')
 report['radio']={k:adb('shell','settings','get','global',k) for k in ['airplane_mode_on','wifi_on','mobile_data']}
 radio=report['radio']=={'airplane_mode_on':'1','wifi_on':'0','mobile_data':'0'}
 require(report['radio']['airplane_mode_on']=='1' and report['radio']['wifi_on']=='0','Require pre-isolated AVD; do not modify radios')
 # Existing known fixture from previous arm may be used only if exact digest, never overwrite.
 existing=adb('shell','if [ -e '+remote+' ]; then sha256sum '+remote+'; else echo ABSENT; fi')
 if existing=='ABSENT':adb('push',a.fixture,remote);report['fixture_created']=True
 else:require(existing.split()[0]==fixture_sha,'Refuse existing other file')
 require(adb('shell','sha256sum',remote).split()[0]==fixture_sha,'Remote fixture SHA mismatch')
 if not retained:adb('install',a.apk,timeout=90)
 report['runtime']='RUN';adb('shell','am','start','-W','-n',component,'--es','g12_constraint',a.constraint,'--es','g12_update',a.update_mode)
 step('cold_room',lambda:verify_room(60),critical=True)
 step('default_gain',lambda:wait_mark(lambda v:any(x.startswith('gain=') and float(x[5:])>0 for x in v),seconds=15))
 if a.scenario=='constraints':
  require(a.constraint!='wifi','Wrong constraint scenario');step('constraint_policy',drive_constraints)
 elif a.scenario=='update':
  step('update_policy',update_policy)
 else:
  require(a.constraint=='wifi' and a.update_mode=='GOOD','Wrong primary fixture');music_ok=step('music_settings',settings)
  if 'music_track' not in report['steps']:report['steps']['music_track']='NOT_RUN: settings prerequisite failed; prior nonclickable option retained'
  local_ok=False;read_ok=False
  if prepare_independent('local_import',music_ok):local_ok=step('local_import',lambda:(open_library(),local_import()))
  if local_ok or report.get('local_visible_receipt'):
   # If strict native observer failed, preserve that FAIL and independently test genuine visible book.
   if local_ok:read_ok=step('local_read',open_local)
   elif prepare_independent('local_read',False):read_ok=step('local_read',lambda:(open_library(),open_local()))
   if read_ok:step('reader_tts_gain',speech)
   else:report['steps']['reader_tts_gain']='NOT_RUN: reader prerequisite failed'
  else:
   report['steps']['local_read']='NOT_RUN: no actual receipt+exact visible shelf witness'
   report['steps']['reader_tts_gain']='NOT_RUN: local read prerequisite failed'
  drive_ok=False
  if prepare_independent('drive_cbz_read',read_ok):drive_ok=step('drive_cbz_read',drive)
  report['steps']['update_ready']='NOT_RUN: dedicated current-candidate updater scenario'
  def cold():
   restart_room('cold_persistence_requested');open_library()
   if report.get('local_visible_receipt'):find('Abrir ficha de g12-integrated-synthetic',seconds=20,action=True)
   open_ficha('Abrir ficha de G12 Comic sintetico','G12%sComic%ssintetico');click('Leer');find('Página 2 / 2')
  if drive_ok and foreground({pkg}):step('cold_persistence',cold)
  else:report['steps']['cold_persistence']='NOT_RUN: Drive CBZ prerequisite/foreground not verified'
  if prepare_independent('drive_bad_range',False):step('drive_bad_range',drive_bad_range)
  if prepare_independent('drive_cancel',False):step('drive_cancel',drive_cancel)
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
required={'primary':('cold_room','default_gain','music_settings','music_track','local_import','local_read_visual','local_read_ax','reader_mode','reader_tts_gain','drive_cbz_read','cold_persistence','drive_bad_range','drive_cancel'),'constraints':('cold_room','local_exclusion','constraint_policy'),'update':('cold_room','update_policy')}[a.scenario]
if 'stop'in report or any(str(x).startswith('FAIL') for x in report['steps'].values()) or any(not str(report['steps'].get(k,'NOT_RUN')).startswith('PASS') for k in required):raise SystemExit(1)
