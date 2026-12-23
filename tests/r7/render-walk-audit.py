"""Diagnostic, not gameplay recording: same 72 real Flow cels rendered side-by-side at
R6 and measured R7 lateral root travel, on identical static floor grid."""
import json, numpy as np
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
import subprocess
P=Path(__file__).resolve().parents[2]
m=json.loads((P/'motion-assets/flow-manifest.json').read_text())['clips']['mushu/walk'];audit=json.loads((P/'captures/r7-walk-audit.json').read_text())
w,h=m['w'],m['h'];cels=[]
for s in m['sheets']:
 im=Image.open(P/'motion-assets'/s['file']).convert('RGBA')
 for i in range(s['count']):
  x=i%s['cols']*w;y=i//s['cols']*h;cels.append(im.crop((x,y,x+w,y+h)))
W,H=960,620;sf=m['displayHeight']/m['contentHeight'];ax=m['anchor'][0]*sf;ay=m['anchor'][1]*sf
font=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',20)
small=ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',15)
proc=subprocess.Popen(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r','24','-i','-','-an','-c:v','libx264','-pix_fmt','yuv420p','-crf','20',str(P/'captures/r7-walk-foot-contact-diagnostic.mp4')],stdin=subprocess.PIPE)
for i in range(72):
 im=Image.new('RGB',(W,H),(22,27,31));d=ImageDraw.Draw(im)
 d.text((18,15),'Análisis lateral • fotogramas originales de Flow, sin deformación',font=font,fill='white')
 for j,(stride,label) in enumerate([(audit['oldStrideWorldPx'],'R6: desplazamiento supuesto 168 px / 3 s'),(audit['measuredStrideWorldPx'],'R7: contacto medido 258 px / 3 s + ciclo continuo')]):
  y=265+j*282;d.text((20,y-205),label,font=font,fill='white')
  d.line((15,y,945,y),fill=(181,154,100),width=2)
  for x in range(30,945,25):d.line((x,y,x,y+12),fill=(119,121,113))
  x=740-i*stride/72
  frame=i if j==0 else 35+i%36
  cel=cels[frame].resize((round(w*sf),round(h*sf)),Image.Resampling.LANCZOS)
  # R7 corrects baseline by translation only (runtime uses the same band measure).
  offset=0
  if j:
   a=np.asarray(cels[frame].getchannel('A'));baseline=np.where(a>100)[0].max();offset=(m['anchor'][1]-baseline)*sf
  im.paste(cel,(round(x-ax),round(y-ay+offset)),cel)
  d.line((x,y+5,x,y+36),fill=(83,195,164),width=2)
  d.text((20,y+32),f'Cel original {frame+1}/72 · posición raíz: {x:.1f} px',font=small,fill=(196,203,208))
 d.text((20,H-32),'Prueba aislada de contacto; no certifica perspectiva, anatomía ni juego móvil.',font=small,fill=(196,203,208))
 proc.stdin.write(im.tobytes())
proc.stdin.close();assert proc.wait()==0
