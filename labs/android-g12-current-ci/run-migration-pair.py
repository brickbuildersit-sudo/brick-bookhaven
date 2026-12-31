#!/usr/bin/env python3
"""One exact G12 A->B migration smoke. UI evidence only, no private assets, network or production package."""
import argparse, hashlib, json, os, pathlib, re, subprocess, time, uuid, zipfile, xml.etree.ElementTree as ET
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
p.add_argument('--multi-format',action='store_true')
p.add_argument('--final-full-swipe',action='store_true')
p.add_argument('--preferences',action='store_true')
p.add_argument('--cbr-derived',choices=('rar4','rar5'))
p.add_argument('--cbr-original',action='store_true')
p.add_argument('--cbr-provider')
a=p.parse_args()
if a.cbr_provider and not a.cbr_original:p.error('Synthetic provider requires original CBR profile')
if a.cbr_original and (a.multi_format or a.preferences or a.cbr_derived or a.final_full_swipe):p.error('Original CBR is a standalone focused profile')
if a.multi_format and (a.preferences or a.cbr_derived):p.error('Four-format profile cannot combine focused modes')
if a.final_full_swipe and not a.multi_format:p.error('Final full swipe requires four-format profile')
report={'scope':'Actual exact synthetic A->B '+('four-format library case' if a.multi_format else 'focused offline preferences + legacy DERIVED CBR '+a.cbr_derived if a.preferences and a.cbr_derived else 'legacy DERIVED CBR '+a.cbr_derived if a.cbr_derived else 'focused offline preferences and Drive prompt cancel' if a.preferences else 'local TXT smoke')+'; not full migration or release certification','runtime':'NOT_RUN','steps':{}}
if a.cbr_original:report['scope']='Fresh ORIGINAL RAR4 B only, pinned JNI, no A installation or legacy migration/release certification'+('; real SAF selection from separate synthetic provider Recents' if a.cbr_provider else '')
report_file=pathlib.Path(a.report)
partial_file=report_file.with_name(report_file.stem+'.partial.json')
started=time.monotonic()
deadline_epoch=os.environ.get('BH_MIGRATION_DEADLINE_EPOCH')
# CI sets this before checkout/build/boot. Local synthetic invocations are bounded too.
if os.environ.get('GITHUB_ACTIONS')=='true' and not deadline_epoch:raise SystemExit('Missing CI deadline')
deadline=started+max(0,float(deadline_epoch)-time.time()) if deadline_epoch else started+1800
observation_deadline=None
phase='preflight'
class DeadlineExceeded(BaseException):pass
class CheckpointFailure(BaseException):pass
def remaining_timeout(timeout):
 remaining=deadline-time.monotonic()
 if remaining<=0:raise DeadlineExceeded()
 if observation_deadline is not None:
  remaining=min(remaining,observation_deadline-time.monotonic())
  if remaining<=0:raise subprocess.TimeoutExpired('AX_OBSERVATION',timeout)
 return min(timeout,remaining)
def atomic_report(file,payload):
 file.parent.mkdir(parents=True,exist_ok=True)
 temporary=file.with_name(file.name+'.'+uuid.uuid4().hex+'.tmp')
 try:
  with temporary.open('x',encoding='utf8') as stream:
   json.dump(payload,stream,indent=2,ensure_ascii=False);stream.flush();os.fsync(stream.fileno())
  os.replace(temporary,file)
 finally:
  if temporary.exists():temporary.unlink()
def checkpoint(event):
 # Only program-defined stage/mark/status aliases; never raw AX/ADB content.
 elapsed=round(time.monotonic()-started,2)
 payload={**report,'status':'RUNNING_PARTIAL','phase':phase,'elapsed_seconds':elapsed,'last_event':event}
 try:atomic_report(partial_file,payload)
 except OSError:raise CheckpointFailure()
 print(json.dumps({'phase':phase,'elapsed_seconds':elapsed,'event':event,'verified_steps':sum(v=='PASS' for v in report['steps'].values())}),flush=True)
def begin_phase(value):
 global phase
 phase=value
 checkpoint('PHASE_BEGIN')
def receipt(bucket,key,value):
 report.setdefault(bucket,{})[key]=value
 checkpoint('RECEIPT_'+bucket)
def set_step(key,value):
 report['steps'][key]=value
 checkpoint('STEP_'+key)

def req(v,msg):
 if not v:raise RuntimeError(msg)
def bounded_output(args,timeout,**kwargs):
 try:return subprocess.check_output(args,timeout=remaining_timeout(timeout),**kwargs)
 except subprocess.TimeoutExpired:
  if time.monotonic()>=deadline:raise DeadlineExceeded()
  raise
def command(*args,timeout=45):
 return bounded_output(args,timeout,text=True,stderr=subprocess.STDOUT).strip()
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
def dump_ack_error(status):
 text=status.casefold()
 if 'could not get idle state' in text:return 'AX_IDLE_NOT_REACHED'
 if 'null root node' in text or 'could not get root node' in text:return 'AX_ROOT_UNAVAILABLE'
 return 'FRESH_DUMP_NOT_CONFIRMED'
DUMP_ACK_ERRORS={'AX_IDLE_NOT_REACHED','AX_ROOT_UNAVAILABLE','FRESH_DUMP_NOT_CONFIRMED'}
def nodes(pkgs,compressed=False):
 global observation_deadline
 # Bound a complete observation (including foreground/path/cat), not each
 # subprocess independently. Cleanup has its own bounded overall guard.
 observation_deadline=time.monotonic()+30
 try:return fresh_nodes(pkgs,compressed)
 finally:observation_deadline=None
def fresh_nodes(pkgs,compressed=False):
 global observation_deadline
 if not foreground(pkgs):raise WitnessError('FOREGROUND_NOT_VERIFIED')
 dump='/sdcard/g12-migration-'+uuid.uuid4().hex+'.xml'
 # Existing G13/G14 approach: fresh exclusive XML receipt, never stale AX.
 if adb('shell','test -e '+dump+' && echo PRESENT || true')!='':raise WitnessError('FRESH_DUMP_PATH_EXISTS')
 try:
  status=adb('shell','uiautomator','dump',*(['--compressed'] if compressed else []),dump,timeout=20)
  if 'dumped to' not in status:raise WitnessError(dump_ack_error(status))
  if not foreground(pkgs):raise WitnessError('FOREGROUND_CHANGED')
  x=ET.fromstring(adb('shell','cat',dump,timeout=10))
  if not foreground(pkgs):raise WitnessError('FOREGROUND_CHANGED')
  return list(x.iter('node'))
 finally:
  observation_deadline=None
  try:adb('shell','rm','-f',dump,timeout=8)
  except subprocess.SubprocessError:raise WitnessError('FRESH_DUMP_CLEANUP_UNVERIFIED')
def collection_modal_scope(ns,view):
 labels={'Mover a colección','Cancelar','Mover libro'}
 seen={n.get(k,'').strip() for n in ns if n.get('package')==P and n.get('visible-to-user','').casefold()!='false' and valid_bounds(n.get('bounds',''),view) for k in ('text','content-desc')}
 return labels<=seen
def candidate(labels,pkgs,action=True,compressed=False,modal=False):
 ns=nodes(pkgs,compressed=compressed);view=viewport()
 return candidate_from_snapshot(labels,pkgs,action,ns,view,modal)
def candidate_from_snapshot(labels,pkgs,action,ns,view,modal=False):
 labels={x.casefold() for x in labels}
 parents={c:n for n in ns for c in n};found={};exact=0
 if modal and (pkgs!={P} or not collection_modal_scope(ns,view)):raise WitnessError('COLLECTION_MODAL_SCOPE_UNVERIFIED')
 for n in ns:
  if n.get('package') not in pkgs or n.get('visible-to-user','').strip().casefold()=='false':continue
  if not ({n.get('text','').strip().casefold(),n.get('content-desc','').strip().casefold()}&labels):continue
  exact+=1
  if n.get('enabled','true')!='true':continue
  b=valid_bounds(n.get('bounds',''),view);target=n
  if not b:continue
  if action:
   while target is not None and target.get('clickable')!='true':target=parents.get(target)
   if target is None or target.get('package')!=n.get('package') or target.get('enabled')!='true' or target.get('visible-to-user','').strip().casefold()=='false':continue
   t=valid_bounds(target.get('bounds',''),view)
   if not t:continue
   b=hit_intersection(b,t)
   if not b:continue
  found[(target.get('package'),b)]=b
 if len(found)!=1:raise WitnessError('AMBIGUOUS_TARGET' if found else 'EXACT_LABEL_NOT_ACTIONABLE_OR_VISIBLE' if exact else 'EXACT_LABEL_ABSENT')
 return next(iter(found))
def find(labels,pkgs={P},action=True,seconds=30,compressed=False,modal=False):
 if isinstance(labels,str):labels=[labels]
 until=time.monotonic()+seconds;counts={}
 while time.monotonic()<until:
  try:return candidate(labels,pkgs,action,compressed=compressed,modal=modal)
  except WitnessError as ex:reason=str(ex)
  except ET.ParseError:reason='AX_PARSE_FAILED'
  except subprocess.TimeoutExpired:reason='OBSERVATION_TIMEOUT'
  except subprocess.SubprocessError:reason='ADB_OBSERVATION_FAILED'
  except RuntimeError:reason='OTHER_WITNESS_FAILED'
  counts[reason]=counts.get(reason,0)+1;time.sleep(.5)
 raise LookupFailure(labels,action,counts)
def grouped_snapshot(labels,pkgs={P},action=True):
 ns=nodes(pkgs);view=viewport()
 targets=[candidate_from_snapshot([label],pkgs,action,ns,view) for label in labels]
 if len(set(targets))!=len(targets):raise WitnessError('GROUPED_TARGETS_NOT_DISTINCT')
 return targets
def wait_grouped(labels,seconds=35,action=True):
 until=time.monotonic()+seconds;counts={}
 while time.monotonic()<until:
  try:return grouped_snapshot(labels,action=action)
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
 wait_grouped(['Sala','Biblioteca','Ajustes'],seconds=seconds)
 click('Biblioteca');click('Luna del librero')
def app_start():
 out=adb('shell','am','start','-W','-n',COMP)
 req(('Status: ok' in out or 'Complete' in out) and 'Error:' not in out,'Explicit activity launch failed')
 req(re.fullmatch(r'\d+',adb('shell','pidof',P)),'App PID absent')
 if a.cbr_derived=='rar4' and not a.preferences or final_full_swipe():
  values={}
  for key in ('TotalTime','WaitTime'):
   matches=re.findall(r'^'+key+r': ([0-9]+)$',out,re.MULTILINE)
   if len(matches)==1:values[key+'Ms']=int(matches[0])
  receipt('activity_launch_observation',phase,{'status':'POINT_SAMPLE_ONLY' if values else 'NOT_AVAILABLE','scope':'am start -W; not reader p95',**values})
def installed_hash():
 lines=adb('shell','pm','path',P).splitlines();req(len(lines)==1 and re.fullmatch(r'package:/data/app/[^ ]+/base\.apk',lines[0]),'Installed exact APK path unavailable')
 return adb('shell','sha256sum',lines[0][8:]).split()[0]
def mark(k):set_step(k,'PASS')

def canonical_text(value):
 return ' '.join(value.split())
def reader_labels(n):return {canonical_text(n.get(k,'')) for k in ('text','content-desc')}
def frozen_reader_root(ns,view,title):
 # R50.5 local/EPUB text body is an unlabeled div, not the B named region.
 hits=[n for n in ns if n.get('package')==P and ('Lector de '+title) in reader_labels(n)
  and n.get('visible-to-user','').strip().casefold()!='false' and valid_bounds(n.get('bounds',''),view)]
 return hits[0] if len(hits)==1 else None
def frozen_text_receipt(ns,view,title,expected):
 # The original A TXT oracle admitted the full paragraph as an exact label.
 # EPUB may expose heading and prose separately. Require one contiguous exact
 # sequence of visible, own descendants under the uniquely named A reader.
 root=frozen_reader_root(ns,view,title)
 receipt={'status':'FROZEN_READER_ROOT_UNVERIFIED','reader_scope_verified':False}
 if root is None:return None,receipt
 box=valid_bounds(root.get('bounds',''),view)
 receipt={'status':'FROZEN_FULL_EXACT_TEXT_UNVERIFIED','reader_scope_verified':True}
 def collect(n):
  values=reader_labels(n)-{''}
  parts=[p for child in n if child.tag=='node' for p in collect(child)]
  bounds=valid_bounds(n.get('bounds',''),view)
  if n.get('package')!=P or n.get('visible-to-user','').strip().casefold()=='false':
   return [(None,None)]
  if len(values)>1:return [(None,None)]
  if not values:return parts
  value=next(iter(values))
  if not bounds or hit_intersection(bounds,box)!=bounds:return [(None,None)]
  if parts:
   if all(p[0] is not None for p in parts) and value==canonical_text(' '.join(p[0] for p in parts)):
    return [(value,bounds)]
   return [(None,None),*parts,(None,None)]
  return [(value,bounds)]
 parts=[p for child in root if child.tag=='node' for p in collect(child)]
 expected=canonical_text(expected);matches=[]
 for start,(part,bounds) in enumerate(parts):
  if part is None:continue
  joined='';rects=[]
  for value,rect in parts[start:]:
   if value is None:break
   joined=canonical_text(joined+' '+value);rects.append(rect)
   if joined==expected:
    matches.append(rects);break
   if not expected.startswith(joined+' '):break
 receipt.update(expected_paragraph_sha256=hashlib.sha256(expected.encode()).hexdigest(),exact_matches=len(matches))
 if len(matches)!=1:return None,receipt
 rectangle=matches[0][0]
 return rectangle,{**receipt,'status':'PASS_FROZEN_EXACT_TEXT','visible_sha256':hashlib.sha256(expected.encode()).hexdigest()}
def exact_reader_region(ns,view,title='g12-h2-new'):
 def labels(n):return reader_labels(n)
 roots=[n for n in ns if n.get('package')==P and ('Lector de '+title) in labels(n) and valid_bounds(n.get('bounds',''),view)]
 regions=[n for n in ns if n.get('package')==P and 'Texto del libro' in labels(n) and valid_bounds(n.get('bounds',''),view)]
 receipt={'reader_roots':len(roots),'reader_regions':len(regions)}
 if (len(roots)!=1 or len(regions)!=1 or roots[0] is regions[0] or regions[0] not in list(roots[0].iter('node')) or
     roots[0].get('visible-to-user','').strip().casefold()=='false' or regions[0].get('visible-to-user','').strip().casefold()=='false'):
  return None,{**receipt,'status':'EXACT_READER_REGION_UNVERIFIED','reader_scope_verified':False}
 return regions[0],{**receipt,'reader_scope_verified':True}
def reader_text_receipt(ns,view,expected,fixture,title='g12-h2-new'):
 # G13 ordered AX descendants or exact Android aggregate reader text.
 region,receipt=exact_reader_region(ns,view,title)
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
def capture_reader_failure(prefix,title='g12-h2-new',arm='candidate',graphic=None,base_expected=None):
 # Disposable GHA synthetic CI only, exact installed B and zero accounts,
 # no raw AX or logs. Never capture a local/personal device.
 if __import__('os').environ.get('GITHUB_ACTIONS')!='true' or a.avd_name!='BookHavenLabCI35' or report['steps'].get('preflight')!='PASS':return {'status':'NOT_RUN'}
 try:
  counts=adb('shell',"dumpsys account | grep -E '^ *Accounts: [0-9]+$'").splitlines()
  req(counts and all(re.fullmatch(r'\s*Accounts: 0',x) for x in counts),'Account preflight changed')
  req(arm in ('base','candidate'),'Invalid synthetic arm')
  expected_apk=A['apk_sha256'] if arm=='base' else B['apk_sha256']
  req(sha(a.fixture)==HASH and installed_hash()==expected_apk,'Synthetic fixture/APK changed')
  if a.multi_format or a.cbr_derived or a.cbr_original:verify_multi_fixture_pins()
  if a.cbr_original:
   verify_prompt_isolation('candidate');verify_original_fixture_location()
  req(adb('shell','settings','get','global','airplane_mode_on')=='1' and adb('shell','settings','get','global','wifi_on')=='0','Isolation changed')
  pid=adb('shell','pidof',P);req(re.fullmatch(r'\d+',pid) and foreground({P}),'Own foreground/PID unverified')
  def scope_verified():
   if graphic:return graphic_scope(nodes({P}),viewport(),graphic[0],graphic[1])
   if arm=='base':
    if base_expected is None:return False
    rect,scope=frozen_text_receipt(nodes({P}),viewport(),title,base_expected)
    return rect is not None and scope['status']=='PASS_FROZEN_EXACT_TEXT'
   region,scope=exact_reader_region(nodes({P}),viewport(),title);return region is not None and scope['reader_scope_verified']
  req(scope_verified(),'Reader scope not verified before capture')
  png=bounded_output([a.adb,'-P',str(a.adb_port),'-s',a.serial,'exec-out','screencap','-p'],15)
  req(foreground({P}) and adb('shell','pidof',P)==pid and installed_hash()==expected_apk,'Capture ownership changed')
  req(scope_verified(),'Reader scope changed after capture')
  if a.cbr_original:
   verify_prompt_isolation('candidate');verify_original_fixture_location()
  req(png[:8]==b'\x89PNG\r\n\x1a\n' and len(png)<=8*1024*1024,'Invalid screenshot')
  allowed=prefix in MULTI_PNG_KEYS if a.cbr_derived or a.cbr_original else prefix in ('candidate','candidate_cold') or (a.multi_format and prefix in MULTI_PNG_KEYS)
  req(allowed,'Invalid screenshot phase')
  if a.multi_format or a.cbr_derived or a.cbr_original:
   total=sum(x.get('status')=='CAPTURED_SYNTHETIC_ONLY' for k in ('reader_failure_png','graphic_visual') for x in report.get(k,{}).values())
   req(total<16,'Synthetic screenshot budget exceeded')
  file=report_file.parent/('failure-'+prefix+'-reader.png');file.parent.mkdir(parents=True,exist_ok=True)
  with file.open('xb') as f:f.write(png);f.flush();os.fsync(f.fileno())
  result={'status':'CAPTURED_SYNTHETIC_ONLY','name':file.name,'sha256':hashlib.sha256(png).hexdigest()}
  receipt('captures',prefix,result)
  return result
 except Exception:return {'status':'UNAVAILABLE'}
def verify_reader_text(prefix,excerpt,seconds=12,force_visual=False,title='g12-h2-new',fixture=None,arm='candidate'):
 req(sha(a.fixture)==HASH,'Fixture hash mismatch')
 if fixture is None:fixture=pathlib.Path(a.fixture).read_text(encoding='utf-8')
 req(canonical_text(fixture.split('\n\n',1)[0])==canonical_text(excerpt),'Expected exact fixture paragraph changed')
 report.setdefault('reader_webview',{})[prefix]=webview_provider_version()
 until=time.monotonic()+seconds;last={'status':'AX_OBSERVATION_UNAVAILABLE'}
 observations=0
 while time.monotonic()<until:
  try:
   last=reader_text_receipt(nodes({P}),viewport(),excerpt,fixture,title);observations+=1
   if last['status']=='PASS_ORDERED_EXACT_PARAGRAPH':
    receipt('reader_text_witness',prefix,{**last,'observations':observations})
    if force_visual:receipt('reader_failure_png',prefix,capture_reader_failure(prefix,title,arm))
    return True
  except (RuntimeError,ET.ParseError,subprocess.SubprocessError):pass
  time.sleep(.5)
 receipt('reader_text_witness',prefix,{**last,'observations':observations})
 capture=capture_reader_failure(prefix,title,arm);receipt('reader_failure_png',prefix,capture)
 if visual_only_eligible(last) and capture.get('status')=='CAPTURED_SYNTHETIC_ONLY':return False
 raise RuntimeError('Full exact synthetic paragraph not verified in reader region')

def verify_frozen_text(prefix,title,expected,seconds=45,capture=False):
 until=time.monotonic()+seconds;last={'status':'AX_OBSERVATION_UNAVAILABLE'}
 while time.monotonic()<until:
  try:
   rect,last=frozen_text_receipt(nodes({P}),viewport(),title,expected)
  except (RuntimeError,ET.ParseError,subprocess.SubprocessError):rect=None
  if rect is not None:
   receipt('reader_text_witness',prefix,last)
   if capture:
    png=capture_reader_failure(prefix,title,'base',base_expected=expected)
    receipt('reader_failure_png',prefix,png)
    req(png.get('status')=='CAPTURED_SYNTHETIC_ONLY','Frozen text screenshot not captured')
   return rect
  time.sleep(.5)
 receipt('reader_text_witness',prefix,last)
 raise RuntimeError('Full exact frozen A text not verified under named reader')
