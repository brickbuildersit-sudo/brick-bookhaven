#!/usr/bin/env python3
"""One actual exact named PDF selection in isolated DocumentsUI, no direct import."""
import json,os,pathlib,re,runpy,subprocess,sys,time,xml.etree.ElementTree as ET
S=runpy.run_path(str(pathlib.Path(__file__).with_name('picker-shape.py')))
ALLOWED=set(S['ALLOWED']);pkg=sys.argv[2];serial=sys.argv[3]
def require(x,m):
 if not x:raise RuntimeError(m)
def adb(*x):return subprocess.check_output([sys.argv[1],'-s',serial,*x],text=True,stderr=subprocess.PIPE,timeout=20).strip()
def focus():
 raw=adb('shell','dumpsys','activity','activities');return {p for p in ALLOWED|{pkg} if any(p+'/' in l for l in raw.splitlines() if 'topResumedActivity' in l or 'mResumedActivity' in l)}
def tree():
 require(len(focus()&ALLOWED)==1,'DOCUMENTS_UI_FOREGROUND_REQUIRED');path='/sdcard/g14-smoke-picker.xml'
 require('dumped to' in adb('shell','uiautomator','dump',path),'UI_DUMP_FAILED');return adb('shell','cat',path)
def control(xml,labels):
 root=ET.fromstring(xml);parents={c:p for p in root.iter() for c in p};hits={}
 for n in root.iter('node'):
  if n.get('package') not in ALLOWED or not any(n.get(k) in labels for k in ('text','content-desc')):continue
  p=n
  while p is not None and p.get('clickable')!='true':p=parents.get(p)
  if p is None or p.get('enabled')!='true' or p.get('package') not in ALLOWED:continue
  b=S['region'](p,(786,1704))
  if b and (b[2]-b[0])*(b[3]-b[1])<786*1704//4:hits[id(p)]=(p.get('package'),((b[0]+b[2])//2,(b[1]+b[3])//2))
 require(len(hits)==1,'UNIQUE_PICKER_ROOT_CONTROL_REQUIRED');provider,center=next(iter(hits.values()));require(focus()=={provider},'PICKER_FOREGROUND_CHANGED');adb('shell','input','tap',*map(str,center))
try:
 require(os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('GITHUB_REPOSITORY')=='brickbuildersit-sudo/brick-bookhaven' and os.environ.get('GITHUB_REF')=='refs/heads/refactor/r50.5-engineering' and pkg in ('org.brick.bookhaven.g14perfbase','org.brick.bookhaven.g14perfcandidate') and serial=='emulator-5554','EXACT_PICKER_SCOPE')
 require(adb('emu','avd','name').splitlines()[0]=='BookHavenG14PDFCI' and adb('shell','getprop','ro.kernel.qemu')=='1','AVD_SCOPE')
 until=time.monotonic()+15
 while time.monotonic()<until and not focus()&ALLOWED:time.sleep(.3)
 xml=tree()
 # Only navigate root if fixture label truly absent. Ambiguous candidate is failure.
 if not any(n.get('text')=='new.pdf' for n in ET.fromstring(xml).iter('node')):
  control(xml,{'Mostrar raíces','Show roots'});time.sleep(.5);control(tree(),{'Descargas','Downloads'});time.sleep(.5);xml=tree()
 row=S['exact_row'](xml,(786,1704));require(focus()=={row['package']},'PICKER_FOREGROUND_CHANGED')
 adb('shell','input','tap',*map(str,row['center']))
 until=time.monotonic()+25
 while time.monotonic()<until:
  if focus()=={pkg}:break
  time.sleep(.4)
 require(focus()=={pkg},'PICKER_NOT_RETURNED')
 print(json.dumps({'status':'PICKER_RETURNED','exactFixture':'new.pdf','shape':row['shape'],'providerKnown':True,'importReceipt':'PENDING_ACTUAL_STORAGE'}))
except Exception as e:
 # Fixed finite reason only; never emit raw XML or Android identities.
 print(json.dumps({'status':'FAIL','reason':type(e).__name__,'scope':'actual picker failed or unverified'}));sys.exit(1)
