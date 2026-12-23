"""R8: prove visible floor clearance for an actual approach without repositioning pair.
No assets changed or rendered as animation. Alpha bands are observed, not anatomy."""
from pathlib import Path
import json
import numpy as np
from PIL import Image
P=Path(__file__).resolve().parents[2];M=json.loads((P/'motion-assets/flow-manifest.json').read_text())['clips']
def read(k):
 m=M[k];w,h=m['w'],m['h'];d=m['displayHeight']/m['contentHeight'];out=[]
 for s in m['sheets']:
  im=Image.open(P/'motion-assets'/s['file']).convert('RGBA')
  for i in range(s['count']):
   x=i%s['cols']*w;y=i//s['cols']*h
   out.append(im.crop((x,y,x+w,y+h)).getchannel('A').resize((round(w*d),round(h*d)),Image.Resampling.LANCZOS))
 return out,m,d
def project(cel,m,d,x,y):
 im=Image.new('L',(480,570));im.paste(cel,(round(x-m['anchor'][0]*d),round(y-m['anchor'][1]*d)));return np.asarray(im)>100
def extent(k):
 c,m,d=read(k);xs=[]
 for cel in c:
  _,x=np.where(np.asarray(cel)>100);xs.extend([float(x.min()-m['anchor'][0]*d),float(x.max()-m['anchor'][0]*d)])
 return {'left':min(xs),'right':max(xs),'maxFullBodyRootX':480-max(xs)}
mass,mm,md=read('massiel/read');a=np.asarray([project(c,mm,md,183,458) for c in mass]).any(0)
pair=M['pair/pet'];scale=pair['displayHeight']/pair['contentHeight']
contactX=183+(pair['secondaryAnchor'][0]-pair['anchor'][0])*scale
contactY=458+(pair['secondaryAnchor'][1]-pair['anchor'][1])*scale
extents={k:extent(k) for k in ['mushu/idle','mushu/rise','mushu/walk','mushu/sit']}
cel,m,d=read('mushu/walk')
candidates=[]
for x0 in range(382,401):
 l=x0-contactX;vals=[]
 for d0 in np.linspace(0,l,101):
  x=x0-d0;f=35+int(d0/(5.5*d));n=np.sum(a&project(cel[f],m,d,x,contactY));vals.append(int(n))
 candidates.append({'startX':x0,'endX':contactX,'distance':l,'maxConservativeMassielOverlapPixels':max(vals),'idleRightClippedPx':max(0,x0+extents['mushu/idle']['right']-480),'riseRightClippedPx':max(0,x0+extents['mushu/rise']['right']-480)})
report={'sceneViewport':[480,570],'pairContact':[contactX,contactY],'thresholdAlpha':100,'extentsAfterUniformWorldScale':extents,'candidateRightStarts':candidates,'verdict':'NO RELEASE: full body clearance impossible to right of contact; left approach requires reverse/turn and overlaps actor geometry; do not regress current stance by clipping tail.'}
(P/'captures/r8-lateral-strip-audit.json').write_text(json.dumps(report,indent=2))
print(json.dumps({k:v for k,v in report.items() if k!='candidateRightStarts'},indent=2))
print('candidate x392:',next(c for c in candidates if c['startX']==392))