def read_candidate_fixture(prefix,excerpt,force_visual=False):
 # Each exact actionable tap uses two fresh app-owned AX receipts. Entered reader
 # is witnessed separately from the tap and exact full synthetic text.
 click('Abrir ficha de g12-h2-new');mark(prefix+'_ficha_tapped')
 click('Leer');mark(prefix+'_read_tapped')
 visible('Texto del libro',seconds=45);mark(prefix+'_reader_body')
 exact=verify_reader_text(prefix,excerpt,force_visual=force_visual)
 if exact:mark(prefix+'_fixture_text')
 else:set_step(prefix+'_fixture_text','PARTIAL_AX_TEXT_UNAVAILABLE')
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
   expected=expected+reader_labels+GRAPHIC_LABELS
   if a.cbr_original and out.get('saf_foreground'):
    providers={n.get('package') for n in ns if n.get('package') in DOC}
    if len(providers)==1:
     provider=next(iter(providers))
     try:out['original_saf_scope']=original_saf_snapshot(ns,view,provider)['counts']
     except RuntimeError:out['original_saf_scope']={'status':'AMBIGUOUS_OR_UNAVAILABLE'}
   out['graphic_scope_counts']=graphic_scope_counts(ns,view)
   if a.cbr_derived:out['focused_library_counts']=focused_library_counts(ns,view)
   if prefs_only():out['preferences_scope_counts']={label:len(graphic_visible_nodes(ns,view,label)) for label in ('Conectar biblioteca original','Catálogo Drive','Conexión cancelada; no se envió la clave.','0 disponibles · 0 descargados','Mi Drive','Cerrar catálogo Drive','Sonido de la sala','Música de fondo','Tema musical','Claro','Sepia','Oscuro','Ocultar panel')}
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


MULTI_SPECS={
 'txt':('new.txt','g12-h2-new.txt','g12-h2-new','799e45afabd1656d81a11d2e780d776f5452ba9e1c0b02fa90847f44222e9e46'),
 'pdf':('new.pdf','g12-h2-pdf.pdf','new PDF fixture','449c6bcbbb36d5da66da51c5ec3b5f9c94d6a8a82cfeec52d86b884ff0338496'),
 'cbz':('g12.cbz','g12-h2-cbz.cbz','g12-h2-cbz','1f150aaaf14152b846943346239b1dc0304db2bfd0da4bbc81fbbc1204f7d2c1'),
 'epub':('new.epub','g12-h2-epub.epub','QA EPUB reflow','b4c26049c630d218404daea27f7fa4ff80df5b2b449f29e875725cb1c1e9d1fc')}
CBR_SPECS={
 'rar4':('small4.cbr','g12-h2-rar4.cbr','QA RAR4','ea39ef567139853449f2f9723beff8be452b04f0c9ed1e786e4753c9b3fc2a26'),
 'rar5':('small5.cbr','g12-h2-rar5.cbr','QA RAR5','e27b86896cd781b2a045565b9f4ba03d9d77463171d967a9067277b974d5120d')}
CBR_EXPECTED={
 'rar4':{'bytes':850,'page_sha256':['37eed28940b433845816a745f20a0145b5c98790c756412040a4a542059896cd','209b2260737cdcae9ec5d2eceab778fce55c13c4892261d08416064286c44fbc'],'page_rgb':[[30,100,200],[20,60,30]]},
 'rar5':{'bytes':816,'page_sha256':['a0b464ac6188175acc7841b89f0df413408d5728df869becda812dfe5af9c9e8','ca706b820666084fafc3329eb7271c912f435d02789a2b4dfb86317498eb5521'],'page_rgb':[[100,40,10],[70,90,20]]}}
if a.cbr_original:MULTI_SPECS={'rar4':CBR_SPECS['rar4']}
if a.cbr_derived:
 MULTI_SPECS={**({'txt':MULTI_SPECS['txt']} if a.preferences else {}),a.cbr_derived:CBR_SPECS[a.cbr_derived]}
MULTI_PHASES=('base','candidate','candidate_cold')
MULTI_PNG_KEYS={f'{phase}-{kind}' for phase in MULTI_PHASES for kind in ('txt','epub') if kind in MULTI_SPECS}|{f'{phase}-{kind}-p{page}' for phase in MULTI_PHASES for kind in ('pdf','cbz','rar4','rar5') if kind in MULTI_SPECS for page in (1,2)}
COLLECTION='H2QA'
def fixture_path(kind):return pathlib.Path(a.fixture).parent/MULTI_SPECS[kind][0]
def verify_multi_fixture_pins():
 for kind,(_,_,_,digest) in MULTI_SPECS.items():
  source=fixture_path(kind)
  if kind in CBR_EXPECTED:req(source.is_file() and not source.is_symlink() and source.stat().st_size==CBR_EXPECTED[kind]['bytes'],'Synthetic CBR type/size mismatch')
  req(sha(source)==digest,'Synthetic '+kind+' fixture changed')
def stage_multi_fixtures():
 verify_multi_fixture_pins()
 for kind,(_,name,_,digest) in MULTI_SPECS.items():
  remote='/sdcard/Download/'+name
  req(adb('shell','if [ -e '+remote+' ]; then echo PRESENT; else echo ABSENT; fi')=='ABSENT','Existing synthetic fixture; refuse overwrite')
  adb('push',str(fixture_path(kind)),remote)
  req(adb('shell','sha256sum',remote).split()[0]==digest,'Pushed synthetic fixture differs')
 report['fixture_pins']={kind:spec[3] for kind,spec in MULTI_SPECS.items()}
 if a.cbr_derived or a.cbr_original:report['expected_cbr_pages']=CBR_EXPECTED[a.cbr_derived or 'rar4']
def fixture_text(kind):
 if kind=='txt':
  body=fixture_path('txt').read_text(encoding='utf8')
  return body.split('\n\n',1)[0],body
 req(kind=='epub','Not a text fixture')
 with zipfile.ZipFile(fixture_path('epub')) as z:
  req(set(z.namelist())=={'mimetype','META-INF/container.xml','OEBPS/content.opf','OEBPS/c1.xhtml','OEBPS/c2.xhtml'},'EPUB fixture inventory differs')
  rows=[]
  for page in ('OEBPS/c1.xhtml','OEBPS/c2.xhtml'):
   doc=ET.fromstring(z.read(page));body=doc.find('{http://www.w3.org/1999/xhtml}body')
   req(body is not None,'EPUB fixture body missing')
   rows.extend(canonical_text(''.join(n.itertext())) for n in body if n.tag in ('{http://www.w3.org/1999/xhtml}h1','{http://www.w3.org/1999/xhtml}p'))
  req(len(rows)==26 and rows[0]=='Capítulo QA 1' and rows[13]=='Capítulo QA 2','EPUB fixture structure differs')
  first=rows[0]+' '+rows[1]
  return first,'\n\n'.join([first,*rows[2:]])
def import_multi_fixture(kind):
 name,title=MULTI_SPECS[kind][1:3]
 click('Importar desde dispositivo')
 try:find(name,DOC,seconds=4)
 except LookupFailure as ex:
  req('AMBIGUOUS_TARGET' not in ex.diagnostic['observations'] and foreground(DOC),'SAF target not uniquely verified')
  click(['Mostrar raíces','Show roots'],DOC);click(['Descargas','Downloads'],DOC)
 click(name,DOC,seconds=12)
 find('Abrir ficha de '+title,seconds=45);mark('base_'+kind+'_saf_title')
def own_back(expected_pid):
 req(re.fullmatch(r'\d+',expected_pid) and foreground({P}) and adb('shell','pidof',P)==expected_pid,'Own app changed before Android Back')
 adb('shell','input','keyevent','KEYCODE_BACK')
 req(foreground({P}) and adb('shell','pidof',P)==expected_pid,'App changed after Android Back')
def leave_library():
 pid=adb('shell','pidof',P)
 find('Luna del librero',seconds=20)
 own_back(pid)
 wait_grouped(['Sala','Biblioteca','Ajustes'],seconds=35)
def leave_reader_to_room(kind,phase):
 pid=adb('shell','pidof',P)
 if kind in ('txt','epub'):
  if phase=='base':
   title=MULTI_SPECS[kind][2];expected,_=fixture_text(kind)
   verify_frozen_text('base-'+kind,title,expected,seconds=12)
  else:
   region,scope=exact_reader_region(nodes({P}),viewport(),MULTI_SPECS[kind][2]);req(region is not None and scope['reader_scope_verified'],'Exact reader absent before Back')
 else:
  find('Cerrar PDF' if kind=='pdf' else 'Cerrar cómic',seconds=8)
 own_back(pid)
 leave_library()
collection_confirmed=False
class CollectionWitnessUnavailable(RuntimeError):pass
def collection_ack_failure(ex):
 return isinstance(ex,LookupFailure) and bool(ex.diagnostic['observations']) and set(ex.diagnostic['observations'])<=DUMP_ACK_ERRORS
