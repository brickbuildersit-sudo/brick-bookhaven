#!/usr/bin/env python3
"""One actual exact named PDF selection in isolated DocumentsUI, no direct import."""
import json,os,pathlib,re,runpy,subprocess,sys,time,xml.etree.ElementTree as ET
S=runpy.run_path(str(pathlib.Path(__file__).with_name('picker-shape.py')))
ALLOWED=set(S['ALLOWED']);pkg=serial=None
def require(x,m):
 if not x:raise RuntimeError(m)
def adb(*x):return subprocess.check_output([sys.argv[1],'-s',serial,*x],text=True,stderr=subprocess.PIPE,timeout=20).strip()
def focus():
 raw=adb('shell','dumpsys','activity','activities');return {p for p in ALLOWED|{pkg} if any(p+'/' in l for l in raw.splitlines() if 'topResumedActivity' in l or 'mResumedActivity' in l)}
def tree():
 providers=focus()&ALLOWED;require(len(providers)==1,'DOCUMENTS_UI_FOREGROUND_REQUIRED');provider=next(iter(providers));path='/sdcard/g14-smoke-picker.xml'
 require('dumped to' in adb('shell','uiautomator','dump',path),'UI_DUMP_FAILED')
 require(focus()=={provider},'PICKER_FOREGROUND_CHANGED')
 raw=adb('shell','cat',path);require(focus()=={provider},'PICKER_FOREGROUND_CHANGED');return raw
def root_control(xml,labels):
 root=ET.fromstring(xml);parents={c:p for p in root.iter() for c in p};hits={}
 for n in root.iter('node'):
  if n.get('package') not in ALLOWED or not any(n.get(k) in labels for k in ('text','content-desc')):continue
  p=n
  while p is not None and p.get('clickable')!='true':p=parents.get(p)
  if p is None or p.get('enabled')!='true' or p.get('package') not in ALLOWED:continue
  b=S['region'](p,(786,1704))
  label=S['region'](n,(786,1704))
  if b and label and n.get('enabled')=='true' and p.get('package')==n.get('package') and (b[2]-b[0])*(b[3]-b[1])<786*1704//4:
   x,y,z,w=max(b[0],label[0]),max(b[1],label[1]),min(b[2],label[2]),min(b[3],label[3])
   if x<z and y<w:hits[id(p)]=(p.get('package'),((x+z)//2,(y+w)//2))
 require(len(hits)<=1,'AMBIGUOUS_PICKER_ROOT_CONTROL')
 return next(iter(hits.values())) if hits else None
def wait_find(kind,seconds):
 # Same actual DocumentsUI path validated by G12: wait for exact row, then
 # Show roots/Downloads only when absent. Ambiguity is never retried/tapped.
 end=time.monotonic()+seconds
 while True:
  xml=tree()
  if kind=='file':
   n=[n for n in ET.fromstring(xml).iter('node') if n.get('package') in ALLOWED and n.get('text')=='new.pdf']
   if n:
    require(len(n)==1,'AMBIGUOUS_FIXTURE_LABEL')
    try:return S['exact_row'](xml,(786,1704))
    except AssertionError:raise RuntimeError('FIXTURE_ROW_NOT_ADMISSIBLE') from None
  else:
   target=root_control(xml,{'Mostrar raíces','Show roots'} if kind=='roots' else {'Descargas','Downloads'})
   if target:return target
  if time.monotonic()>=end:return None
  time.sleep(.3)
def tap_root(target):
 require(target is not None,'PICKER_ROOT_CONTROL_ABSENT');provider,center=target
 require(focus()=={provider},'PICKER_FOREGROUND_CHANGED');adb('shell','input','tap',*map(str,center))
SAFE_CODES={'EXACT_PICKER_SCOPE','AVD_SCOPE','DOCUMENTS_UI_FOREGROUND_REQUIRED','UI_DUMP_FAILED','PICKER_FOREGROUND_CHANGED','AMBIGUOUS_PICKER_ROOT_CONTROL','AMBIGUOUS_FIXTURE_LABEL','FIXTURE_ROW_NOT_ADMISSIBLE','PICKER_ROOT_CONTROL_ABSENT','FIXTURE_ABSENT_AFTER_DOWNLOADS','PICKER_NOT_RETURNED'}
def finite_reason(e):
 if isinstance(e,RuntimeError) and str(e) in SAFE_CODES:return str(e)
 if isinstance(e,subprocess.TimeoutExpired):return 'ADB_TIMEOUT'
 if isinstance(e,subprocess.CalledProcessError):return 'ADB_COMMAND_FAILED'
 if isinstance(e,ET.ParseError):return 'XML_PARSE_FAILED'
 return 'UNCLASSIFIED_PICKER_FAILURE'
def main():
 global pkg,serial
 pkg,serial=sys.argv[2:4]
 phase='SCOPE';route=[]
 try:
  require(os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('GITHUB_REPOSITORY')=='brickbuildersit-sudo/brick-bookhaven' and os.environ.get('GITHUB_REF')=='refs/heads/refactor/r50.5-engineering' and pkg in ('org.brick.bookhaven.g14perfbase','org.brick.bookhaven.g14perfcandidate') and serial=='emulator-5554','EXACT_PICKER_SCOPE')
  require(adb('emu','avd','name').splitlines()[0]=='BookHavenG14PDFCI' and adb('shell','getprop','ro.kernel.qemu')=='1','AVD_SCOPE')
  until=time.monotonic()+15
  while time.monotonic()<until and not focus()&ALLOWED:time.sleep(.3)
  phase='INITIAL_FILE';row=wait_find('file',5)
  if row is None:
   phase='ROOTS';tap_root(wait_find('roots',5));route.append('ROOTS')
   phase='DOWNLOADS';tap_root(wait_find('downloads',10));route.append('DOWNLOADS')
   phase='AFTER_DOWNLOADS';row=wait_find('file',10);require(row is not None,'FIXTURE_ABSENT_AFTER_DOWNLOADS')
  require(focus()=={row['package']},'PICKER_FOREGROUND_CHANGED')
  phase='FILE_TAP';route.append(row['shape'])
  adb('shell','input','tap',*map(str,row['center']))
  phase='RETURN';until=time.monotonic()+25
  while time.monotonic()<until:
   if focus()=={pkg}:break
   time.sleep(.4)
  require(focus()=={pkg},'PICKER_NOT_RETURNED')
  print(json.dumps({'status':'PICKER_RETURNED','exactFixture':'new.pdf','shape':row['shape'],'providerKnown':True,'importReceipt':'PENDING_ACTUAL_STORAGE','route':route}))
 except Exception as e:
  # Fixed finite reason only; never emit raw XML or Android identities.
  print(json.dumps({'status':'FAIL','reason':finite_reason(e),'phase':phase,'route':route,'scope':'actual picker failed or unverified'}));sys.exit(1)
 
if __name__=='__main__':main()
