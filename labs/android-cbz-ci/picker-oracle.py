"""Strict independent SAF UI evidence, disposable emulator only. No URI logging."""
import os,pathlib,re,struct,subprocess,time,xml.etree.ElementTree as ET
PACKAGE='org.brick.bookhaven.nativegamelab31'
ALLOWED=('com.android.documentsui','com.google.android.documentsui')
def region(n,viewport):
 match=re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]",n.get('bounds',''),flags=re.ASCII)
 if not match:return None
 x0,y0,x1,y1=map(int,match.groups());w,h=viewport
 if 0<=x0<x1<=w and 0<=y0<y1<=h:return (x0,y0,x1,y1)
def exact_row(xml,viewport):
 assert len(viewport)==2 and all(isinstance(v,int) and 0<v<=4096 for v in viewport),'Invalid screen viewport'
 root=ET.fromstring(xml);parents={child:node for node in root.iter() for child in node}
 matches=[n for n in root.iter('node') if n.get('package') in ALLOWED and n.get('text')=='new.cbz' and n.get('enabled')=='true' and region(n,viewport)]
 assert len(matches)==1,'Exact fixture file row is not unique/visible'
 leaf=matches[0];leaf_box=region(leaf,viewport);node=leaf
 while node is not None:
  b=region(node,viewport)
  if node.get('package') in ALLOWED and node.get('enabled')=='true' and node.get('clickable')=='true' and b and b[3]-b[1]<=300 and b[0]<=leaf_box[0]<leaf_box[2]<=b[2] and b[1]<=leaf_box[1]<leaf_box[3]<=b[3]:
   center=((b[0]+b[2])//2,(b[1]+b[3])//2)
   assert 0<=center[0]<viewport[0] and 0<=center[1]<viewport[1]
   return {'package':node.get('package'),'bounds':b,'center':center,'resource':node.get('resource-id','').split('/')[-1],'leafBounds':leaf_box}
  node=parents.get(node)
 raise AssertionError('No enabled clickable file row or row bounds too broad')
def foreground(adb):
 raw=adb('shell','dumpsys','activity','activities')
 found=set()
 for l in raw.splitlines():
  if 'mResumedActivity' not in l and 'topResumedActivity' not in l:continue
  for p in (*ALLOWED,PACKAGE):
   if p+'/' in l:found.add(p)
 return next(iter(found)) if len(found)==1 else 'OTHER_OR_AMBIGUOUS'
def snap(a,adb,path):
 fg=foreground(adb);assert fg in (*ALLOWED,PACKAGE),'Unapproved screenshot source'
 raw=subprocess.run([a.adb,'-P',str(a.adb_port),'-s',a.serial,'exec-out','screencap','-p'],check=True,capture_output=True,timeout=30).stdout
 assert raw[:8]==b'\x89PNG\r\n\x1a\n' and raw[12:16]==b'IHDR'
 viewport=struct.unpack('>II',raw[16:24]);assert all(0<v<=4096 for v in viewport)
 assert foreground(adb)==fg,'Screenshot source changed during capture'
 path.write_bytes(raw);return fg,viewport
def pick(a,report,adb):
 # preflight was already enforced by wrapper; repeat independent guards here.
 assert os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('CI')=='true' and os.environ.get('GITHUB_REPOSITORY')=='brickbuildersit-sudo/brick-bookhaven' and os.environ.get('GITHUB_REF')=='refs/heads/refactor/r50.5-engineering'
 assert a.serial=='emulator-5554' and a.adb_port==5037 and a.package_name==PACKAGE and adb('shell','getprop','ro.kernel.qemu')=='1'
 assert adb('shell','settings','get','global','airplane_mode_on')=='1' and not re.search(r'account\s*\{',adb('shell','dumpsys','account'),re.I)
 assert foreground(adb) in ALLOWED,'System picker not resumed'
 path=pathlib.Path(a.report);prefix=path.stem.removesuffix('-runtime')+'-' if path.stem.startswith('arm-') else ''
 record={'status':'NOT_DELIVERED','snapshots':[]};report['saf_picker_oracle']=record
 def capture(name):
  fg=foreground(adb)
  if fg not in (*ALLOWED,PACKAGE):record['snapshots'].append({'phase':name,'foreground':fg});return
  try:
   captured,viewport=snap(a,adb,path.with_name(prefix+'picker-'+name+'.png'));record['snapshots'].append({'phase':name,'foreground':captured,'viewport':viewport});return viewport
  except Exception:record['snapshots'].append({'phase':name,'foreground':fg,'capture':'FAILED'})
 viewport=capture('before');assert viewport,'No safe picker viewport, tap prohibited'
 x='/sdcard/bh-cbz-picker-oracle.xml'
 assert 'dumped to' in adb('shell','uiautomator','dump',x)
 row=exact_row(adb('shell','cat',x),viewport);record['row']=row
 p=adb('shell','pidof',PACKAGE);assert p.isdecimal();assert foreground(adb)==row['package']
 t=time.monotonic();center=row['center'];adb('shell','input','tap',str(center[0]),str(center[1]))
 record['tap']='ONCE_EXACT_CLICKABLE_ROW'
 capture('after')
 # Require real native SAF activity-result receipt before considering any
 # importer phase or measuring performance. The 120s broker expiry is unchanged.
 while time.monotonic()-t<35:
  raw=adb('logcat','-d','--pid='+p,'-s','BH_SAF')
  positive=re.findall(r'\bSELECTED_SYNTHETIC_new\.cbz\s*$',raw,re.M)
  denial=re.findall(r'\bCANCELLED_OR_DENIED\s*$',raw,re.M)
  if positive:
   assert len(positive)==1 and not denial,'Ambiguous SAF result'
   record.update(status='SELECTED_EXACT',receiptMs=round((time.monotonic()-t)*1000),foreground=foreground(adb));capture('receipt');return
  if denial:record['status']='DENIED';capture('denied');raise RuntimeError('Native SAF result denied')
  time.sleep(1)
 capture('undelivered');record['durationMs']=round((time.monotonic()-t)*1000)
 raise RuntimeError('Exact user selection lacked native ActivityResult receipt; import not tested')
if __name__=='__main__':
 def node(text='',click='false',package=ALLOWED[0],bounds='[0,10][300,100]',enabled='true',child=''):
  return f'<node text="{text}" clickable="{click}" package="{package}" bounds="{bounds}" enabled="{enabled}">{child}</node>'
 def xml(*nodes):return '<hierarchy>'+''.join(nodes)+'</hierarchy>'
 leaf=node('new.cbz',bounds='[20,25][150,45]');parent=node(click='true',child=leaf)
 assert exact_row(xml(parent),(400,800))['bounds']==(0,10,300,100)
 for case in (xml(parent,parent),xml(node(click='true',child=leaf,bounds='[-1,0][300,100]')),xml(node(click='true',child=leaf,bounds='[0,0][401,100]')),xml(node(click='true',child=leaf,bounds='[0,0][300,100]junk')),xml(node(click='true',child=leaf,bounds='[0,50][300,100]')),xml(node('new.cbz',click='true',bounds='[420,20][500,60]')),xml(node(click='true',child=leaf,bounds='[0,0][500,800]')),xml(node(click='true',child=leaf,package='foreign')),xml(node(click='true',child=leaf,enabled='false')),xml(node('wrong.cbz',click='true'))):
  try:exact_row(case,(400,800))
  except AssertionError:pass
  else:raise AssertionError('Invalid row accepted')
 print('PASS exact selectable row + 10 negative cases')
