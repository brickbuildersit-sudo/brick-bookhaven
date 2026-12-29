#!/usr/bin/env python3
"""Original synthetic text, rendered image-only PDF. No user files or external inputs."""
import hashlib,json,pathlib,sys,io,textwrap
from PIL import Image,ImageDraw,ImageFont
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
out=pathlib.Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
fontroot=pathlib.Path('/usr/share/fonts/truetype/dejavu')
regular=fontroot/'DejaVuSerif.ttf';bold=fontroot/'DejaVuSerif-Bold.ttf'
font_hash=lambda p:hashlib.sha256(p.read_bytes()).hexdigest()
fonts={'regular':font_hash(regular),'bold':font_hash(bold)}
ES=[
 ('El mapa de la luna','La brújula quedó junto al reloj.\nEl pingüino miró el océano azul.\nUna lámpara iluminó la página.\nDespués, guardé la huella en papel.'),
 ('Memoria del jardín','La niña encontró una pequeña flor.\nEl colibrí bebió durante la mañana.\nEl huésped llamó a nuestra puerta.\nMañana revisaremos la colección.'),
 ('Un paseo de invierno','El viento abrió la ventana del taller.\nBajo el árbol dormía un gato gris.\nLa música cesó al caer la tarde.\nVolvimos al hogar con alegría.'),
 ('Notas del laboratorio','La medición indicó siete unidades.\nEl cálculo confirmó la proporción.\nLa muestra permaneció en su caja.\nAnotamos el resultado sin cambios.'),
 ('El cuaderno de viajes','La estación estaba cerca del río.\nUn fotógrafo pidió una dirección.\nLa señora respondió con amabilidad.\nCaminamos hasta el próximo puente.'),
 ('La torre del faro','La luz atravesó la niebla espesa.\nLa capitana trazó una ruta segura.\nEl marinero ajustó el pequeño motor.\nMás tarde, cesó la lluvia.'),
 ('Invitación al bosque','Caminé despacio por el sendero.\nUn zorzal cantó entre las ramas.\nLas hojas cubrían el suelo húmedo.\nEl aroma del té llenó la casa.'),
 ('La biblioteca del barrio','El índice mostró cada capítulo.\nLa encuadernación tenía un diseño útil.\nLa lectura continuó sin interrupción.\nUna nota quedó junto al margen.')]
EN=[
 ('A quiet observatory','The compass rested beside the clock.\nA silver lantern lit the narrow path.\nThe planet appeared above the trees.\nWe recorded the view in a notebook.'),
 ('The garden archive','A small bird visited the fountain.\nThe gardener planted a purple flower.\nA visitor asked about the old gate.\nWe returned before the evening rain.'),
 ('Winter at the workshop','The wind pushed against the window.\nA gray cat slept beside the warm chair.\nThe music faded as daylight ended.\nWe walked home beneath the stars.'),
 ('Notes from the laboratory','The sample remained inside its box.\nThe second measurement agreed closely.\nA careful observer checked the scale.\nWe recorded the result without changes.'),
 ('The station notebook','The train stopped near the river.\nA traveler asked for the next platform.\nThe steward gave a clear direction.\nWe crossed the bridge before sunset.'),
 ('A distant lighthouse','The lamp shone through heavy fog.\nThe captain marked a different route.\nA sailor adjusted the narrow sail.\nThe rain stopped later that night.'),
 ('A walk in the woods','I followed the path along the hill.\nA robin sang between the branches.\nFallen leaves covered the damp earth.\nThe smell of tea filled the cottage.'),
 ('The neighborhood library','The index listed every chapter.\nThe volume had a sturdy binding.\nReading resumed without interruption.\nA short note remained in the margin.')]
def draw_region(im,x,y,w,h,heading,body,folio):
 d=ImageDraw.Draw(im); f=ImageFont.truetype(str(regular),36); fb=ImageFont.truetype(str(bold),42)
 d.text((x+78,y+150),heading,font=fb,fill=0)
 yy=y+290
 for line in body.split('\n'):
  assert d.textlength(line,font=f)<w-150,(line,w)
  d.text((x+78,yy),line,font=f,fill=0);yy+=76
 f2=ImageFont.truetype(str(regular),30); d.text((x+w//2,y+h-70),str(folio),font=f2,fill=0,anchor='mm')
 return {'heading':heading,'body':body,'folio':str(folio),'text':heading+'\n'+body+'\n'+str(folio)}
pdf=out/'ocr-corpus.pdf'; c=canvas.Canvas(str(pdf),pagesize=(600,800),invariant=1,pageCompression=1)
ref=[]
def append_scan(lang,columns,entries,page):
 if columns==1:
  w,h=1200,1600; im=Image.new('L',(w,h),255); regions=[draw_region(im,0,0,w,h,*entries[0],page)]
 else:
  w,h=2200,1400;im=Image.new('L',(w,h),255);regions=[draw_region(im,i*1100,0,1100,h,*entry,page*2+i-1) for i,entry in enumerate(entries)]
 c.setPageSize((w/2,h/2));c.drawImage(ImageReader(im),0,0,w/2,h/2);c.showPage()
 ref.append({'page':page,'language':lang,'columns':columns,'extraction':'ocr','regions':regions,'expected':'\n'.join(r['text'] for r in regions)})
page=1
for lang,entries in [('es',ES),('en',EN)]:
 for i in range(4):append_scan(lang,1,[entries[i]],page);page+=1
 for i in range(4):
  append_scan(lang,2,[entries[(i+4)%8],entries[(i+5)%8]],page);page+=1
# Controls: one truly blank scan, one digital page; do not include either in OCR CER/WER.
im=Image.new('L',(1200,1600),255);c.setPageSize((600,800));c.drawImage(ImageReader(im),0,0,600,800);c.showPage();ref.append({'page':page,'language':'','columns':0,'extraction':'empty','regions':[],'expected':''});page+=1
c.setPageSize((600,800));c.setFont('Helvetica-Bold',20);c.drawString(65,685,'Digital control page');c.setFont('Helvetica',14);c.drawString(65,620,'This sentence lives in the text layer.');c.drawString(295,30,str(page));c.showPage();ref.append({'page':page,'language':'en','columns':1,'extraction':'native','regions':[],'expected':'Digital control page\nThis sentence lives in the text layer.\n'+str(page)})
c.save()
manifest={'schema':1,'source':'Original synthetic text and raster layouts; no real books','pdfSha256':hashlib.sha256(pdf.read_bytes()).hexdigest(),'pdfBytes':pdf.stat().st_size,'fontsSha256':fonts,'scannedPages':16,'totalPages':18,'pages':ref}
(out/'ocr-reference.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
print(json.dumps({k:v for k,v in manifest.items() if k!='pages'},indent=2))
