"""Contact gate for front/rear Flow sources. Does not fabricate root motion."""
from pathlib import Path
import subprocess,hashlib,json
import numpy as np
from PIL import Image,ImageDraw,ImageFont
P=Path(__file__).resolve().parents[2];SRC=P.parent/'animation-lab-flow'/'r7-results';OUT=P/'captures'
# Visible paw stance intervals hand-inspected from 8fps source crop. They are
# observation windows, not inferred complete gait cycles. Rear tail overlap
# means some apparent contact candidate points cannot be identified uniquely.
windows={
 'front':[('viewer-left',0,20),('viewer-right',20,36),('viewer-left',42,58)],
 'rear':[('viewer-left',6,24),('viewer-right',30,40),('viewer-left',48,54),('viewer-right',60,68)]
}
report={}
for name in ['front','rear']:
 source=SRC/('mushu-'+name+'-straight.mp4')
 raw=subprocess.check_output(['ffmpeg','-v','error','-i',str(source),'-f','rawvideo','-pix_fmt','rgb24','-'])
 frames=np.frombuffer(raw,np.uint8).reshape(-1,720,1280,3)
 obs=[]
 for i,frame in enumerate(frames):
  f=frame.astype(np.int16);mask=(f[:,:,1]-np.maximum(f[:,:,0],f[:,:,2])<45)&(f[:,:,0]>50)
  ys,xs=np.where(mask);top=ys.min();cx=np.median(xs[ys<top+120]);cut=35 if name=='rear' else 15
  l=mask[:,int(cx-100):int(cx-cut)];r=mask[:,int(cx+cut):int(cx+100)]
  headWidths=[]
  for y in range(top+80,top+140):
   xx=np.where(mask[y])[0];headWidths.append(xx.max()-xx.min() if len(xx) else 0)
  obs.append({'frame':i,'headX':float(cx),'top':int(top),'wholeHeight':int(ys.max()-top),
    'headWidthProxy':float(np.median(headWidths)),
    'viewer-left':float(np.quantile(np.where(l)[0],.999)),
    'viewer-right':float(np.quantile(np.where(r)[0],.999))})
 stats=[]
 for side,start,end in windows[name]:
  samples=[o[side] for o in obs[start:end+1]];v=np.diff(samples)
  # Fit signed velocity of contact band across several frames. A positive
  # rear-view slope or negative front-view slope is expected in-place.
  stats.append({'side':side,'start':start,'end':end,'netRawPx':samples[-1]-samples[0],
    'medianRawPxPerCel':float(np.median(v)),'linearFitRawPxPerCel':float(np.polyfit(np.arange(len(samples)),samples,1)[0]),
    'expectedSignFraction':float(np.mean(v<0 if name=='front' else v>0))})
 h=np.array([o['headWidthProxy'] for o in obs]);whole=np.array([o['wholeHeight'] for o in obs])
 report[name]={'sha256':hashlib.sha256(source.read_bytes()).hexdigest(),'sourceFrames':len(obs),'stanceWindows':stats,
  'headWidthFirstLastPct':float((h[-1]/h[0]-1)*100),'headProxyRange':[float(h.min()),float(h.max())],
  'wholeHeightRange':[int(whole.min()),int(whole.max())],
  'verdict':'CANDIDATE ONLY — no unique root displacement after body scale drift and occlusion; no world movement approved.',
  'notes':'Front visible stance slopes roughly agree, but only one full cycle, source head size grows and lacks stable neutral loop so root scale/projection decomposition is not identifiable.' if name=='front' else 'Rear visible near paws are partly masked by tail and body; selected contact-window slopes disagree strongly. Tail/paw bottom can be confused even with center exclusion. Far limbs not independently observable.',
  'observations':obs}
 # Chart traces from actual frame bands; not deterministic pose estimator.
 W,H=1000,540;chart=Image.new('RGB',(W,H),(22,27,31));d=ImageDraw.Draw(chart)
 font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',20);small=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',14)
 d.text((22,14),f'{name.upper()} • visible contact bands (raw pixels, source not approved)',font=font,fill='white')
 xmin,xmax=62,970;ymin,ymax=82,443
 levels=[o[k] for o in obs for k in ['viewer-left','viewer-right']];lo=int(min(levels)//10*10);hi=int(max(levels)//10*10+10)
 def plot(i,y):return xmin+(xmax-xmin)*i/71,ymax-(ymax-ymin)*(y-lo)/(hi-lo)
 for y in range(lo,hi+1,10):
  xp,yp=plot(0,y);d.line((xp,yp,xmax,yp),fill=(60,65,69));d.text((10,yp-7),str(y),font=small,fill='white')
 for side,start,end in windows[name]:
  z1,_=plot(start,lo);z2,_=plot(end,lo);d.rectangle((z1,ymin,z2,ymin+12),fill=(39,139,111) if side=='viewer-left' else (165,95,61))
 for side,color in [('viewer-left',(82,224,175)),('viewer-right',(255,158,93))]:
  d.line([plot(o['frame'],o[side]) for o in obs],fill=color,width=3)
 d.text((40,475),'Viewer-left (green) / viewer-right (orange) lower contact band. Selected windows marked above.',font=small,fill='white')
 d.text((40,502),'Projection, hidden paws and scale drift remain unverified.',font=small,fill='white')
 chart.save(OUT/f'r7-straight-{name}-contact.png')
(OUT/'r7-straight-view-audit.json').write_text(json.dumps(report,indent=2))
for name,r in report.items():print(name,json.dumps({k:v for k,v in r.items() if k!='observations'},indent=2))
