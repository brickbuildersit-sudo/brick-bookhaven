"""Strict independent SAF UI evidence, disposable emulator only. No URI logging."""
import os,pathlib,re,struct,subprocess,time,xml.etree.ElementTree as ET
PACKAGE='org.brick.bookhaven.g14perfbase'
ALLOWED=('com.android.documentsui','com.google.android.documentsui')
def region(n,viewport):
 match=re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]",n.get('bounds',''),flags=re.ASCII)
 if not match:return None
 x0,y0,x1,y1=map(int,match.groups());w,h=viewport
 if 0<=x0<x1<=w and 0<=y0<y1<=h:return (x0,y0,x1,y1)
def exact_row(xml,viewport):
 assert len(viewport)==2 and all(isinstance(v,int) and 0<v<=4096 for v in viewport),'Invalid screen viewport'
 root=ET.fromstring(xml);parents={child:node for node in root.iter() for child in node}
 matches=[n for n in root.iter('node') if n.get('package') in ALLOWED and n.get('text')=='new.pdf' and n.get('enabled')=='true' and region(n,viewport)]
 assert len(matches)==1,'Exact fixture file row is not unique/visible'
 leaf=matches[0];leaf_box=region(leaf,viewport);node=parents.get(leaf)
 # The actual DocumentsUI provider is a grid (CI snapshot 786x1704,
 # CBZ prior grid card 335x439), not only a <=300px list. Never select a
 # root/grid container or a container with another file label.
 w,h=viewport
 other=[n for n in root.iter('node') if n is not leaf and n.get('package') in ALLOWED and re.fullmatch(r'[A-Za-z0-9_.-]+\.(?:cbz|pdf|txt|epub|cbr)',n.get('text',''),re.I)]
 def overlap(a,b):return a[0]<b[2] and a[2]>b[0] and a[1]<b[3] and a[3]>b[1]
 while node is not None:
  b=region(node,viewport)
  bw,bh=(b[2]-b[0],b[3]-b[1]) if b else (0,0)
  # Common height/area limits protect against whole-root ancestors. A
  # horizontal list row has a stricter absolute height, while a grid card
  # must also be narrower than 60% of the viewport.
  shape=('LIST_ROW' if bh<=300 else 'GRID_CARD' if bw*10<=w*6 else None) if bw and bh and bh*100<=h*35 and bw*bh*5<=w*h else None
  if node.get('package') in ALLOWED and node.get('enabled')=='true' and node.get('clickable')=='true' and b and shape and b[0]<=leaf_box[0]<leaf_box[2]<=b[2] and b[1]<=leaf_box[1]<leaf_box[3]<=b[3] and not any(n in node.iter() or (region(n,viewport) and overlap(b,region(n,viewport))) for n in other):
   center=((b[0]+b[2])//2,(b[1]+b[3])//2)
   assert 0<=center[0]<viewport[0] and 0<=center[1]<viewport[1]
   return {'package':node.get('package'),'bounds':b,'shape':shape,'center':center,'resource':node.get('resource-id','').split('/')[-1],'leafBounds':leaf_box}
  node=parents.get(node)
 raise AssertionError('No unique bounded clickable fixture row/card')
if __name__=='__main__':
 def node(text='',click='false',package=ALLOWED[0],bounds='[0,10][300,100]',enabled='true',child=''):
  return f'<node text="{text}" clickable="{click}" package="{package}" bounds="{bounds}" enabled="{enabled}">{child}</node>'
 def xml(*nodes):return '<hierarchy>'+''.join(nodes)+'</hierarchy>'
 leaf=node('new.pdf',bounds='[20,25][150,45]');parent=node(click='true',child=leaf)
 assert exact_row(xml(parent),(400,800))['bounds']==(0,10,300,100)
 for case in (xml(parent,parent),xml(node(click='true',child=leaf,bounds='[-1,0][300,100]')),xml(node(click='true',child=leaf,bounds='[0,0][401,100]')),xml(node(click='true',child=leaf,bounds='[0,0][300,100]junk')),xml(node(click='true',child=leaf,bounds='[0,50][300,100]')),xml(node('new.pdf',click='true',bounds='[420,20][500,60]')),xml(node(click='true',child=leaf,bounds='[0,0][500,800]')),xml(node(click='true',child=leaf,package='foreign')),xml(node(click='true',child=leaf,enabled='false')),xml(node('wrong.pdf',click='true'))):
  try:exact_row(case,(400,800))
  except AssertionError:pass
  else:raise AssertionError('Invalid row accepted')
 # Exact representative card from synthetic screenshot, distinct PDF tile adjacent.
 gridleaf=node('new.pdf',bounds='[149,810][248,845]')
 grid=node(click='true',bounds='[49,449][384,888]',child=gridleaf)
 pdf=node('other.cbz',bounds='[500,810][601,845]')
 card=exact_row(xml(grid,pdf),(786,1704));assert card['bounds']==(49,449,384,888) and card['center']==(216,668) and card['shape']=='GRID_CARD'
 bad=(xml(node(click='true',bounds='[0,0][786,1704]',child=gridleaf)),
      xml(node(click='true',bounds='[0,449][600,888]',child=gridleaf)),
      xml(node(click='true',bounds='[49,300][384,1000]',child=gridleaf)),
      xml(node(click='true',bounds='[49,449][384,888]',child=gridleaf+node('other.cbz',bounds='[250,810][350,845]'))),
      xml(grid,node('other.cbz',bounds='[250,810][350,845]')),
      xml(node(click='true',bounds='[0,449][786,749]',child=node('new.pdf',bounds='[20,600][140,640]')+node('other.cbz',bounds='[400,600][500,640]'))))
 for case in bad:
  try:exact_row(case,(786,1704))
  except AssertionError:pass
  else:raise AssertionError('Oversized/ambiguous fixture card accepted')
 print('PASS exact list row and representative grid card; 16 negative malformed/oversized/ambiguous cases')