def collection_click(label,before_tap=lambda:None):
 # Exact modal only. Compression is one bounded fresh-observation alternative
 # after ACK failures, never a retry of a tap or an absent/ambiguous target.
 req(label in ('Nueva colección','Nombre de nueva colección','Mover libro'),'Unexpected modal control')
 def acquire(compressed):
  first=find(label,seconds=25 if not compressed else 12,compressed=compressed,modal=True)
  second=find(label,seconds=4,compressed=compressed,modal=True)
  if first!=second or not foreground({P}):raise CollectionWitnessUnavailable('COLLECTION_TARGET_MOVED')
  return second
 try:target=acquire(False)
 except LookupFailure as ex:
  if not collection_ack_failure(ex):raise
  report.setdefault('collection_observations',[]).append({'label':label,'ordinary':ex.diagnostic,'fallback':'FRESH_COMPRESSED_MODAL_ONLY'})
  target=acquire(True)
 before_tap()
 x,y,z,w=target[1];adb('shell','input','tap',str((x+z)//2),str((y+w)//2))
def collection_input_nodes():
 try:ns=nodes({P})
 except WitnessError as ex:
  if str(ex) not in DUMP_ACK_ERRORS:raise
  report.setdefault('collection_observations',[]).append({'label':'synthetic input','ordinary':str(ex),'fallback':'FRESH_COMPRESSED_MODAL_ONLY'})
  ns=nodes({P},compressed=True)
 if not collection_modal_scope(ns,viewport()):raise CollectionWitnessUnavailable('COLLECTION_MODAL_SCOPE_UNVERIFIED')
 return ns
def focused_group_for(kind):
 req(a.cbr_derived and kind in ('txt',a.cbr_derived),'Unadmitted focused collection route')
 return 'Sin colección' if kind=='txt' else 'Fixture'
def focused_root_witness(ns,view):
 # Exact frozen R50.5 metadata.series creates Fixture; loose TXT/demo
 # live under Sin colección. No mutation or guessed flat fallback.
 if len(graphic_visible_nodes(ns,view,'Colecciones'))!=1:raise WitnessError('FOCUSED_ROOT_CRUMB_UNVERIFIED')
 if any(graphic_visible_nodes(ns,view,'Colecciones / '+g) for g in ('Fixture','Sin colección')):raise WitnessError('FOCUSED_ROOT_CRUMB_MIXED')
 for kind in ('txt',a.cbr_derived):
  if kind in MULTI_SPECS and graphic_visible_nodes(ns,view,'Abrir ficha de '+MULTI_SPECS[kind][2]):raise RuntimeError('SERIES_GROUP_PARITY_MISSING_OR_MIXED_ROOT')
 targets=[candidate_from_snapshot(['Abrir colección '+group],{P},True,ns,view) for group in ('Fixture','Sin colección')]
 if len(set(targets))!=2:raise WitnessError('FOCUSED_ROOT_GROUPS_AMBIGUOUS')
 return True
def focused_path_witness(ns,view,kind):
 group=focused_group_for(kind);title=MULTI_SPECS[kind][2]
 if len(graphic_visible_nodes(ns,view,'Colecciones / '+group))!=1:raise WitnessError('FOCUSED_EXPECTED_GROUP_CRUMB_UNVERIFIED')
 if graphic_visible_nodes(ns,view,'Colecciones') or any(graphic_visible_nodes(ns,view,'Colecciones / '+g) for g in ('Fixture','Sin colección') if g!=group):raise WitnessError('FOCUSED_GROUP_PATH_MIXED')
 if any(graphic_visible_nodes(ns,view,'Abrir colección '+g) for g in ('Fixture','Sin colección')):raise WitnessError('FOCUSED_ROOT_GROUPS_STILL_VISIBLE')
 for other in MULTI_SPECS:
  if other!=kind and graphic_visible_nodes(ns,view,'Abrir ficha de '+MULTI_SPECS[other][2]):raise WitnessError('FOCUSED_WRONG_GROUP_TITLE')
 targets=[candidate_from_snapshot([label],{P},True,ns,view) for label in ('Volver a colección anterior','Abrir ficha de '+title)]
 if len(set(targets))!=2:raise WitnessError('FOCUSED_GROUP_TITLE_AMBIGUOUS')
 return True
def focused_enter_group(kind):
 group=focused_group_for(kind)
 observed_pref(focused_root_witness,seconds=35,expected=True)
 click('Abrir colección '+group)
 observed_pref(lambda ns,view:focused_path_witness(ns,view,kind),seconds=35,expected=True)
 receipt('focused_group_routes',phase+'_'+kind,{'status':'EXACT_GROUP_AND_TITLE_VERIFIED','group':group})
def focused_back_to_root(kind):
 observed_pref(lambda ns,view:focused_path_witness(ns,view,kind),seconds=12,expected=True)
 click('Volver a colección anterior')
 observed_pref(focused_root_witness,seconds=35,expected=True)
def open_grouped_book(kind):
 room_and_library()
 if a.cbr_derived:focused_enter_group(kind)
 elif collection_confirmed:
  group=COLLECTION if kind=='cbz' else 'Sin colección'
  click('Abrir colección '+group)

def exact_base_owner():
 req(a.multi_format and __import__('os').environ.get('GITHUB_ACTIONS')=='true' and a.avd_name=='BookHavenLabCI35' and report['steps'].get('preflight')=='PASS','Collection recovery requires isolated CI')
 req(installed_hash()==A['apk_sha256'],'Base APK changed')
 verify_multi_fixture_pins()
 counts=adb('shell',"dumpsys account | grep -E '^ *Accounts: [0-9]+$'").splitlines()
 req(counts and all(re.fullmatch(r'\s*Accounts: 0',x) for x in counts),'Account preflight changed')
 req(adb('shell','settings','get','global','airplane_mode_on')=='1' and adb('shell','settings','get','global','wifi_on')=='0','Isolation changed')
 pid=adb('shell','pidof',P);req(re.fullmatch(r'\d+',pid) and foreground({P}) and not foreground(DOC),'Own base foreground/PID unverified')
 return pid
def capture_collection_failure():
 try:
  pid=exact_base_owner()
  png=bounded_output([a.adb,'-P',str(a.adb_port),'-s',a.serial,'exec-out','screencap','-p'],15)
  req(exact_base_owner()==pid,'Capture ownership changed')
  req(png[:8]==b'\x89PNG\r\n\x1a\n' and len(png)<=8*1024*1024,'Invalid screenshot')
  file=report_file.parent/'failure-base-collection-reader.png';file.parent.mkdir(parents=True,exist_ok=True)
  with file.open('xb') as f:f.write(png);f.flush();os.fsync(f.fileno())
  result={'status':'CAPTURED_SYNTHETIC_ONLY','name':file.name,'sha256':hashlib.sha256(png).hexdigest()}
  receipt('captures','base-collection',result)
  return result
 except Exception:return {'status':'UNAVAILABLE'}
def recover_unconfirmed_collection():
 # A has not been authorized to mutate a collection. Restart only our exact
 # synthetic process; do not clear data, repeat a tap, or guess modal dismissal.
 pid=exact_base_owner()
 adb('shell','am','force-stop',P);req(not adb('shell','pidof '+P+' || true'),'Old base PID survived')
 app_start();fresh=adb('shell','pidof',P)
 req(re.fullmatch(r'\d+',fresh) and fresh!=pid and foreground({P}) and installed_hash()==A['apk_sha256'],'Recovered base identity unverified')
 room_and_library(seconds=60)
 wait_grouped(['Abrir ficha de '+MULTI_SPECS[kind][2] for kind in MULTI_SPECS],seconds=45)
 mark('base_flat_four_titles_reverified_after_collection_not_run')
 leave_library()
def move_cbz_to_collection():
 global collection_confirmed
 confirmation_attempted=False
 def before_confirm():
  nonlocal confirmation_attempted
  confirmation_attempted=True
 try:
  room_and_library()
  click('Abrir ficha de '+MULTI_SPECS['cbz'][2]);click('Mover a colección')
  collection_click('Nueva colección');collection_click('Nombre de nueva colección')
  if not foreground({P}):raise CollectionWitnessUnavailable('COLLECTION_INPUT_FOREGROUND_CHANGED')
  adb('shell','input','text',COLLECTION)
  matches=[n for n in collection_input_nodes() if n.get('package')==P and n.get('class')=='android.widget.EditText' and n.get('text','').strip()==COLLECTION and n.get('focused')=='true']
  if len(matches)!=1:raise CollectionWitnessUnavailable('COLLECTION_INPUT_UNVERIFIED')
  try:keyboard=adb('shell',"dumpsys input_method | grep -E 'mInputShown=true'")
  except subprocess.CalledProcessError:keyboard=''
  if keyboard:own_back(adb('shell','pidof',P))
  collection_click('Mover libro',before_tap=before_confirm)
  find('Abrir colección '+COLLECTION,seconds=45);click('Abrir colección '+COLLECTION)
  find('Abrir ficha de '+MULTI_SPECS['cbz'][2],seconds=45)
  collection_confirmed=True;report['collection']={'status':'CONFIRMED_BASE'};mark('base_cbz_collection_created')
  leave_library()
 except (LookupFailure,WitnessError,CollectionWitnessUnavailable) as ex:
  if confirmation_attempted:raise
  diagnostic=ex.diagnostic if isinstance(ex,LookupFailure) else {'reason':str(ex)}
  report['collection']={'status':'NOT_RUN_PRECONFIRM_WITNESS_UNAVAILABLE','diagnostic':diagnostic};set_step('base_cbz_collection_created','NOT_RUN_PRECONFIRM_WITNESS_UNAVAILABLE')
  report['collection']['screenshot']=capture_collection_failure();checkpoint('COLLECTION_CAPTURE')
  recover_unconfirmed_collection()
def reader_center_tap(title,phase,expected):
 # G13 user gesture: only the verified real text region, unchanged fresh bounds.
 pid=adb('shell','pidof',P);req(re.fullmatch(r'\d+',pid),'Own reader PID absent')
 def rect():
  view=viewport()
  if phase=='base':
   rect,scope=frozen_text_receipt(nodes({P}),view,title,expected)
   req(rect is not None and scope['status']=='PASS_FROZEN_EXACT_TEXT','Frozen exact paragraph not verified')
   return rect
  region,scope=exact_reader_region(nodes({P}),view,title)
  req(region is not None and scope['reader_scope_verified'],'Reader region not verified')
  return valid_bounds(region.get('bounds',''),view)
 first=rect();second=rect();req(first==second and foreground({P}) and adb('shell','pidof',P)==pid,'Reader target moved')
 x,y,z,w=second;adb('shell','input','tap',str((x+z)//2),str((y+w)//2))
def txt_bookmark(phase,expected,create=False):
 # Actual R50.5/current marker row is the 70-character exact source slice.
 try:find('Mis marcadores',seconds=4)
 except LookupFailure as ex:
  req('AMBIGUOUS_TARGET' not in ex.diagnostic['observations'],'Ambiguous marker control')
  reader_center_tap(MULTI_SPECS['txt'][2],phase,expected)
 click('Mis marcadores')
 if create:click('Guardar marcador aquí')
 find(canonical_text(expected)[:70].strip(),seconds=20)
 mark(phase+'_txt_explicit_bookmark')
 click('Mis marcadores')
 if phase=='base':verify_frozen_text('base-txt',MULTI_SPECS['txt'][2],expected,seconds=20)
 else:visible('Texto del libro',seconds=20)
GRAPHIC_LABELS=('Cerrar PDF','Cerrar cómic','Página anterior','Página siguiente','Ir a página','Luminosidad','Página 1 / 2','Página 2 / 2','Página 1','Página 2')
def graphic_visible_nodes(ns,view,label):
 return [n for n in ns if n.get('package')==P and label in (n.get('text','').strip(),n.get('content-desc','').strip())
  and n.get('visible-to-user','').strip().casefold()!='false' and valid_bounds(n.get('bounds',''),view)]
def graphic_scope_counts(ns,view):
 return {label:len(graphic_visible_nodes(ns,view,label)) for label in GRAPHIC_LABELS}
def graphic_scope(ns,view,kind,page):
 if kind not in ('pdf','cbz','rar4','rar5') or page not in (1,2):return False
 labels=('Cerrar PDF' if kind=='pdf' else 'Cerrar cómic',f'Página {page} / 2',f'Página {page}')
 opposite=3-page
 contradictions=('Cerrar cómic' if kind=='pdf' else 'Cerrar PDF',f'Página {opposite} / 2',f'Página {opposite}')
 # Both counter/page labels are single-visible-page oracles for the pinned
 # fixture. Inert, hidden or offscreen copies are not visible witnesses.
 if any(graphic_visible_nodes(ns,view,label) for label in contradictions):return False
 for label in labels:
  if len(graphic_visible_nodes(ns,view,label))!=1:return False
 return True
def any_overlap(a,b):
 # Unlike hit_intersection, deny even a one-pixel interior overlap.
 return max(a[0],b[0])<min(a[2],b[2]) and max(a[1],b[1])<min(a[3],b[3])
def graphic_arrow_snapshot(ns,view,kind,current,next_page):
 if kind not in ('pdf','cbz','rar4','rar5') or (current,next_page) not in ((1,2),(2,1)) or not graphic_scope(ns,view,kind,current):raise WitnessError('GRAPHIC_CURRENT_PAGE_SCOPE_UNVERIFIED')
 close='Cerrar PDF' if kind=='pdf' else 'Cerrar cómic'
 aliases={'close':close,'prev':'Página anterior','next':'Página siguiente','slider':'Ir a página','status':f'Página {current} / 2'}
 own={}
 for alias,label in aliases.items():
  hits=graphic_visible_nodes(ns,view,label)
  if len(hits)!=1:raise WitnessError('GRAPHIC_TOOLBAR_UNIQUE_SCOPE_UNVERIFIED')
  own[alias]=hits[0]
 if own['slider'].get('enabled','true')!='true':raise WitnessError('GRAPHIC_SLIDER_UNAVAILABLE')
 bounds={key:valid_bounds(node.get('bounds',''),view) for key,node in own.items()}
 target_alias='prev' if next_page<current else 'next'
 other_alias='next' if target_alias=='prev' else 'prev'
 parents={child:parent for parent in ns for child in parent}
 target=own[target_alias];ancestors={target};clickable=target
 while clickable is not None and clickable.get('clickable')!='true':
  clickable=parents.get(clickable)
  if clickable is not None:
   if clickable.get('package')!=P or clickable.get('visible-to-user','').strip().casefold()=='false':raise WitnessError('GRAPHIC_TARGET_ANCESTOR_UNVERIFIED')
   ancestors.add(clickable)
 if clickable is None:raise WitnessError('GRAPHIC_TARGET_NOT_ACTIONABLE')
 _,hit=candidate_from_snapshot([aliases[target_alias]],{P},True,ns,view)
 if not hit or hit_intersection(bounds[target_alias],hit)!=hit:raise WitnessError('GRAPHIC_TARGET_HIT_UNVERIFIED')
 # Actual reader source fixes close in cr2-top, and prev/slider/next in
 # cr2-bar; verify these relative positions rather than hard-coded pixels.
 c,p,s,n,t=bounds['close'],bounds['prev'],bounds['slider'],bounds['next'],bounds['status']
 if c[3]>min(p[1],s[1],n[1]) or t[3]>min(p[1],s[1],n[1]) or p[2]>s[0] or s[2]>n[0] or max(p[1],s[1],n[1])>=min(p[3],s[3],n[3]):raise WitnessError('GRAPHIC_TOOLBAR_GEOMETRY_UNVERIFIED')
 if any(any_overlap(hit,bounds[k]) for k in ('close',other_alias,'slider','status')):raise WitnessError('GRAPHIC_TARGET_OVERLAP')
 # Ignore only ancestors/descendants of the intended clickable node itself;
 # every unrelated visible actionable node (including foreign overlay) is a blocker.
 descendants=set(clickable.iter('node'))
 ancestor=parents.get(clickable)
 while ancestor is not None:ancestors.add(ancestor);ancestor=parents.get(ancestor)
 for node in ns:
  if node in ancestors or node in descendants or node.get('clickable')!='true' or node.get('enabled','true')!='true' or node.get('visible-to-user','').strip().casefold()=='false':continue
  other=valid_bounds(node.get('bounds',''),view)
  if other and any_overlap(hit,other):raise WitnessError('GRAPHIC_TARGET_ACTIONABLE_OVERLAP')
 return {'hit':hit,'toolbar':bounds,'viewport':view}
def graphic_geometry_receipt(witness):
 w,h=witness['viewport']
 def relative(rect):return [round(v/(w if i%2==0 else h)*1000) for i,v in enumerate(rect)]
 return {'target_permille':relative(witness['hit']),'toolbar_permille':{k:relative(v) for k,v in witness['toolbar'].items()}}
class GraphicSwipeRejected(WitnessError):
 def __init__(self,reason,diagnostic):
  super().__init__(reason);self.diagnostic=diagnostic
def effective_density(raw):
 rows={}
 for line in raw.splitlines():
  match=re.fullmatch(r'(Physical|Override) density: ([0-9]+)',line.strip())
  if not match or match[1] in rows:raise WitnessError('GRAPHIC_DENSITY_UNVERIFIED')
  rows[match[1]]=int(match[2])
 if 'Physical' not in rows or any(not 120<=v<=640 for v in rows.values()):raise WitnessError('GRAPHIC_DENSITY_UNVERIFIED')
 return rows.get('Override',rows['Physical'])
def swipe_permille(rect,view):
 return [round(v/(view[i%2])*1000) for i,v in enumerate(rect)]
def graphic_swipe_snapshot(ns,view,density,kind,current,next_page):
 diagnostic={'scope_counts':graphic_scope_counts(ns,view),'density_dpi':density}
 def reject(reason):raise GraphicSwipeRejected(reason,diagnostic)
 if kind not in ('rar4','pdf','cbz') or (kind!='rar4' and not final_full_swipe()) or (current,next_page) not in ((1,2),(2,1)) or not graphic_scope(ns,view,kind,current):reject('GRAPHIC_SWIPE_SCOPE_UNVERIFIED')
 if not isinstance(density,int) or not 120<=density<=640:reject('GRAPHIC_DENSITY_UNVERIFIED')
 image=graphic_visible_nodes(ns,view,f'Página {current}')[0]
 if image.get('class') not in ('android.widget.Image','android.view.View'):reject('GRAPHIC_IMAGE_CLASS_UNVERIFIED')
 box=valid_bounds(image.get('bounds',''),view);x,y,z,w=box
 # Frozen and candidate source use device-width initial-scale=1. The exact
 # pinned RAR4/CBZ have no RTL flag (CBZ contains only 001.png/002.png);
 # PDF normal mode sets LTR. This route changes neither mode nor zoom.
 # 15% inset at each edge, >45 CSS px plus 5 CSS px guard; 350ms real gesture.
 left=x+(z-x)*15//100;right=z-(z-x)*15//100;middle=(y+w)//2
 inset=max(3,(3*density+159)//160)
 corridor=(left-inset,middle-inset,right+inset+1,middle+inset+1)
 diagnostic.update(image_permille=swipe_permille(box,view),corridor_permille=swipe_permille(corridor,view),travel_css_lower_bound=(right-left)*160//density)
 # PDF release threshold is .42 * stageBody.clientWidth. Use .47 of
 # the entire physical viewport (upper bound), not a guessed stage width.
 required_travel=(right-left)*100>47*view[0] if kind=='pdf' else (right-left)*160>50*density
 if not (x<corridor[0]<corridor[2]<z and y<corridor[1]<corridor[3]<w) or not required_travel:reject('GRAPHIC_SWIPE_TRAVEL_OR_INSET_UNVERIFIED')
 labels={'close':'Cerrar PDF' if kind=='pdf' else 'Cerrar cómic','prev':'Página anterior','next':'Página siguiente','slider':'Ir a página','brightness':'Luminosidad','status':f'Página {current} / 2'}
 optional={'direction':'Modo de lectura','spread':'Páginas dobles','guide':'Modo viñetas (detección o cuadrantes)','zoom_in':'Ampliar','zoom_out':'Reducir'}
 toolbar={}
 for alias,label in {**labels,**optional}.items():
  found=graphic_visible_nodes(ns,view,label)
  if alias not in labels and not found:continue
  if len(found)!=1:reject('GRAPHIC_SWIPE_TOOLBAR_UNVERIFIED')
  toolbar[alias]=valid_bounds(found[0].get('bounds',''),view)
 diagnostic['toolbar_permille']={k:swipe_permille(v,view) for k,v in toolbar.items()}
 control_hits=[k for k,v in toolbar.items() if any_overlap(corridor,v)]
 if control_hits:
  diagnostic['control_overlap_aliases']=control_hits;reject('GRAPHIC_SWIPE_CONTROL_OVERLAP')
 parents={child:parent for parent in ns for child in parent};ancestors=set();parent=parents.get(image)
 while parent is not None:
  ancestors.add(parent);parent=parents.get(parent)
 descendants=set(image.iter('node'));structural={'android.webkit.WebView','android.view.View','android.view.ViewGroup','android.widget.FrameLayout','android.widget.LinearLayout'}
 safe_classes=structural|{'android.widget.Image','android.widget.Button','android.widget.SeekBar','android.widget.CheckBox','android.widget.EditText','android.widget.TextView'}
 overlap_counts={};overlap_rects=[]
 for node in ns:
  if node is image or node.get('visible-to-user','').strip().casefold()=='false':continue
  rect=valid_bounds(node.get('bounds',''),view)
  if not rect or not any_overlap(corridor,rect):continue
  own=node.get('package')==P;klass=node.get('class','')
  actionable=node.get('enabled','true')=='true' and (node.get('clickable')=='true' or node.get('checkable')=='true' or node.get('long-clickable')=='true' or klass in ('android.widget.SeekBar','android.widget.EditText'))
  named_control=any(label in (node.get('text','').strip(),node.get('content-desc','').strip()) for label in (*labels.values(),*optional.values()))
  # Only a structural owned ancestor of actual image (stageBody receives
  # pointers), or inert structural descendant, is exempt. Not arbitrary wrappers.
  labelled=bool(node.get('text','').strip() or node.get('content-desc','').strip())
  if own and not named_control and (node in ancestors and klass in structural and (not actionable or not labelled) or node in descendants and klass in structural and not actionable):continue
  if own and not actionable and not named_control:continue
  tag=('own' if own else 'foreign')+':'+(klass if klass in safe_classes else 'OTHER')
  overlap_counts[tag]=overlap_counts.get(tag,0)+1
  if len(overlap_rects)<8:overlap_rects.append({'kind':tag,'rect_permille':swipe_permille(rect,view)})
 if overlap_counts:
  diagnostic.update(overlap_counts=overlap_counts,overlap_rects=overlap_rects);reject('GRAPHIC_SWIPE_ACTIONABLE_OR_FOREIGN_OVERLAP')
 start,end=(right,left) if next_page>current else (left,right)
 return {'points':(start,middle,end,middle),'image':box,'toolbar':toolbar,'corridor':corridor,'viewport':view,'density':density,'diagnostic':diagnostic}
def graphic_swipe_turn(arm,kind,current,next_page):
 req((a.cbr_derived=='rar4' and not a.preferences and not a.multi_format or a.cbr_original and arm in ('candidate','candidate_cold')) and kind=='rar4' and arm in MULTI_PHASES and phase==arm+'_'+kind,'Unexpected CBR swipe phase')
 key=f'{arm}-{kind}-{current}-to-{next_page}'
 arm_apk='base' if arm=='base' else 'candidate'
 verify_prompt_isolation(arm_apk);verify_multi_fixture_pins()
 pid=adb('shell','pidof',P);req(re.fullmatch(r'\d+',pid) and foreground({P}),'Graphic swipe owner not verified')
 evidence={'status':'PRE_SWIPE_REJECTED','arm':arm,'kind':kind,'from_page':current,'to_page':next_page,'button_guard':'NOT_RUN_PRIMARY_SWIPE_PROFILE','gesture':'LTR_HORIZONTAL_SWIPE'}
 try:
  first=graphic_swipe_snapshot(nodes({P}),viewport(),effective_density(adb('shell','wm','density')),kind,current,next_page)
  evidence.update(first['diagnostic'])
  second=graphic_swipe_snapshot(nodes({P}),viewport(),effective_density(adb('shell','wm','density')),kind,current,next_page)
  if first!=second:evidence['changed_geometry']=second['diagnostic']
  req(first==second,'GRAPHIC_SWIPE_GEOMETRY_CHANGED')
  verify_prompt_isolation(arm_apk)
  req(foreground({P}) and adb('shell','pidof',P)==pid and phase==arm+'_'+kind,'GRAPHIC_SWIPE_OWNER_CHANGED')
 except GraphicSwipeRejected as ex:
  receipt('graphic_swipes',key,{**evidence,**ex.diagnostic,'reason':str(ex)});raise
 except (WitnessError,RuntimeError) as ex:
  receipt('graphic_swipes',key,{**evidence,'reason':str(ex) if str(ex) in ('GRAPHIC_DENSITY_UNVERIFIED','GRAPHIC_SWIPE_GEOMETRY_CHANGED','GRAPHIC_SWIPE_OWNER_CHANGED') else 'GRAPHIC_SWIPE_PRECONDITION_UNVERIFIED'});raise
 evidence.update(status='PRE_SWIPE_VERIFIED')
 receipt('graphic_swipes',key,evidence)
 if not foreground({P}) or adb('shell','pidof',P)!=pid or phase!=arm+'_'+kind:
  receipt('graphic_swipes',key,{**evidence,'status':'PRE_SWIPE_OWNER_CHANGED'});raise RuntimeError('Graphic swipe owner changed before gesture')
 adb('shell','input','swipe',*(str(v) for v in second['points']),'350')
 # One gesture only. A post-observation failure is never a retry instruction.
 until=time.monotonic()+45;counts={};last={}
 while time.monotonic()<until:
  if not foreground({P}) or adb('shell','pidof',P)!=pid:
   receipt('graphic_swipes',key,{**evidence,'status':'POST_OWNER_LOST'});raise RuntimeError('Graphic swipe owner changed after gesture')
  try:
   ns=nodes({P});view=viewport();last=graphic_scope_counts(ns,view)
   if graphic_scope(ns,view,kind,next_page):
    try:
     verify_prompt_isolation(arm_apk)
     req(foreground({P}) and adb('shell','pidof',P)==pid and phase==arm+'_'+kind,'Graphic swipe owner changed after page')
    except RuntimeError:
     receipt('graphic_swipes',key,{**evidence,'status':'POST_ISOLATION_OR_OWNER_UNVERIFIED','graphic_scope_counts':last});raise
    receipt('graphic_swipes',key,{**evidence,'status':'POST_PAGE_VERIFIED','graphic_scope_counts':last});return
   reason='GRAPHIC_POST_SCOPE_NOT_VERIFIED'
  except WitnessError as ex:reason=str(ex)
  except ET.ParseError:reason='AX_PARSE_FAILED'
  except subprocess.SubprocessError:reason='ADB_OBSERVATION_FAILED'
  counts[reason]=counts.get(reason,0)+1;time.sleep(.5)
 receipt('graphic_swipes',key,{**evidence,'status':'POST_PAGE_UNVERIFIED','observations':counts,'graphic_scope_counts':last})
 raise RuntimeError('Expected graphic reader/page not verified after single guarded swipe')
def graphic_turn(arm,kind,current,next_page):
 if a.cbr_derived=='rar4' and not a.preferences:return graphic_swipe_turn(arm,kind,current,next_page)
 req(arm in MULTI_PHASES and kind in MULTI_SPECS and phase==arm+'_'+kind,'Unexpected graphic action phase')
 key=f'{arm}-{kind}-{current}-to-{next_page}'
 pid=adb('shell','pidof',P);req(re.fullmatch(r'\d+',pid) and foreground({P}),'Graphic owner not verified')
 first=graphic_arrow_snapshot(nodes({P}),viewport(),kind,current,next_page)
 second=graphic_arrow_snapshot(nodes({P}),viewport(),kind,current,next_page)
 req(first==second and foreground({P}) and adb('shell','pidof',P)==pid,'Graphic target changed before input')
 evidence={'status':'PRE_TAP_VERIFIED','arm':arm,'kind':kind,'from_page':current,'to_page':next_page,**graphic_geometry_receipt(second)}
 receipt('graphic_actions',key,evidence)
 if not foreground({P}) or adb('shell','pidof',P)!=pid or phase!=arm+'_'+kind:
  receipt('graphic_actions',key,{**evidence,'status':'PRE_TAP_OWNER_CHANGED'});raise RuntimeError('Graphic owner changed before tap')
 x,y,z,w=second['hit'];adb('shell','input','tap',str((x+z)//2),str((y+w)//2))
 # Never retry an actual touch, even if AX becomes unavailable during rendering.
 until=time.monotonic()+45;counts={};last={}
 while time.monotonic()<until:
  if not foreground({P}) or adb('shell','pidof',P)!=pid:
   receipt('graphic_actions',key,{**evidence,'status':'POST_OWNER_LOST'});raise RuntimeError('Graphic owner changed after tap')
  try:
   ns=nodes({P});view=viewport();last=graphic_scope_counts(ns,view)
   if graphic_scope(ns,view,kind,next_page) and foreground({P}) and adb('shell','pidof',P)==pid:
    receipt('graphic_actions',key,{**evidence,'status':'POST_PAGE_VERIFIED','graphic_scope_counts':last});return
   reason='GRAPHIC_POST_SCOPE_NOT_VERIFIED'
  except WitnessError as ex:reason=str(ex)
  except ET.ParseError:reason='AX_PARSE_FAILED'
  except subprocess.SubprocessError:reason='ADB_OBSERVATION_FAILED'
  counts[reason]=counts.get(reason,0)+1;time.sleep(.5)
 receipt('graphic_actions',key,{**evidence,'status':'POST_PAGE_UNVERIFIED','observations':counts,'graphic_scope_counts':last})
 raise RuntimeError('Expected graphic reader/page not verified after single guarded tap')
def point_metrics(pss,cpu,events,pid):
 # A single main-process point, not total app/WebView memory or a p95.
 headers=re.findall(r'^\s*\*\* MEMINFO in pid (\d+) \[([^\]\r\n]+)\] \*\*\s*$',pss,re.MULTILINE)
 totals=re.findall(r'^\s*TOTAL PSS:\s*(\d+)\b',pss,re.MULTILINE)
 samples=re.findall(r'^\s*(\d+(?:\.\d+)?)%\s+'+re.escape(pid+'/'+P)+r':',cpu,re.MULTILINE)
 rows=[x.strip() for x in events.splitlines() if x.strip() and x.strip()!='--------- beginning of events']
 matches=[re.match(r'^\[(\d+),(\d+),([^,\]\r\n]+),',x) for x in rows]
 return {
  'main_process_pss_kib':int(totals[0]) if headers==[(pid,P)] and len(totals)==1 else None,
  'main_process_cpu_percent_reported_window':float(samples[0]) if len(samples)==1 else None,
  # Bounded log slice; counts - not proof of ANR absence or unique incidents.
  'main_process_anr_matching_rows_last_200_events':sum(m.group(2)==pid and m.group(3)==P for m in matches) if all(matches) else None,
 }
def final_graphic_point(arm):
 global observation_deadline
 key=arm+'_pdf_page2'
 result={'status':'NOT_RUN','scope':'synthetic API35 main process point; not p95, total app memory, ANR absence, or release certification'}
 # Existing synthetic screenshot succeeded immediately before this read-only observation.
 if not final_full_swipe() or not a.multi_format or arm not in ('base','candidate','candidate_cold'):return
 if os.environ.get('GITHUB_ACTIONS')!='true' or a.avd_name!='BookHavenLabCI35' or report['steps'].get('preflight')!='PASS':return
 if key in report.get('resource_points',{}):return
 if deadline-time.monotonic()<=60:
  receipt('resource_points',key,{**result,'reason':'DEADLINE_RESERVE'});return
 previous=observation_deadline
 observation_deadline=min(time.monotonic()+15,previous) if previous is not None else time.monotonic()+15
 try:
  apk_arm='base' if arm=='base' else 'candidate'
  verify_prompt_isolation(apk_arm)
  pid=adb('shell','pidof',P,timeout=5)
  req(re.fullmatch(r'\d+',pid) and foreground({P}),'Resource owner unavailable')
  pss=adb('shell','dumpsys','meminfo',pid,timeout=5)
  cpu=adb('shell','dumpsys','cpuinfo',timeout=5)
  events=adb('shell','logcat','-d','-b','events','-v','raw','-t','200','-s','am_anr:I','*:S',timeout=5)
  verify_prompt_isolation(apk_arm)
  req(foreground({P}) and adb('shell','pidof',P,timeout=5)==pid,'Resource owner changed')
  values=point_metrics(pss,cpu,events,pid)
  result={**result,'status':'POINT_SAMPLE_ONLY' if any(v is not None for v in values.values()) else 'NOT_AVAILABLE',**values}
 except Exception:
  result={**result,'reason':'BOUNDED_OBSERVATION_OR_OWNER_UNAVAILABLE'}
 finally:
  observation_deadline=previous
 receipt('resource_points',key,result)
def capture_graphic_page(phase,kind,page,ready=False):
 if not ready:wait_grouped([f'Página {page} / 2',f'Página {page}'],seconds=45,action=False)
 key=f'{phase}-{kind}-p{page}';receipt=capture_reader_failure(key,arm='base' if phase=='base' else 'candidate',graphic=(kind,page))
 report.setdefault('graphic_visual',{})[key]=receipt;checkpoint('GRAPHIC_RECEIPT')
 req(receipt['status']=='CAPTURED_SYNTHETIC_ONLY','Graphic page pixels not captured for independent QA')
 mark(f'{phase}_{kind}_page{page}_labels_and_pixels')
 if kind=='pdf' and page==2:final_graphic_point(phase)
def final_full_swipe():return getattr(a,'final_full_swipe',False)
final_graphic_pages={}
def final_graphic_turn(arm,kind,current,next_page):
 req(final_full_swipe() and a.multi_format and kind in ('pdf','cbz') and arm in ('base','candidate') and phase==arm+'_'+kind,'Unexpected final graphic phase')
 key=f'{arm}-{kind}-{current}-to-{next_page}';apk_arm='base' if arm=='base' else 'candidate'
 verify_prompt_isolation(apk_arm);verify_multi_fixture_pins()
 pid=adb('shell','pidof',P);req(re.fullmatch(r'\d+',pid) and foreground({P}),'Final graphic owner not verified')
 def owner():
  req(foreground({P}) and adb('shell','pidof',P)==pid and phase==arm+'_'+kind,'Final graphic owner changed')
 def swipe():
  return graphic_swipe_snapshot(nodes({P}),viewport(),effective_density(adb('shell','wm','density')),kind,current,next_page)
 def button():
  ns=nodes({P});view=viewport()
  try:return graphic_arrow_snapshot(ns,view,kind,current,next_page)
  except WitnessError as ex:
   labels=('Cerrar PDF' if kind=='pdf' else 'Cerrar cómic','Página anterior','Página siguiente','Ir a página','Luminosidad',f'Página {current} / 2')
   rects={label:[swipe_permille(valid_bounds(n.get('bounds',''),view),view) for n in graphic_visible_nodes(ns,view,label)][:4] for label in labels}
   raise GraphicSwipeRejected(str(ex),{'scope_counts':graphic_scope_counts(ns,view),'known_control_rects_permille':rects}) from ex
 attempts={};selected=None;witness=None
 # Both branches are strictly observations before any input. There is no
 # fall-through from the single input or its postcondition path.
 for name,observe in (('swipe',swipe),('guarded_button',button)):
  owner()
  try:
   first=observe();second=observe()
   if first!=second:raise WitnessError('FINAL_GRAPHIC_GEOMETRY_CHANGED')
  except GraphicSwipeRejected as ex:
   attempts[name]={'status':'PREACTION_REJECTED','reason':str(ex),**ex.diagnostic};continue
  except (WitnessError,ET.ParseError,subprocess.SubprocessError) as ex:
   reason=str(ex) if isinstance(ex,WitnessError) else 'FINAL_GRAPHIC_OBSERVATION_UNAVAILABLE'
   attempts[name]={'status':'PREACTION_REJECTED','reason':reason};continue
  owner();selected=name;witness=second;break
 if selected is None:
  owner();req(graphic_scope(nodes({P}),viewport(),kind,current),'Current graphic page not verified after preaction rejection')
  verify_prompt_isolation(apk_arm);owner()
  receipt('final_graphic_actions',key,{'status':'NOT_RUN_PREACTION_UNAVAILABLE','from_page':current,'to_page':next_page,'retained_page':current,'attempts':attempts})
  set_step(key,'NOT_RUN_PREACTION_UNAVAILABLE');return False
 verify_prompt_isolation(apk_arm);owner()
 if selected=='swipe':
  geometry=witness['diagnostic'];args=('swipe',*(str(v) for v in witness['points']),'350');button_status='NOT_RUN_PRIMARY_SWIPE_PROFILE'
 else:
  geometry=graphic_geometry_receipt(witness);x,y,z,w=witness['hit'];args=('tap',str((x+z)//2),str((y+w)//2));button_status='GUARDED_BUTTON_SELECTED'
 evidence={'status':'PRE_INPUT_VERIFIED','input':selected,'from_page':current,'to_page':next_page,'button_guard':button_status,'attempts':attempts,**geometry}
 receipt('final_graphic_actions',key,evidence)
 owner()
 try:adb('shell','input',*args)
 except (RuntimeError,subprocess.SubprocessError):
  receipt('final_graphic_actions',key,{**evidence,'status':'INPUT_FAILED_NO_RETRY'});raise
 until=time.monotonic()+45;counts={};last={}
 while time.monotonic()<until:
  try:owner()
  except RuntimeError:
   receipt('final_graphic_actions',key,{**evidence,'status':'POST_OWNER_UNVERIFIED_NO_RETRY'});raise
  try:
   ns=nodes({P});view=viewport();last=graphic_scope_counts(ns,view)
   if graphic_scope(ns,view,kind,next_page):
    try:verify_prompt_isolation(apk_arm);owner()
    except RuntimeError:
     receipt('final_graphic_actions',key,{**evidence,'status':'POST_ISOLATION_OR_OWNER_UNVERIFIED_NO_RETRY'});raise
    receipt('final_graphic_actions',key,{**evidence,'status':'POST_PAGE_VERIFIED','graphic_scope_counts':last});return True
   reason='FINAL_GRAPHIC_POST_SCOPE_NOT_VERIFIED'
  except WitnessError as ex:reason=str(ex)
  except (ET.ParseError,subprocess.SubprocessError):reason='FINAL_GRAPHIC_POST_OBSERVATION_UNAVAILABLE'
  counts[reason]=counts.get(reason,0)+1;time.sleep(.5)
 receipt('final_graphic_actions',key,{**evidence,'status':'POST_PAGE_UNVERIFIED_NO_RETRY','observations':counts,'graphic_scope_counts':last})
 raise RuntimeError('Expected graphic page not verified after single final input')
def read_final_graphic(arm,kind):
 record=final_graphic_pages.setdefault(kind,{})
 if arm=='base':
  capture_graphic_page(arm,kind,1)
  changed=final_graphic_turn(arm,kind,1,2)
  if changed:capture_graphic_page(arm,kind,2,ready=True)
  record['base_seeded_page']=2 if changed else 1
 elif arm=='candidate':
  initial=record['base_seeded_page'];capture_graphic_page(arm,kind,initial)
  mark(arm+'_'+kind+'_seeded_page_retained')
  if initial==2:mark(arm+'_'+kind+'_page2_progress_retained')
  current=initial
  # A's two rejected preconditions cannot certify an A turn. Keep its
  # actual seeded page through cold rather than retry the unavailable route.
  if initial==1:set_step(arm+'_'+kind+'_navigation','NOT_RUN_BASE_PREACTION_UNAVAILABLE')
  else:
   if final_graphic_turn(arm,kind,initial,3-initial):
    current=3-initial;capture_graphic_page(arm,kind,current,ready=True)
    if final_graphic_turn(arm,kind,current,initial):current=initial;mark(arm+'_'+kind+'_page2_restored')
  record['candidate_last_page']=current
 else:
  expected=record['candidate_last_page'];capture_graphic_page(arm,kind,expected)
  mark(arm+'_'+kind+'_last_witnessed_page_retained')
  if expected==2:mark(arm+'_'+kind+'_page2_progress_retained')
 receipt('final_graphic_pages',kind,dict(record))
def read_multi_kind(phase,kind):
 open_grouped_book(kind)
 title=MULTI_SPECS[kind][2];click('Abrir ficha de '+title,seconds=45)
 if kind=='cbz' and phase!='base':
  if collection_confirmed:mark(phase+'_cbz_collection_retained')
  else:set_step(phase+'_cbz_collection_retained','NOT_RUN_PRECONFIRM_WITNESS_UNAVAILABLE')
 click('Leer');mark(phase+'_'+kind+'_read_tapped')
 if kind in ('txt','epub'):
  expected,body=fixture_text(kind);key=phase+'-'+kind
  if phase=='base':
   verify_frozen_text(key,title,expected,capture=True)
   mark(phase+'_'+kind+'_reader_body');exact=True
  else:
   visible('Texto del libro',seconds=45);mark(phase+'_'+kind+'_reader_body')
   exact=verify_reader_text(key,expected,title=title,fixture=body,force_visual=True)
  set_step(phase+'_'+kind+'_text','PASS' if exact else 'PARTIAL_AX_TEXT_UNAVAILABLE')
  if kind=='txt':txt_bookmark(phase,expected,create=phase=='base')
 elif final_full_swipe():read_final_graphic(phase,kind)
 else:
  # A writes page 2, B must reopen on page 2 without manual seeking. Cold
  # checks persisted page 2 again; B also renders both pages before restart.
  initial=1 if phase=='base' else 2
  capture_graphic_page(phase,kind,initial)
  if phase=='base':
   graphic_turn(phase,kind,1,2);capture_graphic_page(phase,kind,2,ready=True)
  elif phase=='candidate':
   graphic_turn(phase,kind,2,1);capture_graphic_page(phase,kind,1,ready=True)
   graphic_turn(phase,kind,1,2);mark(phase+'_'+kind+'_page2_restored')
  if (kind=='pdf' or kind in CBR_EXPECTED) and phase!='base':mark(phase+'_'+kind+'_page2_progress_retained')
 if not (phase=='candidate_cold' and kind=='epub'):leave_reader_to_room(kind,phase)
def run_multi_phase(arm):
 for kind in ((a.cbr_derived,) if a.cbr_derived else ('txt','pdf','cbz','epub')):
  begin_phase(arm+'_'+kind);read_multi_kind(arm,kind)
  receipt('completed_routes',arm+'_'+kind,{'status':'OBSERVATIONS_COMPLETE'})

# Optional focused route: exact A/B package, single TXT, no credential input,
# no network grants, no historical marker/probe bindings.
class PreferenceUnavailable(RuntimeError):pass
preference_baseline={}
def own_visible_nodes(ns,view):
 return [n for n in ns if n.get('package')==P and n.get('visible-to-user','').strip().casefold()!='false' and valid_bounds(n.get('bounds',''),view)]
def exact_pref_node(ns,view,label,klass=None):
 hits=[n for n in own_visible_nodes(ns,view) if label.casefold() in {n.get(k,'').strip().casefold() for k in ('text','content-desc')} and (klass is None or n.get('class')==klass)]
 if len(hits)!=1:raise PreferenceUnavailable('EXACT_PREFERENCE_NODE_UNAVAILABLE')
 return hits[0]
def checkbox_value(ns,view):
 n=exact_pref_node(ns,view,'Música de fondo','android.widget.CheckBox')
 if n.get('checkable')!='true' or n.get('checked') not in ('true','false'):raise PreferenceUnavailable('CHECKED_STATE_UNAVAILABLE')
 return n.get('checked')=='true'
def observed_pref(read,seconds=15,expected=None):
 until=time.monotonic()+seconds;last=None
 while time.monotonic()<until:
  try:
   last=read(nodes({P}),viewport())
   if expected is None or last==expected:return last
  except (PreferenceUnavailable,WitnessError,ET.ParseError,subprocess.SubprocessError):pass
  time.sleep(.4)
 if last is not None:raise RuntimeError('PREFERENCE_STATE_CONTRADICTION')
 raise PreferenceUnavailable('PREFERENCE_STATE_UNAVAILABLE')
def native_dialog_cancel_target(ns,view):
 # Native AlertDialog with the exact unfilled password prompt; no positive tap.
 exact_pref_node(ns,view,'Conectar biblioteca original')
 exact_pref_node(ns,view,'Introduce tu clave existente. Se envía únicamente al servidor original de Bookhaven mediante HTTPS. No se guarda ni se comparte con la interfaz.')
 negative=exact_pref_node(ns,view,'Cancelar','android.widget.Button')
 positive=exact_pref_node(ns,view,'Conectar','android.widget.Button')
 fields=[n for n in own_visible_nodes(ns,view) if n.get('class')=='android.widget.EditText' and n.get('password')=='true']
 if len(fields)!=1 or fields[0].get('text','').strip() not in ('','Clave original de Bookhaven'):raise PreferenceUnavailable('EMPTY_PASSWORD_UNVERIFIED')
 if negative.get('resource-id','') not in ('','android:id/button2') or positive.get('resource-id','') not in ('','android:id/button1') or negative.get('enabled')!='true' or negative.get('clickable')!='true':raise PreferenceUnavailable('NATIVE_DIALOG_BUTTON_UNVERIFIED')
 cancel=valid_bounds(negative.get('bounds',''),view);confirm=valid_bounds(positive.get('bounds',''),view)
 if not cancel or not confirm:raise PreferenceUnavailable('NATIVE_DIALOG_BUTTON_BOUNDS_UNVERIFIED')
 # hit_intersection intentionally admits only >=8px targets; for safety
 # reject even a one-pixel overlap, while allowing disjoint edge-touch.
 x,y=(cancel[0]+cancel[2])//2,(cancel[1]+cancel[3])//2
 overlaps=max(cancel[0],confirm[0])<min(cancel[2],confirm[2]) and max(cancel[1],confirm[1])<min(cancel[3],confirm[3])
 if overlaps or confirm[0]<=x<confirm[2] and confirm[1]<=y<confirm[3]:raise PreferenceUnavailable('NATIVE_DIALOG_BUTTON_BOUNDS_OVERLAP')
 return cancel
def exact_owned_tap(read,expected_pid=None):
 pid=adb('shell','pidof',P);req(re.fullmatch(r'\d+',pid) and foreground({P}) and (expected_pid is None or pid==expected_pid),'Own input target absent or replaced')
 target=read(nodes({P}),viewport());again=read(nodes({P}),viewport())
 req(target==again and foreground({P}) and adb('shell','pidof',P)==pid,'Target changed before input')
 x,y,z,w=again;adb('shell','input','tap',str((x+z)//2),str((y+w)//2))
def migration_consent_target(ns,view,count,approve):
 req(count==1,'CBR-only consent fixture count differs')
 exact_pref_node(ns,view,'Confirmar biblioteca')
 exact_pref_node(ns,view,f'Se verificaron los datos de {count} libro(s) en esta versión de prueba. ¿Confirmas migrar la biblioteca?')
 negative=exact_pref_node(ns,view,'Cancelar','android.widget.Button')
 positive=exact_pref_node(ns,view,'Confirmar','android.widget.Button')
 for node,button in ((negative,'android:id/button2'),(positive,'android:id/button1')):
  if node.get('resource-id','') not in ('',button) or node.get('enabled')!='true' or node.get('clickable')!='true':raise PreferenceUnavailable('MIGRATION_CONSENT_BUTTON_UNVERIFIED')
 cancel=valid_bounds(negative.get('bounds',''),view);confirm=valid_bounds(positive.get('bounds',''),view)
 if not cancel or not confirm:raise PreferenceUnavailable('MIGRATION_CONSENT_BOUNDS_UNVERIFIED')
 if max(cancel[0],confirm[0])<min(cancel[2],confirm[2]) and max(cancel[1],confirm[1])<min(cancel[3],confirm[3]):raise PreferenceUnavailable('MIGRATION_CONSENT_BOUNDS_OVERLAP')
 return confirm if approve else cancel
def migration_refusal_scope(ns,view):
 exact_pref_node(ns,view,'Migrar biblioteca')
 exact_pref_node(ns,view,'Migración no autorizada; biblioteca anterior intacta.')
 retry=candidate_from_snapshot(['Verificar y migrar'],{P},True,ns,view)[1]
 if any(graphic_visible_nodes(ns,view,label) for label in ('Confirmar biblioteca','Luna del librero','Colecciones','Colecciones / Fixture','Cerrar cómic','Texto del libro','Abrir ficha de '+MULTI_SPECS[a.cbr_derived][2])):raise PreferenceUnavailable('MIGRATION_REFUSAL_SCOPE_CONTRADICTION')
 if any(n.get('resource-id','') in ('android:id/button1','android:id/button2') or n.get('class')=='android.widget.Button' and n.get('text','').strip().casefold()=='confirmar' for n in own_visible_nodes(ns,view)):raise PreferenceUnavailable('MIGRATION_NATIVE_DIALOG_STILL_VISIBLE')
 return retry
def cbr_migration_cancel_retry(count):
 req(a.cbr_derived=='rar4' and not a.preferences and not a.multi_format and count==1,'Unadmitted CBR cancel profile')
 verify_prompt_isolation('candidate')
 pid=adb('shell','pidof',P);req(re.fullmatch(r'\d+',pid) and foreground({P}),'Migration owner unavailable')
 negative=lambda ns,view:migration_consent_target(ns,view,count,False)
 positive=lambda ns,view:migration_consent_target(ns,view,count,True)
 observed_pref(negative,seconds=25)
 exact_owned_tap(negative,expected_pid=pid)
 receipt('migration_consent','cancel',{'status':'NATIVE_NEGATIVE_TAPPED','count':count})
 observed_pref(migration_refusal_scope,seconds=35)
 req(foreground({P}) and adb('shell','pidof',P)==pid,'Migration owner changed after refusal')
 verify_prompt_isolation('candidate')
 mark('native_migration_refusal_retry_available')
 exact_owned_tap(migration_refusal_scope,expected_pid=pid)
 observed_pref(positive,seconds=60)
 req(foreground({P}) and adb('shell','pidof',P)==pid,'Migration owner changed during retry')
 verify_prompt_isolation('candidate')
 exact_owned_tap(positive,expected_pid=pid)
 req(foreground({P}) and adb('shell','pidof',P)==pid,'Migration owner changed after retry positive')
 verify_prompt_isolation('candidate')
 receipt('migration_consent','retry',{'status':'NATIVE_POSITIVE_TAPPED_AFTER_REFUSAL','count':count})
def verify_prompt_isolation(arm):
 expected=A if arm=='base' else B
 req(installed_hash()==expected['apk_sha256'],'Drive prompt APK changed')
 counts=adb('shell',"dumpsys account | grep -E '^ *Accounts: [0-9]+$'").splitlines()
 req(counts and all(re.fullmatch(r'\s*Accounts: 0',x) for x in counts),'Drive prompt account scope changed')
 req(adb('shell','settings','get','global','airplane_mode_on')=='1' and adb('shell','settings','get','global','wifi_on')=='0' and adb('shell','settings','get','global','mobile_data')=='0','Drive prompt isolation changed')
def prefs_only():return a.preferences and not a.cbr_derived and not a.multi_format
def no_native_prompt(ns,view):
 hits=[n for n in own_visible_nodes(ns,view) if n.get('class')=='android.widget.EditText' and n.get('password')=='true' or n.get('resource-id','') in ('android:id/button1','android:id/button2')]
 if hits or graphic_visible_nodes(ns,view,'Conectar biblioteca original'):raise PreferenceUnavailable('NATIVE_PROMPT_STILL_VISIBLE')
def drive_web_refusal_scope(ns,view):
 no_native_prompt(ns,view)
 # Actual A/B web dialog persists after native dismissal; underlying shelf is inert.
 roots=graphic_visible_nodes(ns,view,'Catálogo Drive')
 required=[exact_pref_node(ns,view,label) for label in ('Conexión cancelada; no se envió la clave.','0 disponibles · 0 descargados','Mi Drive','Cerrar catálogo Drive')]
 close=candidate_from_snapshot(['Cerrar catálogo Drive'],{P},True,ns,view)[1]
 controls=[]
 for label in ('Buscar en catálogo','Actualizar catálogo Drive','Descargar seleccionados'):
  node=exact_pref_node(ns,view,label);rect=valid_bounds(node.get('bounds',''),view)
  if not rect:raise PreferenceUnavailable('DRIVE_WEB_CONTROL_BOUNDS_UNVERIFIED')
  if label=='Descargar seleccionados' and node.get('enabled')!='false':raise PreferenceUnavailable('DRIVE_DOWNLOAD_NOT_DISABLED')
  controls.append(rect);required.append(node)
 scopes=[root for root in roots if all(node is not root and node in set(root.iter('node')) for node in required)]
 if len(scopes)!=1:raise PreferenceUnavailable('DRIVE_WEB_CATALOG_SCOPE_UNVERIFIED')
 if any(any_overlap(close,other) for other in controls):raise PreferenceUnavailable('DRIVE_WEB_CLOSE_OVERLAP')
 return close
def drive_local_shelf_scope(ns,view):
 no_native_prompt(ns,view)
 if any(graphic_visible_nodes(ns,view,label) for label in ('Catálogo Drive','Cerrar catálogo Drive','Conexión cancelada; no se envió la clave.','Descargar seleccionados')):raise PreferenceUnavailable('DRIVE_WEB_CATALOG_STILL_VISIBLE')
 candidate_from_snapshot(['Abrir ficha de g12-h2-new'],{P},True,ns,view)
 return True
def prefs_drive_cancel(arm):
 req(prefs_only() and arm in ('base','candidate'),'Unadmitted preference Drive route')
 verify_prompt_isolation(arm);req(sha(a.fixture)==HASH,'Preference fixture changed')
 pid=adb('shell','pidof',P);req(re.fullmatch(r'\d+',pid) and foreground({P}),'Drive owner unavailable')
 exact_owned_tap(lambda ns,view:candidate_from_snapshot(['Importar desde Drive'],{P},True,ns,view)[1],expected_pid=pid)
 observed_pref(native_dialog_cancel_target,seconds=25)
 exact_owned_tap(native_dialog_cancel_target,expected_pid=pid)
 receipt('drive_cancel_route',arm,{'status':'NATIVE_NEGATIVE_TAPPED'})
 observed_pref(drive_web_refusal_scope,seconds=35)
 verify_prompt_isolation(arm);req(foreground({P}) and adb('shell','pidof',P)==pid,'Drive owner changed')
 mark(arm+'_drive_web_refusal_verified')
 exact_owned_tap(drive_web_refusal_scope,expected_pid=pid)
 observed_pref(drive_local_shelf_scope,seconds=35,expected=True)
 verify_prompt_isolation(arm);req(foreground({P}) and adb('shell','pidof',P)==pid,'Drive owner changed')
 mark(arm+'_drive_empty_prompt_cancel_shelf_retained')
def prefs_music_visual_scope(ns,view):
 no_native_prompt(ns,view)
 exact_pref_node(ns,view,'Sonido de la sala')
 controls=[exact_pref_node(ns,view,x) for x in ('Música de fondo','Tema musical')]
 bounds=[valid_bounds(n.get('bounds',''),view) for n in controls]
 if any_overlap(*bounds):raise PreferenceUnavailable('MUSIC_SETTINGS_SCOPE_OVERLAP')
 return tuple(bounds)
def prefs_theme_scope(ns,view):
 no_native_prompt(ns,view)
 exact_pref_node(ns,view,'Lector de g12-h2-new')
 exact_pref_node(ns,view,'Tamaño de letra')
 labels=('Claro','Sepia','Oscuro','Ocultar panel')
 rects={label:candidate_from_snapshot([label],{P},True,ns,view)[1] for label in labels}
 if any(any_overlap(v,w) for i,v in enumerate(rects.values()) for w in tuple(rects.values())[i+1:]):raise PreferenceUnavailable('THEME_SETTINGS_SCOPE_OVERLAP')
 return rects
PREFS_VISUAL_KEYS={arm+'-music' for arm in MULTI_PHASES}|{'base-theme-before','base-theme-after','candidate-theme','candidate_cold-theme'}
def capture_prefs_visual(arm,key,scope):
 if not prefs_only() or key not in PREFS_VISUAL_KEYS or not key.startswith(arm+'-') or os.environ.get('GITHUB_ACTIONS')!='true' or a.avd_name!='BookHavenLabCI35' or report['steps'].get('preflight')!='PASS':return {'status':'NOT_RUN'}
 apk_arm='base' if arm=='base' else 'candidate'
 try:
  req(sha(a.fixture)==HASH,'Preference fixture changed');verify_prompt_isolation(apk_arm)
  pid=adb('shell','pidof',P);req(re.fullmatch(r'\d+',pid) and foreground({P}),'Preference capture owner unavailable')
  first=scope(nodes({P}),viewport())
  png=bounded_output([a.adb,'-P',str(a.adb_port),'-s',a.serial,'exec-out','screencap','-p'],15)
  verify_prompt_isolation(apk_arm)
  req(foreground({P}) and adb('shell','pidof',P)==pid and scope(nodes({P}),viewport())==first and foreground({P}) and adb('shell','pidof',P)==pid,'Preference capture scope changed')
  req(png[:8]==b'\x89PNG\r\n\x1a\n' and len(png)<=8*1024*1024,'Invalid screenshot')
  req(len(report.get('preference_visual',{}))<len(PREFS_VISUAL_KEYS),'Preference screenshot budget exceeded')
  file=report_file.parent/('failure-'+key+'-reader.png');file.parent.mkdir(parents=True,exist_ok=True)
  with file.open('xb') as f:f.write(png);f.flush();os.fsync(f.fileno())
  return {'status':'CAPTURED_SYNTHETIC_ONLY','name':file.name,'sha256':hashlib.sha256(png).hexdigest()}
 except (RuntimeError,subprocess.SubprocessError,ET.ParseError,OSError):return {'status':'NOT_RUN_SCOPE_UNAVAILABLE'}
def prefs_visual(arm,key,scope):
 result=capture_prefs_visual(arm,key,scope);receipt('preference_visual',key,result)
 return result['status']=='CAPTURED_SYNTHETIC_ONLY'
def prefs_music_only(arm,enabled):
 if enabled is None:
  prefs_visual(arm,arm+'-music',prefs_music_visual_scope)
  return
 if arm=='base':
  req(enabled is True,'Unexpected fresh A music state')
  def checked_target(ns,view):
   prefs_music_visual_scope(ns,view)
   if checkbox_value(ns,view) is not True:raise PreferenceUnavailable('MUSIC_INITIAL_CHECKED_UNVERIFIED')
   return candidate_from_snapshot(['Música de fondo'],{P},True,ns,view)[1]
  exact_owned_tap(checked_target)
  observed_pref(checkbox_value,expected=False);preference_baseline['music']=False;mark(arm+'_music_checkbox')
 elif 'music' in preference_baseline:
  req(enabled==False,'Music preference did not survive update/restart');mark(arm+'_music_checkbox')
 else:
  set_step(arm+'_music_checkbox','NOT_RUN_BASE_WITNESS_MISSING')
 if 'music' in preference_baseline:native_audio_observation(arm,False)
def prefs_theme_only(arm):
 try:scope=observed_pref(prefs_theme_scope,seconds=15)
 except PreferenceUnavailable:
  set_step(arm+'_reader_theme','NOT_RUN_EXACT_THEME_SCOPE_UNAVAILABLE');return
 try:value=observed_pref(theme_value,seconds=12)
 except PreferenceUnavailable:value=None
 if arm=='base':
  if value is not None:req(value=='Sepia','Unexpected fresh A reader theme')
  if value is None and not prefs_visual(arm,'base-theme-before',prefs_theme_scope):
   set_step(arm+'_reader_theme','NOT_RUN_PREACTION_VISUAL_UNAVAILABLE');return
  # Explicit value setter, never a toggle, same exact pane and distinct controls.
  exact_owned_tap(lambda ns,view:prefs_theme_scope(ns,view)['Oscuro'])
  try:observed_pref(theme_value,seconds=12,expected='Oscuro')
  except PreferenceUnavailable:after_machine=False
  else:after_machine=True
  if value is not None and after_machine:preference_baseline['theme']='Oscuro';mark(arm+'_reader_theme')
  else:
   captured=prefs_visual(arm,'base-theme-after',prefs_theme_scope)
   preference_baseline['theme_visual_target']='Oscuro'
   set_step(arm+'_reader_theme','VISUAL_REVIEW_PENDING' if captured else 'NOT_RUN_POSTACTION_VISUAL_UNAVAILABLE')
 elif 'theme' in preference_baseline and value is not None:
  req(value==preference_baseline['theme'],'Reader theme migration mismatch');mark(arm+'_reader_theme')
 elif 'theme' in preference_baseline or 'theme_visual_target' in preference_baseline:
  if value is not None:req(value=='Oscuro','Reader theme migration mismatch')
  captured=prefs_visual(arm,arm+'-theme',prefs_theme_scope)
  set_step(arm+'_reader_theme','VISUAL_REVIEW_PENDING' if captured else 'NOT_RUN_POSTACTION_VISUAL_UNAVAILABLE')
 else:set_step(arm+'_reader_theme','NOT_RUN_BASE_WITNESS_MISSING')
def drive_prompt_cancel(arm):
 if prefs_only():return prefs_drive_cancel(arm)
 verify_prompt_isolation(arm)
 click('Importar desde Drive')
 observed_pref(native_dialog_cancel_target,seconds=25)
 exact_owned_tap(native_dialog_cancel_target)
 def closed(ns,view):
  if any('Conectar biblioteca original' in reader_labels(n) for n in own_visible_nodes(ns,view)):raise PreferenceUnavailable('DIALOG_STILL_VISIBLE')
  if a.cbr_derived:return focused_root_witness(ns,view)
  candidate_from_snapshot(['Abrir ficha de g12-h2-new'],{P},True,ns,view)
  return True
 observed_pref(closed,seconds=35,expected=True)
 verify_prompt_isolation(arm)
 if a.cbr_derived:
  # Separate navigation witnesses in each group, then return to the root;
  # the two book titles cannot legitimately coexist in one grouped view.
  for kind in ('txt',a.cbr_derived):
   focused_enter_group(kind);focused_back_to_root(kind)
  verify_prompt_isolation(arm)
 mark(arm+'_drive_empty_prompt_cancel_shelf_retained')
def settings_scope():
 wait_grouped(['Sala','Biblioteca','Ajustes'],seconds=35);click('Ajustes')
 visible('Sonido de la sala',seconds=25)
def track_popup(ns,view):
 parents={c:p for p in ns for c in p};rows={}
 for label in ('Herbs on the Windowsill','The Snow Queen'):
  n=exact_pref_node(ns,view,label,'android.widget.CheckedTextView')
  parent=parents.get(n)
  while parent is not None and parent.get('class')!='android.widget.ListView':parent=parents.get(parent)
  bounds=valid_bounds(n.get('bounds',''),view);pb=valid_bounds(parent.get('bounds',''),view) if parent is not None else None
  if parent is None or parent.get('package')!=P or parent.get('visible-to-user','').casefold()=='false' or not pb or hit_intersection(bounds,pb)!=bounds or n.get('enabled')!='true' or n.get('checkable')!='true' or n.get('checked') not in ('true','false'):raise PreferenceUnavailable('NATIVE_TRACK_POPUP_UNVERIFIED')
  rows[label]=(bounds,n.get('checked')=='true')
 if sum(v[1] for v in rows.values())!=1 or len({v[0] for v in rows.values()})!=2:raise PreferenceUnavailable('TRACK_SELECTION_UNVERIFIED')
 return rows
def track_value():
 click('Tema musical')
 rows=observed_pref(track_popup,seconds=15)
 return next(k for k,v in rows.items() if v[1])
def dismiss_track_popup():
 # Reversible Back only when the exact native options are still in scope.
 observed_pref(track_popup,seconds=10);own_back(adb('shell','pidof',P))
 visible('Sonido de la sala',seconds=20)
def track_preference(arm):
 try:find('Tema musical',seconds=12)
 except LookupFailure:
  set_step(arm+'_track','NOT_RUN_AX_CONTROL_UNAVAILABLE');return
 selected=track_value()
 if arm=='base':
  req(selected=='Herbs on the Windowsill','Unexpected fresh A track')
  if selected!='The Snow Queen':
   exact_owned_tap(lambda ns,view:track_popup(ns,view)['The Snow Queen'][0])
   visible('Sonido de la sala',seconds=20)
   selected=track_value()
  req(selected=='The Snow Queen','Track selection did not persist')
  preference_baseline['track']=selected
 elif 'track' in preference_baseline: req(selected==preference_baseline['track'],'Track migration mismatch')
 else:
  dismiss_track_popup();set_step(arm+'_track','NOT_RUN_BASE_WITNESS_MISSING');return
 dismiss_track_popup();mark(arm+'_track')
def native_music_state(raw,uid,pid):
 # Only exact owner MediaPlayer + USAGE_GAME lines, no raw dumps persisted.
 matches=[]
 for line in raw.splitlines():
  owner=re.search(r'\bu/pid:\s*(\d+)/(\d+)\b',line)
  state=re.search(r'\bstate:\s*(started|paused|stopped)\b',line)
  if owner and state and owner.groups()==(uid,pid) and re.search(r'\btype:\s*android\.media\.MediaPlayer\b',line) and re.search(r'\busage=USAGE_GAME\b',line):matches.append(state.group(1))
 return matches[0] if len(matches)==1 else None
def native_audio_observation(arm,enabled):
 try:
  owner=re.fullmatch(r'package:'+re.escape(P)+r' uid:(\d+)',adb('shell','pm','list','packages','-U',P).strip())
  pid=adb('shell','pidof',P)
  if not owner or not re.fullmatch(r'\d+',pid) or not foreground({P}):raise PreferenceUnavailable('MEDIA_OWNER_UNVERIFIED')
  state=native_music_state(adb('shell','dumpsys','audio',timeout=8),owner.group(1),pid)
  if state is None or not foreground({P}) or adb('shell','pidof',P)!=pid:raise PreferenceUnavailable('MEDIA_STATE_UNVERIFIED')
  receipt('native_music_observation',arm,{'status':'OBSERVED_OWNER_STATE','state':state,'expected_enabled':enabled,'acoustic':'NOT_RUN'})
 except (PreferenceUnavailable,subprocess.SubprocessError):set_step(arm+'_native_music','NOT_RUN_SYSTEM_WITNESS_UNAVAILABLE')
def music_preference(arm):
 settings_scope()
 try:enabled=observed_pref(checkbox_value,seconds=15)
 except PreferenceUnavailable:
  set_step(arm+'_music_checkbox','NOT_RUN_AX_CHECKED_UNAVAILABLE');enabled=None
 if prefs_only():prefs_music_only(arm,enabled)
 elif enabled is not None:
  if arm=='base':
   req(enabled is True,'Unexpected fresh A music state');click('Música de fondo');observed_pref(checkbox_value,expected=False)
   preference_baseline['music']=False;mark(arm+'_music_checkbox');native_audio_observation(arm,False)
  elif 'music' in preference_baseline and (arm!='candidate_cold' or report['steps'].get('candidate_music_enabled')=='PASS'):
   expected=arm=='candidate_cold'
   req(enabled==expected,'Music preference did not survive update/restart')
   mark(arm+'_music_checkbox')
   if arm=='candidate':
    click('Música de fondo');observed_pref(checkbox_value,expected=True);mark('candidate_music_enabled')
   native_audio_observation(arm,True)
  else:set_step(arm+'_music_checkbox','NOT_RUN_BASE_WITNESS_MISSING')
 track_preference(arm)
 # Return only from witnessed settings; no coordinate scrolling or private state read.
 visible('Sonido de la sala',seconds=15);own_back(adb('shell','pidof',P));wait_grouped(['Sala','Biblioteca','Ajustes'])
def theme_value(ns,view):
 selected=[]
 for name in ('Claro','Sepia','Oscuro'):
  n=exact_pref_node(ns,view,name)
  if n.get('checkable')=='true' and n.get('checked') in ('true','false'):on=n.get('checked')=='true'
  elif n.get('selected') in ('true','false'):on=n.get('selected')=='true'
  else:raise PreferenceUnavailable('THEME_SELECTION_UNVERIFIED')
  if on:selected.append(name)
 if len(selected)!=1:raise PreferenceUnavailable('THEME_SELECTION_UNVERIFIED')
 return selected[0]
def reader_preferences(arm):
 open_grouped_book('txt');click('Abrir ficha de g12-h2-new');click('Leer')
 expected,body=fixture_text('txt')
 if arm=='base':
  verify_frozen_text('base-prefs',MULTI_SPECS['txt'][2],expected)
  if prefs_only():mark(arm+'_prefs_exact_txt')
 else:
  visible('Texto del libro',seconds=45)
  region,scope=exact_reader_region(nodes({P}),viewport(),MULTI_SPECS['txt'][2]);req(region is not None and scope['reader_scope_verified'],'Reader scope unverified')
  if prefs_only():
   exact=verify_reader_text(arm,expected,title=MULTI_SPECS['txt'][2],fixture=body)
   set_step(arm+'_prefs_exact_txt','PASS' if exact else 'VISUAL_REVIEW_PENDING')
 mark(arm+'_prefs_reader_opened')
 try:find('Ajustes de lectura',seconds=4)
 except LookupFailure as ex:
  req('AMBIGUOUS_TARGET' not in ex.diagnostic['observations'],'Ambiguous reader settings control')
  reader_center_tap(MULTI_SPECS['txt'][2],arm,expected)
 click('Ajustes de lectura')
 if prefs_only():prefs_theme_only(arm)
 else:
  try:value=observed_pref(theme_value,seconds=12)
  except PreferenceUnavailable:set_step(arm+'_reader_theme','NOT_RUN_AX_SELECTED_UNAVAILABLE')
  else:
   if arm=='base':
    req(value=='Sepia','Unexpected fresh A reader theme');click('Oscuro');observed_pref(theme_value,expected='Oscuro')
    preference_baseline['theme']='Oscuro';mark(arm+'_reader_theme')
   elif 'theme' in preference_baseline:
    req(value==preference_baseline['theme'],'Reader theme migration mismatch');mark(arm+'_reader_theme')
   else:set_step(arm+'_reader_theme','NOT_RUN_BASE_WITNESS_MISSING')
 # UIAutomator XML does not establish a numeric range value. No guessed drag.
 set_step(arm+'_reader_slider','NOT_RUN_NO_EXACT_RANGE_VALUE_ORACLE')
 click('Ocultar panel')
 if prefs_only():txt_bookmark(arm,expected,create=arm=='base')
 if arm!='candidate_cold':leave_reader_to_room('txt',arm)
def run_preferences_phase(arm,library_open=False):
 if prefs_only():
  if library_open:leave_library()
  begin_phase(arm+'_music_preferences');music_preference(arm)
  begin_phase(arm+'_reader_preferences');reader_preferences(arm)
  if arm!='candidate_cold':
   begin_phase(arm+'_drive_prompt_cancel');room_and_library();drive_prompt_cancel(arm);leave_library()
  else:set_step(arm+'_drive_empty_prompt_cancel_shelf_retained','NOT_RUN_REPEAT_NOT_REQUIRED')
  receipt('completed_routes',arm+'_preferences',{'status':'OBSERVATIONS_COMPLETE'});return
 if a.cbr_derived and arm=='base':
  # Preserve independent reversible preference evidence before a CBR read
  # can fail; the library starts in the room after the two SAF imports.
  req(not library_open,'Focused combined preferences require room start')
  begin_phase(arm+'_music_preferences');music_preference(arm)
  begin_phase(arm+'_reader_preferences');reader_preferences(arm)
  begin_phase(arm+'_drive_prompt_cancel');room_and_library();drive_prompt_cancel(arm);leave_library()
  receipt('completed_routes',arm+'_preferences',{'status':'OBSERVATIONS_COMPLETE'})
  return
 begin_phase(arm+'_drive_prompt_cancel')
 if not library_open:room_and_library()
 drive_prompt_cancel(arm);leave_library()
 begin_phase(arm+'_music_preferences');music_preference(arm)
 begin_phase(arm+'_reader_preferences');reader_preferences(arm)
 receipt('completed_routes',arm+'_preferences',{'status':'OBSERVATIONS_COMPLETE'})

def focused_library_counts(ns,view):
 labels=('Luna del librero','Importar desde dispositivo','Colecciones','Colecciones / Fixture','Colecciones / Sin colección','Volver a colección anterior','Abrir colección Fixture','Abrir colección Sin colección','Abrir ficha de QA RAR4','Abrir ficha de QA RAR5','Abrir ficha de g12-h2-new')
 return {label:len(graphic_visible_nodes(ns,view,label)) for label in labels}
def focused_library_capture_scope(ns,view):
 counts=focused_library_counts(ns,view)
 if counts['Luna del librero']!=1 or sum(counts[x] for x in ('Colecciones','Colecciones / Fixture','Colecciones / Sin colección'))!=1:return None
 if any(graphic_visible_nodes(ns,view,label) for label in ('Conectar biblioteca original','Lector de g12-h2-new','Texto del libro','Cerrar PDF','Cerrar cómic')):return None
 if any(n.get('class')=='android.widget.EditText' and n.get('password')=='true' for n in own_visible_nodes(ns,view)):return None
 return counts
def capture_focused_library_failure():
 # Only exact isolated source, original pinned synthetic fixtures, known
 # library view before/after capture; never raw AX or a password/dialog.
 if not a.cbr_derived or os.environ.get('GITHUB_ACTIONS')!='true' or a.avd_name!='BookHavenLabCI35' or report['steps'].get('preflight')!='PASS':return
 arm='base' if phase.startswith('base_') else 'candidate'
 allowed={p+'_'+k for p in MULTI_PHASES for k in (a.cbr_derived,'reader_preferences','drive_prompt_cancel')}
 if phase not in allowed or report['steps'].get(phase+'_read_tapped')=='PASS' or deadline-time.monotonic()<45:return
 try:
  verify_prompt_isolation(arm);verify_multi_fixture_pins()
  pid=adb('shell','pidof',P);req(re.fullmatch(r'\d+',pid) and foreground({P}) and not foreground(DOC),'Library diagnostic owner unverified')
  before=focused_library_capture_scope(nodes({P}),viewport());req(before is not None,'Library diagnostic scope unverified')
  png=bounded_output([a.adb,'-P',str(a.adb_port),'-s',a.serial,'exec-out','screencap','-p'],15)
  verify_prompt_isolation(arm);req(foreground({P}) and adb('shell','pidof',P)==pid,'Library capture owner changed')
  after=focused_library_capture_scope(nodes({P}),viewport());req(after==before,'Library capture scope changed')
  req(png[:8]==b'\x89PNG\r\n\x1a\n' and len(png)<=8*1024*1024,'Invalid diagnostic screenshot')
  file=report_file.parent/('failure-'+phase+'-library-reader.png')
  with file.open('xb') as f:f.write(png);f.flush();os.fsync(f.fileno())
  receipt('library_diagnostic',phase,{'status':'CAPTURED_SYNTHETIC_ONLY','name':file.name,'sha256':hashlib.sha256(png).hexdigest(),'known_counts':before})
 except (RuntimeError,subprocess.SubprocessError,ET.ParseError,OSError):
  receipt('library_diagnostic',phase,{'status':'NOT_RUN_SCOPE_UNAVAILABLE'})


class OriginalComplete(BaseException):pass

ORIGINAL_JNI={
 'lib/x86_64/libcbrfd.so':(255720,'787030990303a483c95da7ad18bd55cc128fdaa0529a4fb13c42c433766d2ac7',62),
 'lib/arm64-v8a/libcbrfd.so':(258336,'127a0361c81577de8362cb2439fb9d7a52f8ca6e0b1a61385b091226d1c19ae7',183)}

def verify_original_jni(v,candidate_arm):
 expected=ORIGINAL_JNI if candidate_arm else {}
 req(v.get('jni',{})=={k:{'bytes':n,'sha256':h,'machine':m} for k,(n,h,m) in expected.items()},'Original JNI receipt mismatch')
 with zipfile.ZipFile(v['apk']) as archive:
  entries=[n for n in archive.namelist() if n.startswith('lib/') and not n.endswith('/') or n.endswith('.so')]
  req(len(entries)==len(set(entries)) and set(entries)==set(expected),'Original JNI APK inventory mismatch')
  for name,(size,digest,machine) in expected.items():
   raw=archive.read(name)
   req(len(raw)==size and hashlib.sha256(raw).hexdigest()==digest and raw[:6]==b'\x7fELF\x02\x01' and int.from_bytes(raw[18:20],'little')==machine,'Original JNI APK bytes mismatch')

def original_library_inventory(ns,view):
 blocked=('Recuperar biblioteca','Migrar biblioteca','Verificar y migrar','Retirar importación incompleta','Confirmar biblioteca','Catálogo Drive','Resultados de búsqueda','Página siguiente del librero','Página anterior del librero')
 if any(graphic_visible_nodes(ns,view,x) for x in blocked):raise RuntimeError('ORIGINAL_PENDING_OR_AMBIGUOUS')
 labels=[v for n in own_visible_nodes(ns,view) for v in reader_labels(n) if v]
 cards=sorted(v for v in labels if v.startswith(('Abrir ficha de ','Abrir colección ')))
 crumbs=sorted(v for v in labels if v=='Colecciones' or v.startswith(('Colecciones / ','Cómics / ','Libros / ','Manuales / ')))
 counts=sorted(v for v in labels if re.fullmatch(r'\d+ libros descargados',v))
 return cards,crumbs,counts

def original_shelf_state(ns,view,imported,comic_root=False):
 # No-group fresh demo is flat. Real ComicInfo series creates a grouped
 # root with no leaf-count badge (physical-shelf.mjs renderPager).
 cards,crumbs,counts=original_library_inventory(ns,view)
 if 'Colecciones' not in crumbs:raise WitnessError('ORIGINAL_ROOT_CRUMB_UNVERIFIED')
 if crumbs!=['Colecciones']:raise RuntimeError('ORIGINAL_ROOT_CRUMB_MIXED')
 if any(len(graphic_visible_nodes(ns,view,x))!=1 for x in ('Todos','Libros','Cómics','Manuales')):raise WitnessError('ORIGINAL_ROOT_TABS_UNVERIFIED')
 if not imported:
  if cards!=['Abrir ficha de El búho de la luna'] or counts!=['1 libros descargados']:raise RuntimeError('ORIGINAL_FRESH_SHELF_UNVERIFIED')
  return candidate_from_snapshot(['Importar desde dispositivo'],{P},True,ns,view)[1]
 # While native import is in-flight the exact empty demo may still show;
 # read-only readiness may observe it but never tap or claim an import.
 if cards==['Abrir ficha de El búho de la luna'] and counts==['1 libros descargados']:raise WitnessError('ORIGINAL_IMPORT_NOT_PRESENT')
 expected=['Abrir colección Fixture'] if comic_root else ['Abrir colección Fixture','Abrir colección Sin colección']
 if cards!=expected or counts:raise RuntimeError('ORIGINAL_GROUPED_ROOT_UNVERIFIED')
 targets=[candidate_from_snapshot([label],{P},True,ns,view)[1] for label in expected]
 if not comic_root:
  if any_overlap(*targets):raise RuntimeError('ORIGINAL_ROOT_GROUP_TARGETS_OVERLAP')
  return targets[0]
 todos=candidate_from_snapshot(['Todos'],{P},True,ns,view)[1]
 if any_overlap(todos,targets[0]):raise RuntimeError('ORIGINAL_COMIC_FILTER_TARGETS_OVERLAP')
 return todos

def original_group_state(ns,view,arrival=False,back=False):
 cards,crumbs,counts=original_library_inventory(ns,view)
 expected='Cómics / Fixture' if arrival else 'Colecciones / Fixture'
 if expected not in crumbs:raise WitnessError('ORIGINAL_FIXTURE_CRUMB_UNVERIFIED')
 if crumbs!=[expected]:raise RuntimeError('ORIGINAL_FIXTURE_CRUMB_MIXED')
 if any(graphic_visible_nodes(ns,view,x) for x in ('Todos','Libros','Cómics','Manuales')):raise RuntimeError('ORIGINAL_FIXTURE_ROOT_TABS_VISIBLE')
 if cards!=['Abrir ficha de QA RAR4'] or counts!=['1 libros descargados']:raise RuntimeError('ORIGINAL_FIXTURE_TITLE_OR_COUNT_UNVERIFIED')
 back_rect=candidate_from_snapshot(['Volver a colección anterior'],{P},True,ns,view)[1]
 title_rect=candidate_from_snapshot(['Abrir ficha de QA RAR4'],{P},True,ns,view)[1]
 if any_overlap(back_rect,title_rect):raise RuntimeError('ORIGINAL_FIXTURE_TARGETS_OVERLAP')
 return back_rect if back else title_rect

def original_arrival_state(ns,view):
 # Library arrival may navigate to the imported type + series. This is
 # the exact source route, not a guessed alternative or filename fallback.
 if graphic_visible_nodes(ns,view,'Cómics / Fixture'):
  original_group_state(ns,view,arrival=True,back=True)
  return 'COMIC_ARRIVAL'
 original_shelf_state(ns,view,True)
 return 'TODOS_ROOT'

def original_metadata_target(ns,view,label,read):
 # Exact same scoped selector used for the group witness, plus checked
 # ancestry and hit rectangle. No foreign or unrelated overlapping action.
 rect=read(ns,view)
 hits=graphic_visible_nodes(ns,view,label)
 if len(hits)!=1:raise WitnessError('ORIGINAL_METADATA_TARGET_NOT_UNIQUE')
 leaf=hits[0];parents={c:n for n in ns for c in n};target=leaf
 while target is not None and target.get('clickable')!='true':
  if target.get('package')!=P or target.get('visible-to-user','').casefold()=='false' or target.get('enabled','true')!='true':raise WitnessError('ORIGINAL_METADATA_TARGET_CHAIN')
  target=parents.get(target)
 if target is None or target.get('package')!=P or target.get('enabled')!='true' or target.get('visible-to-user','').casefold()=='false':raise WitnessError('ORIGINAL_METADATA_TARGET_CHAIN')
 if candidate_from_snapshot([label],{P},True,ns,view)!=(P,rect):raise WitnessError('ORIGINAL_METADATA_TARGET_RECT')
 ancestors=set();node=parents.get(target)
 while node is not None:
  b=valid_bounds(node.get('bounds',''),view)
  if node.get('package')!=P or node.get('visible-to-user','').casefold()=='false' or node.get('enabled','true')!='true' or not b or hit_intersection(rect,b)!=rect:raise WitnessError('ORIGINAL_METADATA_TARGET_ANCESTRY')
  ancestors.add(node);node=parents.get(node)
 structural={'android.webkit.WebView','android.view.ViewGroup','android.widget.FrameLayout','android.widget.LinearLayout','android.widget.RelativeLayout','android.widget.ListView','android.widget.GridView'}
 for node in ns:
  if node is target or node.get('visible-to-user','').casefold()=='false':continue
  b=valid_bounds(node.get('bounds',''),view)
  if not b or not any_overlap(rect,b):continue
  if node.get('package')!=P:raise WitnessError('ORIGINAL_METADATA_FOREIGN_OVERLAP')
  if not any(node.get(k)=='true' for k in ('clickable','long-clickable','checkable')):continue
  if node in ancestors and node.get('class') in structural and not node.get('text','').strip() and not node.get('content-desc','').strip() and node.get('long-clickable')!='true' and node.get('checkable')!='true':continue
  raise WitnessError('ORIGINAL_METADATA_ACTIONABLE_OVERLAP')
 return rect

def original_metadata_tap(read,label,expected_pid):
 req(a.cbr_original and re.fullmatch(r'\d+',expected_pid),'ORIGINAL_METADATA_PROFILE_OR_PID')
 def owner():
  req(foreground({P}) and adb('shell','pidof',P)==expected_pid,'ORIGINAL_METADATA_OWNER_CHANGED')
 verify_prompt_isolation('candidate');owner()
 first=original_metadata_target(nodes({P}),viewport(),label,read)
 second=original_metadata_target(nodes({P}),viewport(),label,read)
 req(first==second,'ORIGINAL_METADATA_TARGET_MOVED')
 verify_prompt_isolation('candidate');owner()
 x,y,z,w=second;adb('shell','input','tap',str((x+z)//2),str((y+w)//2))

def original_normalize_arrival(pid,arrived):
 req(arrived in ('COMIC_ARRIVAL','TODOS_ROOT'),'ORIGINAL_UNKNOWN_ARRIVAL_ROUTE')
 if arrived=='COMIC_ARRIVAL':
  original_metadata_tap(lambda ns,view:original_group_state(ns,view,arrival=True,back=True),'Volver a colección anterior',pid)
  filtered=lambda ns,view:original_shelf_state(ns,view,True,comic_root=True)
  observed_pref(filtered,seconds=35)
  original_metadata_tap(filtered,'Todos',pid)
 observed_pref(lambda ns,view:original_shelf_state(ns,view,True),seconds=35)
 receipt('original_metadata_route','arrival',{'status':'EXACT_GROUPED_ROOT','mode':arrived})

def original_open_fixture(pid,arm):
 root=lambda ns,view:original_shelf_state(ns,view,True)
 observed_pref(root,seconds=35)
 original_metadata_tap(root,'Abrir colección Fixture',pid)
 observed_pref(original_group_state,seconds=35)
 receipt('original_metadata_route',arm,{'status':'EXACT_FIXTURE_GROUP_AND_TITLE','series':'Fixture','title':'QA RAR4','leaf_count':1})
 original_metadata_tap(original_group_state,'Abrir ficha de QA RAR4',pid)

def original_worker_rows(raw):
 # Do not persist raw logcat; exact fixed tag and marker only.
 return [(int(p),int(result),int(uid),int(inner)) for p,result,uid,inner in re.findall(r'^I/BH_CBRFD_WORKER\(\s*(\d+)\):\s*native result=(\d+) uid=(\d+) pid=(\d+)\s*$',raw,re.MULTILINE)]

def original_worker_witness(before,after,owner_pid,owner_uid):
 new=[x for x in after if x not in before]
 return len(new)==1 and new[0][1]==0 and new[0][0]==new[0][3] and new[0][0]!=owner_pid and new[0][2]!=owner_uid and 90000<=new[0][2]<=99999

def original_worker_log():
 return original_worker_rows(adb('logcat','-d','-v','brief','-s','BH_CBRFD_WORKER:I','*:S'))

def original_worker_error():
 try:
  pid=adb('shell','pidof',P);req(re.fullmatch(r'\d+',pid),'Own PID missing')
  raw=adb('logcat','-d','--pid='+pid,'-t','300')
  allowed=('ProductCbrPreparer.java','ProductNativeAdmission.java','FileStore','SecurityException','UnsatisfiedLinkError','CBR preparation failed','CBR worker timeout','CATALOG_COMMAND_DENIED','FATAL EXCEPTION')
  receipt('original_failure','allowlisted_markers',[x for x in allowed if x in raw])
 except (RuntimeError, subprocess.SubprocessError):pass


ORIGINAL_SAF_ROOT=('Descargas','Downloads')
ORIGINAL_SAF_NAV=('Mostrar raíces','Show roots')
ORIGINAL_SAF_FILE=('g12-h2-rar4.cbr',)

def original_saf_visible(ns,view,provider,labels):
 keys={x.casefold() for x in labels}
 return [n for n in ns if n.get('package')==provider and n.get('visible-to-user','').casefold()!='false' and valid_bounds(n.get('bounds',''),view)
  and any(n.get(k,'').strip().casefold() in keys for k in ('text','content-desc'))]


def original_saf_overlap_guard(ns,view,provider,leaf,target,rect):
 # Exact actual ancestry only. Foreign wrappers cannot confer permission,
 # and a structural ancestor is not the same as a sibling/child control.
 parents={c:n for n in ns for c in n};ancestors=set()
 node=leaf
 while node is not target:
  if node is None or node.get('package')!=provider:raise RuntimeError('ORIGINAL_SAF_FOREIGN_TARGET_CHAIN')
  node=parents.get(node)
 if target.get('package')!=provider:raise RuntimeError('ORIGINAL_SAF_FOREIGN_TARGET_CHAIN')
 node=parents.get(target)
 while node is not None:
  if node.get('package')!=provider:raise RuntimeError('ORIGINAL_SAF_FOREIGN_TARGET_CHAIN')
  ancestors.add(node);node=parents.get(node)
 structural={'android.view.ViewGroup','android.widget.FrameLayout','android.widget.LinearLayout','android.widget.RelativeLayout','android.widget.GridView','android.widget.ListView','androidx.recyclerview.widget.RecyclerView'}
 for node in ns:
  if node is target or node.get('visible-to-user','').casefold()=='false':continue
  b=valid_bounds(node.get('bounds',''),view)
  if not b or not any_overlap(rect,b):continue
  if node.get('package')!=provider:raise RuntimeError('ORIGINAL_SAF_FOREIGN_OVERLAP')
  actionable=any(node.get(k)=='true' for k in ('clickable','long-clickable','checkable'))
  if not actionable:continue
  structural_ancestor=node in ancestors and node.get('class') in structural and not node.get('text','').strip() and not node.get('content-desc','').strip() and node.get('long-clickable')!='true' and node.get('checkable')!='true'
  if not structural_ancestor:raise RuntimeError('ORIGINAL_SAF_UNRELATED_ACTIONABLE_OVERLAP')

def original_saf_target(ns,view,provider,labels,file=False):
 hits=original_saf_visible(ns,view,provider,labels)
 if not hits:return None,0
 parents={c:n for n in ns for c in n};found={}
 for leaf in hits:
  if leaf.get('enabled')!='true':continue
  target=leaf
  while target is not None and target.get('clickable')!='true':
   if target.get('package')!=provider:raise RuntimeError('ORIGINAL_SAF_FOREIGN_TARGET_CHAIN')
   target=parents.get(target)
  if target is not None and target.get('package')!=provider:raise RuntimeError('ORIGINAL_SAF_FOREIGN_TARGET_CHAIN')
  if target is None or target.get('package')!=provider or target.get('visible-to-user','').casefold()=='false' or target.get('enabled')!='true':continue
  rect=valid_bounds(target.get('bounds',''),view);labelrect=valid_bounds(leaf.get('bounds',''),view)
  if not rect or not labelrect:continue
  w,h=view;x,y,z,b=rect;bw=z-x;bh=b-y
  if file:
   # Same actual G14 shape: narrow bounded list row or grid card, not whole
   # picker/grid ancestor. A different visible file cannot share/overlap it.
   if not (bh*100<=h*35 and bw*bh*5<=w*h and (bh<=300 or bw*10<=w*6)):continue
   if not (x<=labelrect[0]<labelrect[2]<=z and y<=labelrect[1]<labelrect[3]<=b):continue
   book_suffixes=('.cbz','.pdf','.txt','.epub','.cbr')
   identity={v.strip().casefold() for v in (leaf.get('text',''),leaf.get('content-desc','')) if v.strip().casefold().endswith(book_suffixes)}
   if identity!={labels[0].casefold()}:raise RuntimeError('ORIGINAL_SAF_FIXTURE_IDENTITY_AMBIGUOUS')
   others=[n for n in ns if n is not leaf and n.get('package')==provider and n.get('visible-to-user','').casefold()!='false'
    and any(n.get(k,'').strip().casefold().endswith(book_suffixes) for k in ('text','content-desc'))]
   if any(n in target.iter() or (valid_bounds(n.get('bounds',''),view) and any_overlap(rect,valid_bounds(n.get('bounds',''),view))) for n in others):continue
   tap_rect=rect
  else:
   if bw*bh>=w*h//4:continue
   tap_rect=hit_intersection(rect,labelrect)
   if not tap_rect:continue
  original_saf_overlap_guard(ns,view,provider,leaf,target,rect)
  found[(provider,tap_rect)]=tap_rect
 if len(found)>1 or file and len(hits)>1:raise RuntimeError('ORIGINAL_SAF_TARGET_AMBIGUOUS')
 return next(iter(found),None),len(hits)


def original_saf_drawer_snapshot(ns,view,provider):
 # Exact f906d99 screenshot: drawer is OPEN, Recent selected, Downloads is
 # a ListView item (not a nonactionable current-directory title). AOSP
 # RootsFragment 4ecb25a6...:173-175 wires roots_list OnItemClickListener;
 # item.open() then closes drawer (108-115). drawer_layout/item_root source:
 # 223d2fc64...:1605-1680, 3460-3544. Runtime resource/structure is mandatory;
 # no static screenshot coordinates or assumed Google provider internals.
 def visible(n):return n.get('package')==provider and n.get('visible-to-user','').casefold()!='false' and valid_bounds(n.get('bounds',''),view)
 def owned_id(n,name):return n.get('resource-id') in {p+':id/'+name for p in DOC}
 def ids(name):return [n for n in ns if visible(n) and owned_id(n,name)]
 def box(n):return valid_bounds(n.get('bounds',''),view)
 def contained(inner,outer):return inner and outer and outer[0]<=inner[0]<inner[2]<=outer[2] and outer[1]<=inner[1]<inner[3]<=outer[3]
 head=original_saf_visible(ns,view,provider,('Open from',))
 drawer=ids('drawer_roots');roots=ids('roots_list')
 if not head and not drawer and not roots:return None
 if len(head)!=1 or len(drawer)!=1 or len(roots)!=1:raise WitnessError('ORIGINAL_SAF_DRAWER_STRUCTURE_UNAVAILABLE')
 drawer,roots,head=drawer[0],roots[0],head[0]
 layouts=ids('drawer_layout');toolbars=ids('roots_toolbar')
 parents={child:parent for parent in ns for child in parent}
 if len(layouts)!=1 or len(toolbars)!=1:raise WitnessError('ORIGINAL_SAF_DRAWER_LAYOUT_UNAVAILABLE')
 layout,toolbar=layouts[0],toolbars[0]
 # AndroidX 69729156...:199-201,2354-2357 and older support 791503f...:2286
 # publish these exact accessibility class names; resource ID alone is not
 # modality. Generic FrameLayout/ViewGroup is never a DrawerLayout proof.
 if layout.get('class') not in ('androidx.drawerlayout.widget.DrawerLayout','android.support.v4.widget.DrawerLayout'):raise WitnessError('ORIGINAL_SAF_DRAWER_MODAL_ROLE_UNAVAILABLE')
 modal=set(drawer.iter('node'));root_nodes=set(roots.iter('node'))
 if parents.get(drawer) is not layout or roots not in modal or toolbar not in modal or head not in set(toolbar.iter('node')) or head in root_nodes:raise RuntimeError('ORIGINAL_SAF_DRAWER_OWNERSHIP_UNVERIFIED')
 def visible_modal_chain(node):
  while node is not layout:
   parent=parents.get(node)
   if not visible(node) or node.get('enabled')=='false' or parent is None or not visible(parent) or parent.get('enabled')=='false' or not contained(box(node),box(parent)):raise RuntimeError('ORIGINAL_SAF_DRAWER_INVISIBLE_MODAL_CHAIN')
   node=parent
  if not visible(layout) or layout.get('enabled')=='false':raise RuntimeError('ORIGINAL_SAF_DRAWER_INVISIBLE_MODAL_CHAIN')
 visible_modal_chain(head);visible_modal_chain(roots)
 if roots.get('class') not in ('android.widget.ListView','com.android.documentsui.sidebar.RootsList') or roots.get('enabled')!='true':raise WitnessError('ORIGINAL_SAF_ROOT_LIST_ROLE_UNAVAILABLE')
 # Exact DrawerLayout sibling (the content behind the modal scrim only).
 under=[n for n in layout if n is not drawer]
 if len(under)!=1 or under[0].get('package')!=provider or under[0].get('class') not in ('androidx.coordinatorlayout.widget.CoordinatorLayout','android.view.ViewGroup','android.widget.FrameLayout'):raise WitnessError('ORIGINAL_SAF_DRAWER_CONTENT_SCOPE_UNAVAILABLE')
 behind=set(under[0].iter('node'))
 if any(n.get('package')!=provider for n in modal):raise RuntimeError('ORIGINAL_SAF_DRAWER_FOREIGN_SUBTREE')
 db,lb,hb=box(drawer),box(roots),box(head)
 if not contained(db,box(layout)) or not contained(lb,db) or not contained(hb,db) or hb[3]>lb[1] or db[2]-db[0]>=view[0]:raise RuntimeError('ORIGINAL_SAF_DRAWER_BOUNDS_UNVERIFIED')
 # Four known roots from the independently inspected disposable screenshot;
 # list-item selection is supported by actual RootsFragment item click,
 # even if RootItemView itself exposes clickable=false in UiAutomator.
 names=('Recent','Documents','Downloads','sdk_gphone64_x86_64')
 title_nodes=[n for n in root_nodes if visible(n) and n.get('resource-id')=='android:id/title']
 if len(title_nodes)!=len(names) or {n.get('text','').strip() for n in title_nodes}!=set(names):raise RuntimeError('ORIGINAL_SAF_DRAWER_ROOT_IDENTITIES_UNVERIFIED')
 rows={}
 for name in names:
  title=next(n for n in title_nodes if n.get('text','').strip()==name)
  visible_modal_chain(title)
  row=title
  while parents.get(row) is not roots:
   row=parents.get(row)
   if row is None or row not in root_nodes:raise RuntimeError('ORIGINAL_SAF_DRAWER_ROW_UNVERIFIED')
  rb,tb=box(row),box(title)
  if row is title or row.get('class') not in ('android.widget.LinearLayout','android.view.ViewGroup','com.android.documentsui.sidebar.RootItemView') or row.get('enabled')!='true' or title.get('enabled')!='true' or title.get('class')!='android.widget.TextView':raise WitnessError('ORIGINAL_SAF_DRAWER_ROW_ROLE_UNAVAILABLE')
  if not contained(rb,lb) or not contained(tb,rb) or (rb[2]-rb[0])*(rb[3]-rb[1])>=view[0]*view[1]//4:raise RuntimeError('ORIGINAL_SAF_DRAWER_ROW_BOUNDS_UNVERIFIED')
  if [n for n in row.iter('node') if n in title_nodes]!=[title]:raise RuntimeError('ORIGINAL_SAF_DRAWER_MIXED_ROW')
  rows[name]=(row,title,rb,tb)
 for i,name in enumerate(names):
  for sibling in names[i+1:]:
   if rows[name][2][3]>rows[sibling][2][1] or any_overlap(rows[name][2],rows[sibling][2]):raise RuntimeError('ORIGINAL_SAF_DRAWER_ROWS_OVERLAP')
 row,title,rb,tb=rows['Downloads'];ancestors=set();cursor=parents.get(row)
 while cursor is not None:
  if cursor.get('package')!=provider:raise RuntimeError('ORIGINAL_SAF_DRAWER_FOREIGN_ANCESTOR')
  ancestors.add(cursor);cursor=parents.get(cursor)
 for n in ns:
  if n is row or n.get('visible-to-user','').casefold()=='false':continue
  b=box(n)
  if not b or not any_overlap(rb,b):continue
  if n.get('package')!=provider:raise RuntimeError('ORIGINAL_SAF_DRAWER_FOREIGN_OVERLAP')
  if n in behind:continue # proven sibling beneath verified modal drawer
  if not any(n.get(k)=='true' for k in ('clickable','long-clickable','checkable')):continue
  # Exact structural ancestors may dispatch list events; no unrelated or
  # child control is ignored, nor a labelled/semantic ancestor.
  if n in ancestors and (n in (roots,drawer,layout) or n.get('class') in ('android.widget.FrameLayout','android.widget.LinearLayout','android.view.ViewGroup','androidx.coordinatorlayout.widget.CoordinatorLayout')) and not n.get('text','').strip() and not n.get('content-desc','').strip() and n.get('checkable')!='true' and (n is roots or n.get('long-clickable')!='true'):continue
  raise RuntimeError('ORIGINAL_SAF_DRAWER_ACTIONABLE_OVERLAP')
 counts={'drawer_open':1,'root_list_verified':1,'known_root_rows':4,'downloads_row_verified':1,'downloads_visible':1,'downloads_actionable':1,'show_roots_visible':0,'show_roots_actionable':0,'fixture_visible':0,'fixture_actionable':0}
 # Tap inside exact enabled title inside its real row, not the list parent.
 # Compare the full modal witness across two fresh observations.
 return {'kind':'DOWNLOADS_ROW','target':(provider,tb),'counts':counts,'drawer_geometry':{'layout_role':layout.get('class'),'drawer':db,'list':lb,'header':hb,'rows':[rows[n][2:] for n in names]}}

def original_saf_snapshot(ns,view,provider):
 if provider not in DOC:raise RuntimeError('ORIGINAL_SAF_PROVIDER_DENIED')
 drawer=original_saf_drawer_snapshot(ns,view,provider)
 if drawer is not None:return drawer
 nav,n=original_saf_target(ns,view,provider,ORIGINAL_SAF_NAV)
 root,r=original_saf_target(ns,view,provider,ORIGINAL_SAF_ROOT)
 file,f=original_saf_target(ns,view,provider,ORIGINAL_SAF_FILE,file=True)
 if f and file is None:raise RuntimeError('ORIGINAL_SAF_FIXTURE_VISIBLE_BUT_NOT_ADMISSIBLE')
 counts={'drawer_open':0,'show_roots_visible':n,'show_roots_actionable':int(nav is not None),'downloads_visible':r,'downloads_actionable':int(root is not None),'fixture_visible':f,'fixture_actionable':int(file is not None)}
 # The nonactionable visible Downloads title identifies current directory.
 # An actionable Downloads row in the root drawer is a navigation target,
 # not permission to select any behind-drawer file.
 if r==1 and root is None and nav is not None and file is not None:kind='FILE'
 elif root is not None:raise WitnessError('ORIGINAL_SAF_UNVERIFIED_DRAWER_ROW')
 elif root is None and nav is not None and file is None:kind='SHOW_ROOTS'
 else:kind='WAIT'
 return {'kind':kind,'target':{'FILE':file,'DOWNLOADS_ROW':root,'SHOW_ROOTS':nav}.get(kind),'counts':counts}

def original_saf_owner():
 owners=[provider for provider in DOC if foreground({provider})]
 if len(owners)!=1 or foreground({P}):raise WitnessError('ORIGINAL_SAF_OWNER_UNVERIFIED')
 return owners[0]

def original_saf_observe(pid):
 provider=original_saf_owner()
 req(adb('shell','pidof',P)==pid,'Original SAF app owner changed')
 value=original_saf_snapshot(nodes({provider}),viewport(),provider)
 req(original_saf_owner()==provider and adb('shell','pidof',P)==pid,'Original SAF owner changed')
 return value

def original_saf_wait(pid,allowed,seconds):
 end=time.monotonic()+seconds;last=None
 while time.monotonic()<end:
  try:
   last=original_saf_observe(pid)
   if last['kind'] in allowed:return last
  except (WitnessError,ET.ParseError,subprocess.SubprocessError):pass
  time.sleep(.4)
 if last is not None:receipt('original_saf_scope','last',last['counts'])
 return None

def original_saf_tap(pid,witness,until=None):
 req(witness is not None,'Original SAF exact target unavailable')
 verify_prompt_isolation('candidate')
 req(adb('shell','sha256sum','/sdcard/Download/g12-h2-rar4.cbr').split()[0]==CBR_SPECS['rar4'][3],'Original SAF pinned file changed')
 again=original_saf_observe(pid)
 if witness!=again or again['target'] is None:raise OriginalSafChanged('Original SAF target moved or scope changed')
 provider,rect=again['target']
 receipt('original_saf_scope',again['kind'],again['counts'])
 if until is not None:req(time.monotonic()<until,'Original SAF preinput deadline exceeded')
 if again['kind']=='FILE':set_step('candidate_original_saf_file_input_started','ATTEMPTED_NO_RETRY')
 req(original_saf_owner()==provider and adb('shell','pidof',P)==pid,'Original SAF owner changed before tap')
 if until is not None:req(time.monotonic()<until,'Original SAF final preinput deadline exceeded')
 x,y,z,w=rect;adb('shell','input','tap',str((x+z)//2),str((y+w)//2))


class OriginalSafChanged(RuntimeError):pass

def original_saf_commit(pid,witness,allowed,seconds,end):
 # A changed witness is explicitly NOT an input. Only the unique re-observed
 # allowed action may get a new two-snapshot handshake. Never catch a failure
 # after the adb input call or ambiguity/owner/hash/precondition errors.
 until=min(end,time.monotonic()+seconds)
 for attempt in range(3):
  if witness is None:
   remaining=until-time.monotonic()
   if remaining<=0:break
   witness=original_saf_wait(pid,allowed,remaining)
  if witness is None or witness['kind'] not in allowed or time.monotonic()>=until:break
  try:
   original_saf_tap(pid,witness,until)
   return witness['kind']
  except OriginalSafChanged:
   receipt('original_saf_reobservations',str(attempt+1),{'status':'STALE_PREINPUT_DISCARDED_NO_TAP','allowed_stage_actions':sorted(allowed)})
   witness=None
 raise RuntimeError('ORIGINAL_SAF_STABLE_PREINPUT_UNAVAILABLE')

def original_saf_media_index():
 # Query ONLY this synthetic filename, never list arbitrary media metadata.
 try:
  raw=adb('shell',"""content query --uri content://media/external/file --projection _display_name --where "_display_name='g12-h2-rar4.cbr'" """,timeout=8)
  if raw=='No result found.':return 'EXACT_NAME_NOT_INDEXED'
  if raw=='Row: 0 _display_name=g12-h2-rar4.cbr':return 'EXACT_NAME_INDEXED_ONCE'
 except subprocess.SubprocessError:pass
 return 'MEDIA_INDEX_UNAVAILABLE_OR_AMBIGUOUS'

def original_saf_failure_capture(pid):
 # Synthetic only: capture no account/profile or library contents. The exact
 # GHA disposable candidate and known one-file Download inventory must hold.
 if not a.cbr_original or report['steps'].get('candidate_original_saf_file_input_started') or report['steps'].get('preflight')!='PASS' or deadline-time.monotonic()<40:return
 try:
  req(os.environ.get('GITHUB_ACTIONS')=='true' and a.avd_name=='BookHavenLabCI35' and a.adb_port==5037,'Original picker diagnostic scope denied')
  def current_scope():
   verify_prompt_isolation('candidate')
   req(adb('shell','pm','list','packages','bookhaven')=='package:'+P and adb('shell','pidof',P)==pid,'Original picker diagnostic app owner changed')
   req(adb('shell','sha256sum','/sdcard/Download/g12-h2-rar4.cbr').split()[0]==CBR_SPECS['rar4'][3],'Original picker diagnostic fixture changed')
   req(adb('shell','ls','-A','/sdcard/Download')=='g12-h2-rar4.cbr','Original picker diagnostic inventory not exact')
   provider=original_saf_owner();ns=nodes({provider});view=viewport()
   witness=original_saf_snapshot(ns,view,provider);known=witness['counts']
   current=witness['kind'] in ('SHOW_ROOTS','FILE') and known['downloads_visible']==1 and known['downloads_actionable']==0 and known['show_roots_visible']==1 and known['show_roots_actionable']==1 and known['fixture_visible']<=1 and known['drawer_open']==0
   opened=witness['kind']=='DOWNLOADS_ROW' and known['drawer_open']==1 and known['root_list_verified']==1 and known['known_root_rows']==4
   req((current or opened) and original_saf_owner()==provider,'Original picker diagnostic current directory or modal drawer scope unverified')
   req(adb('shell','pidof',P)==pid,'Original picker diagnostic owner changed')
   return provider,witness
  before=current_scope()
  receipt('original_saf_failure','media_index',{'status':original_saf_media_index()})
  png=bounded_output([a.adb,'-P',str(a.adb_port),'-s',a.serial,'exec-out','screencap','-p'],15)
  req(current_scope()==before,'Original picker diagnostic view changed')
  req(png[:8]==b'\x89PNG\r\n\x1a\n' and len(png)<=8*1024*1024,'Invalid original picker diagnostic screenshot')
  file=report_file.parent/'failure-original-saf-reader.png'
  with file.open('xb') as f:f.write(png);f.flush();os.fsync(f.fileno())
  receipt('original_saf_failure','screenshot',{'status':'CAPTURED_SYNTHETIC_ONLY','name':file.name,'sha256':hashlib.sha256(png).hexdigest(),'known_counts':before[1]['counts']})
 except (RuntimeError,subprocess.SubprocessError,ET.ParseError,OSError):
  receipt('original_saf_failure','screenshot',{'status':'NOT_RUN_SCOPE_UNAVAILABLE'})

def original_saf_select(pid):
 # Native picker has 120s request lifetime. Reserve margin for return;
 # the overall CI deadline is also enforced on every ADB command.
 end=time.monotonic()+100
 first=original_saf_wait(pid,{'FILE','DOWNLOADS_ROW'},20)
 if first is None:first=original_saf_wait(pid,{'FILE','SHOW_ROOTS','DOWNLOADS_ROW'},8)
 req(first is not None,'ORIGINAL_SAF_INITIAL_SCOPE_UNAVAILABLE')
 chosen=original_saf_commit(pid,first,{'FILE','SHOW_ROOTS','DOWNLOADS_ROW'},18,end)
 if chosen=='SHOW_ROOTS':
  first=original_saf_wait(pid,{'FILE','DOWNLOADS_ROW'},15)
  req(first is not None,'ORIGINAL_SAF_DRAWER_DOWNLOADS_UNAVAILABLE')
  chosen=original_saf_commit(pid,first,{'FILE','DOWNLOADS_ROW'},15,end)
 if chosen=='DOWNLOADS_ROW':
  first=original_saf_wait(pid,{'FILE'},25)
  req(first is not None,'ORIGINAL_SAF_FIXTURE_NOT_VISIBLE_IN_DOWNLOADS')
  chosen=original_saf_commit(pid,first,{'FILE'},15,end)
 req(chosen=='FILE','ORIGINAL_SAF_FILE_SCOPE_UNVERIFIED')
 mark('candidate_original_saf_file_tapped_once')

ORIGINAL_PROVIDER_PACKAGE='org.brick.qacbrfixture'
ORIGINAL_PROVIDER_FILE='g12-h2-provider-rar4.cbr'

def original_provider_build():
 apk=pathlib.Path(a.cbr_provider)
 req(os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('BH_MIGRATION_PROFILE')=='original-cbr-rar4' and a.cbr_original and a.avd_name=='BookHavenLabCI35','Provider profile hosted only')
 req(apk==pathlib.Path(os.environ['RUNNER_TEMP'])/'g12-migration/cbr-saf-provider/provider.apk' and apk.is_file() and not apk.is_symlink(),'Provider APK path unverified')
 rec=json.loads((report_file.parent/'cbr-saf-provider-build.json').read_text())
 req(rec.get('status')=='PASS_LOCAL_BUILD' and rec.get('revision')==B['revision'] and rec.get('package')==ORIGINAL_PROVIDER_PACKAGE and rec.get('versionCode')==1 and rec.get('fixture_sha256')==CBR_SPECS['rar4'][3] and rec.get('fixture_bytes')==850 and rec.get('bytes')==apk.stat().st_size and rec.get('apk_sha256')==sha(apk),'Provider build receipt mismatch')
 with zipfile.ZipFile(apk) as z:
  entries=z.namelist();req(len(set(entries))==len(entries) and sorted(x for x in entries if x.startswith('assets/'))==['assets/fixture.cbr'] and not any(x.startswith('lib/') for x in entries),'Provider APK inventory mismatch')
  raw=z.read('assets/fixture.cbr');req(len(raw)==850 and hashlib.sha256(raw).hexdigest()==CBR_SPECS['rar4'][3],'Provider fixture bytes mismatch')
 req(command(a.aapt2,'dump','permissions',str(apk)).splitlines()==['package: '+ORIGINAL_PROVIDER_PACKAGE],'Provider manifest permission mismatch')
 sig=command(a.apksigner,'verify','--verbose','--print-certs',str(apk))
 req(re.fullmatch(r'[a-f0-9]{64}',rec.get('signer','')) and re.findall(r'Signer #1 certificate SHA-256 digest: ([a-f0-9]{64})',sig)==[rec['signer']] and 'Verified using v2 scheme (APK Signature Scheme v2): true' in sig and 'Verified using v3 scheme (APK Signature Scheme v3): true' in sig,'Provider signer mismatch')
 return rec

def original_provider_installed(rec):
 lines=adb('shell','pm','path',ORIGINAL_PROVIDER_PACKAGE).splitlines()
 req(len(lines)==1 and re.fullmatch(r'package:/data/app/[^ ]+/base\.apk',lines[0]),'Provider installed path unavailable')
 req(adb('shell','sha256sum',lines[0][8:]).split()[0]==rec['apk_sha256'],'Provider installed hash mismatch')

def verify_original_fixture_location():
 if a.cbr_provider:
  verify_multi_fixture_pins();original_provider_installed(json.loads((report_file.parent/'cbr-saf-provider-build.json').read_text()))
 else:req(adb('shell','sha256sum','/sdcard/Download/g12-h2-rar4.cbr').split()[0]==CBR_SPECS['rar4'][3],'Original capture fixture mismatch')

def original_provider_install():
 rec=original_provider_build()
 req(not adb('shell','pm','list','packages',ORIGINAL_PROVIDER_PACKAGE),'Provider already installed')
 for name in (ORIGINAL_PROVIDER_FILE,CBR_SPECS['rar4'][1]):
  req(adb('shell','if [ -e /sdcard/Download/'+name+' ]; then echo PRESENT; else echo ABSENT; fi')=='ABSENT','Unexpected device fixture')
 verify_prompt_isolation('candidate')
 adb('install',a.cbr_provider,timeout=90)
 original_provider_installed(rec)
 receipt('original_provider','build',{'status':'EXACT_TEST_ONLY_PROVIDER_INSTALLED','package':ORIGINAL_PROVIDER_PACKAGE,'apk_sha256':rec['apk_sha256'],'fixture_sha256':rec['fixture_sha256']})
 mark('candidate_original_provider_installed')

def original_provider_rows(raw,pin):
 # Only fixed allowlisted statements; no raw logcat text is persisted.
 recents=[int(p) for p,d in re.findall(r'^I/BH_QA_DOCUMENTS\(\s*(\d+)\): RECENTS_READY bytes=850 sha=([a-f0-9]{64})\s*$',raw,re.MULTILINE) if d==pin]
 reads=[(int(p),int(uid),int(caller)) for p,uid,caller,d in re.findall(r'^I/BH_QA_DOCUMENTS\(\s*(\d+)\): READ_GRANTED uid=(\d+) pid=(\d+) bytes=850 sha=([a-f0-9]{64})\s*$',raw,re.MULTILINE) if d==pin]
 return recents,reads

def original_provider_log():
 return original_provider_rows(adb('logcat','-d','-v','brief','-s','BH_QA_DOCUMENTS:I','*:S'),CBR_SPECS['rar4'][3])

def original_provider_receipt(before,after,provider_pid,owner_pid,owner_uid):
 return not before[1] and provider_pid in after[0] and after[1]==[(provider_pid,owner_uid,owner_pid)]

def original_provider_snapshot(ns,view,provider):
 # Recents is a separate, directly visible document list from the approved
 # read-only provider. Do not navigate/open a root drawer or infer a row.
 if original_saf_visible(ns,view,provider,('Open from','Abrir desde','Downloads','Descargas','Documents','Documentos')):
  raise WitnessError('ORIGINAL_PROVIDER_RECENTS_SCOPE_UNAVAILABLE')
 if any(n.get('package')==provider and n.get('visible-to-user','').casefold()!='false' and valid_bounds(n.get('bounds',''),view) and n.get('resource-id','') in {p+':id/drawer_roots' for p in DOC} for n in ns):
  raise WitnessError('ORIGINAL_PROVIDER_DRAWER_VISIBLE')
 recent=original_saf_visible(ns,view,provider,('Recent','Recientes'))
 nav,nav_count=original_saf_target(ns,view,provider,ORIGINAL_SAF_NAV)
 if len(recent)!=1 or nav_count!=1 or nav is None:raise WitnessError('ORIGINAL_PROVIDER_RECENTS_SCOPE_UNAVAILABLE')
 recent_action,_=original_saf_target(ns,view,provider,('Recent','Recientes'))
 if recent_action is not None:raise WitnessError('ORIGINAL_PROVIDER_RECENTS_NOT_CURRENT_TITLE')
 target,count=original_saf_target(ns,view,provider,(ORIGINAL_PROVIDER_FILE,),file=True)
 if count!=1 or target is None:raise WitnessError('ORIGINAL_PROVIDER_FIXTURE_UNAVAILABLE')
 if any_overlap(nav[1],target[1]):raise RuntimeError('ORIGINAL_PROVIDER_NAV_OVERLAP')
 return {'provider':provider,'target':target[1],'known_counts':{'recent':1,'show_roots':1,'fixture':1}}

def original_provider_observe(pid,provider_pid):
 owner=original_saf_owner()
 req(adb('shell','pidof',P)==pid and adb('shell','pidof',ORIGINAL_PROVIDER_PACKAGE)==str(provider_pid),'Provider SAF owner changed')
 value=original_provider_snapshot(nodes({owner}),viewport(),owner)
 req(original_saf_owner()==owner and adb('shell','pidof',P)==pid and adb('shell','pidof',ORIGINAL_PROVIDER_PACKAGE)==str(provider_pid),'Provider SAF owner changed')
 return value

def original_provider_saf_select(pid):
 until=min(deadline,time.monotonic()+85)
 before=original_provider_log();req(not before[1],'Provider read before user selection')
 first=None;provider_pid=None
 while time.monotonic()<until:
  try:
   raw=adb('shell','pidof',ORIGINAL_PROVIDER_PACKAGE)
   if not re.fullmatch(r'\d+',raw):raise WitnessError('Provider process not ready')
   provider_pid=int(raw)
   if provider_pid not in original_provider_log()[0]:raise WitnessError('Provider Recent query not witnessed')
   first=original_provider_observe(pid,provider_pid);break
  except (WitnessError,ET.ParseError,subprocess.SubprocessError):time.sleep(.4)
 req(first is not None and time.monotonic()<until,'ORIGINAL_PROVIDER_RECENTS_FIXTURE_NOT_WITNESSED')
 verify_prompt_isolation('candidate');verify_original_fixture_location()
 again=original_provider_observe(pid,provider_pid)
 req(first==again,'ORIGINAL_PROVIDER_FIXTURE_MOVED')
 req(not original_provider_log()[1],'Provider read before user selection')
 receipt('original_provider','saf_scope',{'status':'EXACT_RECENT_FIXTURE_PREINPUT',**again['known_counts']})
 verify_prompt_isolation('candidate');verify_original_fixture_location()
 req(original_saf_owner()==again['provider'] and adb('shell','pidof',P)==pid and adb('shell','pidof',ORIGINAL_PROVIDER_PACKAGE)==str(provider_pid),'Provider SAF owner changed before tap')
 req(time.monotonic()<until,'ORIGINAL_PROVIDER_PREINPUT_DEADLINE')
 set_step('candidate_original_saf_file_input_started','ATTEMPTED_NO_RETRY')
 req(time.monotonic()<until,'ORIGINAL_PROVIDER_FINAL_PREINPUT_DEADLINE')
 x,y,z,w=again['target'];adb('shell','input','tap',str((x+z)//2),str((y+w)//2))
 mark('candidate_original_saf_file_tapped_once')
 return before,provider_pid

def original_provider_failure():
 # This diagnostic never asserts successful import, even with a read marker.
 if not a.cbr_provider or report['steps'].get('candidate_original_provider_installed')!='PASS':return
 try:
  verify_prompt_isolation('candidate');verify_original_fixture_location()
  recents,reads=original_provider_log()
  receipt('original_provider','failure',{'status':'OBSERVED_ONLY','recent_queries':min(len(recents),100),'candidate_read_markers':min(len(reads),100),'explicit_uri_receipt_completed':report['steps'].get('candidate_original_explicit_provider_uri_read')=='PASS'})
 except (RuntimeError,subprocess.SubprocessError,ET.ParseError,OSError):
  receipt('original_provider','failure',{'status':'NOT_RUN_SCOPE_UNAVAILABLE'})

def original_cbr_flow():
 begin_phase('candidate_original_startup')
 req(os.environ.get('GITHUB_ACTIONS')=='true' and a.avd_name=='BookHavenLabCI35' and a.adb_port==5037,'Original profile hosted only')
 req(not adb('shell','pm','list','packages','bookhaven'),'Unexpected existing Bookhaven package')
 req(adb('shell','getprop','ro.product.cpu.abi')=='x86_64','Original CBR ABI mismatch')
 adb('install',B['apk'],timeout=90)
 req(installed_hash()==B['apk_sha256'],'Original fresh candidate installation mismatch')
 report['runtime']='RUN';mark('candidate_original_fresh_installed');verify_prompt_isolation('candidate')
 if a.cbr_provider:original_provider_install()
 app_start();room_and_library(seconds=60)
 begin_phase('candidate_original_empty_saf')
 pid=adb('shell','pidof',P);req(re.fullmatch(r'\d+',pid),'Original owner PID unavailable')
 owner=adb('shell','pm','list','packages','-U',P)
 m=re.fullmatch(r'package:'+re.escape(P)+r'\s+uid:(\d+)',owner);req(m is not None,'Original owner UID unavailable')
 observed_pref(lambda ns,view:original_shelf_state(ns,view,False),seconds=35)
 prior=original_worker_log();req(not prior,'Unexpected existing native worker markers')
 checkpoint('ORIGINAL_EMPTY_SHELF_AND_WORKER_BASELINE')
 exact_owned_tap(lambda ns,view:original_shelf_state(ns,view,False),expected_pid=pid)
 if a.cbr_provider:provider_before,provider_pid=original_provider_saf_select(pid)
 else:
  try:original_saf_select(pid)
  except (RuntimeError,subprocess.SubprocessError,ET.ParseError):
   original_saf_failure_capture(pid);raise
 arrived=observed_pref(original_arrival_state,seconds=60)
 req(adb('shell','pidof',P)==pid and foreground({P}),'Original import owner changed')
 verify_prompt_isolation('candidate')
 if a.cbr_provider:
  verify_original_fixture_location()
  req(original_provider_receipt(provider_before,original_provider_log(),provider_pid,int(pid),int(m[1])),'ORIGINAL_PROVIDER_EXPLICIT_URI_GRANT_UNVERIFIED')
  receipt('original_provider','grant',{'status':'EXACT_SELECTED_URI_READ_BY_CANDIDATE','fixture_sha256':CBR_SPECS['rar4'][3],'one_read':True,'caller_pid_uid_match':True})
  mark('candidate_original_explicit_provider_uri_read')
 req(original_worker_witness(prior,original_worker_log(),int(pid),int(m[1])),'NATIVE_ISOLATED_WORKER_SUCCESS_UNVERIFIED')
 receipt('native_original_worker','rar4',{'native_result':0,'distinct_uid':True,'distinct_pid':True,'one_new_marker':True})
 original_normalize_arrival(pid,arrived)
 mark('candidate_original_saf_and_worker')
 begin_phase('candidate_rar4')
 original_open_fixture(pid,'candidate')
 click('Leer')
 capture_graphic_page('candidate','rar4',1)
 graphic_swipe_turn('candidate','rar4',1,2)
 capture_graphic_page('candidate','rar4',2,ready=True)
 mark('candidate_original_page_two')
 begin_phase('candidate_original_cold_restart')
 verify_prompt_isolation('candidate')
 req(foreground({P}) and adb('shell','pidof',P)==pid,'Original cold owner changed')
 adb('shell','am','force-stop',P);req(not adb('shell','pidof '+P+' || true'),'Original PID survived')
 app_start();cold=adb('shell','pidof',P);req(re.fullmatch(r'\d+',cold) and cold!=pid,'Original cold PID unchanged')
 room_and_library(seconds=60)
 begin_phase('candidate_cold_rar4')
 original_open_fixture(cold,'candidate_cold')
 click('Leer');capture_graphic_page('candidate_cold','rar4',2)
 mark('candidate_original_cold_page_two')
 report['status']='VISUAL_REVIEW_PENDING';report['visual_review']='PENDING_INDEPENDENT_QA'
 raise OriginalComplete()

try:
 begin_phase('preflight')
 if a.cbr_original:
  req(os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('GITHUB_EVENT_NAME')=='push' and os.environ.get('GITHUB_REF')=='refs/heads/refactor/nexo-h1' and os.environ.get('BH_MIGRATION_PROFILE')=='original-cbr-rar4' and a.avd_name=='BookHavenLabCI35' and a.adb_port==5037,'Original profile hosted isolated push only')
  devices=command(a.adb,'-P',str(a.adb_port),'devices').splitlines()
  req(devices==['List of devices attached',a.serial+'\tdevice'],'Original profile requires unique emulator')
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
 if os.environ.get('GITHUB_ACTIONS')=='true':req(B['revision']==os.environ.get('GITHUB_SHA'),'Wrong CI source revision')
 req(A['package']==B['package']==P and A['versionCode']==7001 and B['versionCode']==7002 and A['signer']==B['signer'],'Pair identity mismatch')
 if a.cbr_original:
  verify_original_jni(A,False);verify_original_jni(B,True)
  req(not adb('shell','pm','list','packages','bookhaven'),'Unexpected existing Bookhaven package')
 for v in [A,B]:
  req(sha(v['apk'])==v['apk_sha256'],'APK changed')
  sig=command(a.apksigner,'verify','--verbose','--print-certs',v['apk'])
  req('Signer #1 certificate SHA-256 digest: '+v['signer'] in sig,'Signer mismatch')
  perm=command(a.aapt2,'dump','permissions',v['apk']).splitlines()
  req(perm==['package: '+P]+["uses-permission: name='android.permission."+x+"'" for x in ['ACCESS_NETWORK_STATE','FOREGROUND_SERVICE','FOREGROUND_SERVICE_MEDIA_PLAYBACK']],'Unexpected permissions')
 report['exact_inputs']={arm:{k:v[k] for k in ('revision','apk_sha256','package','versionCode','signer')} for arm,v in [('base',A),('candidate',B)]};checkpoint('PAIR_VERIFIED')
 req('package:'+P not in adb('shell','pm','list','packages',P).splitlines(),'Existing candidate package; refuse overwrite or clear')
 req(sha(a.fixture)==HASH,'Fixture hash mismatch')
 if a.cbr_provider:
  verify_multi_fixture_pins();report['fixture_pins']={'rar4':CBR_SPECS['rar4'][3]};report['expected_cbr_pages']=CBR_EXPECTED['rar4']
 elif a.multi_format or a.cbr_derived or a.cbr_original:stage_multi_fixtures()
 else:
  req(adb('shell','if [ -e '+REMOTE+' ]; then echo PRESENT; else echo ABSENT; fi')=='ABSENT','Existing fixture; refuse overwrite')
  adb('push',a.fixture,REMOTE);req(adb('shell','sha256sum',REMOTE).split()[0]==HASH,'Fixture changed')
 mark('preflight')
 if a.cbr_original:original_cbr_flow()
 begin_phase('base_startup')
 adb('install',A['apk'],timeout=90);req(installed_hash()==A['apk_sha256'],'Base install mismatch');report['runtime']='RUN';mark('base_installed');app_start()
 room_and_library(seconds=60);begin_phase('base_import_read')
 if a.multi_format or a.cbr_derived:
  for kind in MULTI_SPECS:import_multi_fixture(kind)
  leave_library()
  if a.cbr_derived and a.preferences:run_preferences_phase('base')
  run_multi_phase('base')
  if a.multi_format:
   begin_phase('base_optional_collection');move_cbz_to_collection()
 else:
  click('Importar desde dispositivo')
  try:target=find(FIX,DOC,seconds=4)
  except RuntimeError:
   req(foreground(DOC),'Real SAF picker not resumed')
   click(['Mostrar raíces','Show roots'],DOC);click(['Descargas','Downloads'],DOC)
  click(FIX,DOC,seconds=12)
  find('Abrir ficha de g12-h2-new',seconds=45);mark('base_exact_saf_book_visible')
  if a.preferences:run_preferences_phase('base',library_open=True)
  else:
   # Verify opening and actual fixture text once; do not create progress through direct state edits.
   click('Abrir ficha de g12-h2-new');click('Leer');mark('base_reader_opened')
   excerpt='Párrafo 1. '+'La luz ilumina el rincón de lectura. Un personaje descubre una página y continúa su camino. '*6
   visible(excerpt.strip(),seconds=12);mark('base_fixture_text')
 req(foreground({P}),'Base foreground changed before update');adb('shell','am','force-stop',P);req(not adb('shell','pidof '+P+' || true'),'Base PID survived')
 begin_phase('candidate_startup')
 adb('install','-r',B['apk'],timeout=90);req(installed_hash()==B['apk_sha256'],'Candidate update mismatch');mark('in_place_update')
 app_start()
 visible('Migrar biblioteca',seconds=60);mark('migration_prompt')
 begin_phase('candidate_migration');click('Verificar y migrar')
 # Native confirmation only for the exact synthetic import count and package.
 visible('Confirmar biblioteca',seconds=45)
 count=len(MULTI_SPECS) if a.multi_format or a.cbr_derived else 1
 req(count==(4 if a.multi_format else 2 if a.preferences and a.cbr_derived else 1),'Unexpected active fixture count')
 visible(f'Se verificaron los datos de {count} libro(s) en esta versión de prueba. ¿Confirmas migrar la biblioteca?',seconds=12)
 if a.cbr_derived=='rar4' and not a.preferences:cbr_migration_cancel_retry(count)
 else:native_positive(nodes({P}));click('Confirmar')
 report['verified_consent_count']=count;mark('native_synthetic_consent')
 begin_phase('candidate_read')
 if a.multi_format or a.cbr_derived:
  run_multi_phase('candidate')
  if a.preferences:run_preferences_phase('candidate')
 elif a.preferences:run_preferences_phase('candidate')
 else:
  room_and_library();find('Abrir ficha de g12-h2-new',seconds=45);mark('candidate_exact_shelf_title')
  candidate_exact=read_candidate_fixture('candidate',excerpt)
 begin_phase('candidate_cold_restart')
 req(foreground({P}),'Candidate foreground changed before restart');old=adb('shell','pidof',P);adb('shell','am','force-stop',P);req(not adb('shell','pidof '+P+' || true'),'Candidate PID survived');app_start();req(adb('shell','pidof',P)!=old,'Candidate PID not changed')
 if a.cbr_derived:
  run_multi_phase('candidate_cold')
  if a.preferences:
   run_preferences_phase('candidate_cold')
   required=[arm+'_'+key for arm in MULTI_PHASES for key in ('drive_empty_prompt_cancel_shelf_retained','music_checkbox','track','reader_theme')]
   report['preferences_status']='PASS_FOCUSED_PREFERENCES' if all(report['steps'].get(key)=='PASS' for key in required) and report['steps'].get('candidate_music_enabled')=='PASS' else 'PARTIAL_FOCUSED_PREFERENCES'
  report['visual_review']='PENDING_INDEPENDENT_QA'
  report['status']='VISUAL_REVIEW_PENDING'
 elif a.multi_format:
  run_multi_phase('candidate_cold')
  exact=all(report['steps'].get(f'{phase}_{kind}_text')=='PASS' for phase in MULTI_PHASES for kind in ('txt','epub'))
  report['machine_ax']='PASS_EXACT_TEXT_ONLY' if exact else 'NOT_PASS'
  report['visual_review']='PENDING_INDEPENDENT_QA'
  if collection_confirmed:report['collection']['status']='CONFIRMED_BASE_AND_B_COLD_ROUTE'
  if final_full_swipe():report['final_graphic_route_status']='PARTIAL_PREACTION_NOT_RUN' if any(value.get('status')=='NOT_RUN_PREACTION_UNAVAILABLE' for value in report.get('final_graphic_actions',{}).values()) else 'VISUAL_REVIEW_PENDING'
  report['status']='VISUAL_REVIEW_PENDING'
 elif a.preferences:
  run_preferences_phase('candidate_cold')
  required=[arm+'_'+key for arm in MULTI_PHASES for key in ('music_checkbox','track','reader_theme','prefs_exact_txt','txt_explicit_bookmark')]+[arm+'_drive_empty_prompt_cancel_shelf_retained' for arm in ('base','candidate')]
  report['preferences_status']='PASS_FOCUSED_PREFERENCES' if all(report['steps'].get(key)=='PASS' for key in required) else 'PARTIAL_FOCUSED_PREFERENCES'
  pending=any(report['steps'].get(key)=='VISUAL_REVIEW_PENDING' for key in required) or any(x.get('status')=='CAPTURED_SYNTHETIC_ONLY' for x in report.get('preference_visual',{}).values())
  if pending:report['visual_review']='PENDING_INDEPENDENT_QA'
  report['status']='VISUAL_REVIEW_PENDING' if pending else report['preferences_status']
 else:
  room_and_library();find('Abrir ficha de g12-h2-new',seconds=45);mark('candidate_cold_shelf_retained')
  cold_exact=read_candidate_fixture('candidate_cold',excerpt,force_visual=not candidate_exact)
  if candidate_exact and cold_exact:report['status']='PASS_VISIBLE_TXT_MIGRATION_SMOKE'
  else:
   visual=report.get('reader_failure_png',{})
   both=all(visual.get(k,{}).get('status')=='CAPTURED_SYNTHETIC_ONLY' for k in ('candidate','candidate_cold'))
   report['status']='VISUAL_REVIEW_PENDING' if both else 'PARTIAL_AX_TEXT_UNAVAILABLE'
   report['machine_ax']='NOT_PASS';report['visual_review']='PENDING_INDEPENDENT_QA'
except OriginalComplete:pass
except DeadlineExceeded:
 report['status']='FAIL_OR_NOT_RUN';report['stop']='DEADLINE_EXCEEDED';report['failure_phase']=phase
except CheckpointFailure:
 report['status']='FAIL_OR_NOT_RUN';report['stop']='CHECKPOINT_WRITE_FAILED';report['failure_phase']=phase
except Exception as ex:
 report['status']='FAIL_OR_NOT_RUN';report['stop']=str(ex)[:240];report['failure_phase']=phase
 if isinstance(ex,LookupFailure):report['failed_lookup']=ex.diagnostic
 if report['steps'].get('preflight')=='PASS' and deadline-time.monotonic()>30:
  try:
   if a.cbr_derived:capture_focused_library_failure()
   if a.cbr_original:
    original_provider_failure();original_worker_error()
   report['failure_diagnostic']=runtime_failure()
  except DeadlineExceeded:report['failure_diagnostic']={'status':'DEADLINE_EXCEEDED'}
finally:
 report['not_proven']='native ledger/hash proof, '+('fresh ORIGINAL CBR/JNI, DERIVED native ledger and page-byte receipt, other RAR variant, positive Drive/session/transfer, acoustic/ducking, TTS, numeric slider, collection/cover/quota' if a.cbr_derived and a.preferences else 'fresh ORIGINAL CBR/JNI, DERIVED native ledger and page-byte receipt, other RAR variant, Drive/audio, collection/cover/preferences and cancel/quota' if a.cbr_derived else 'CBR/Drive/audio NOT_RUN, cover/preferences and cancel/quota' if a.multi_format else 'positive Drive/session/transfer, acoustic/ducking, TTS, numeric slider, other formats, collection/cover/quota' if a.preferences else 'other formats, exact anchor/collection/cover/preferences, cancel/quota')+', full G12/G13/G17 and physical device tests'
 if a.cbr_original:report['not_proven']='native raw ledger/page-byte witness, RAR5, CBR removal/reimport/restore, migration and physical benchmarks; no official release'
 report['elapsed_seconds']=round(time.monotonic()-started,2)
 atomic_report(report_file,report)
 print(json.dumps(report,ensure_ascii=True),flush=True)
if report['status'] not in ('PASS_VISIBLE_TXT_MIGRATION_SMOKE','PASS_FOCUSED_PREFERENCES'):raise SystemExit(1)
