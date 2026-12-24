from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
import sys
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
font='/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf'
bold='/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf'
def scanned(marker,lang='es',folio=None):
 im=Image.new('RGB',(1224,1584),'#fdfcf8');d=ImageDraw.Draw(im)
 d.text((115,95),'BIBLIOTECA SINTÉTICA',font=ImageFont.truetype(font,22),fill='#242424')
 d.text((115,175),marker,font=ImageFont.truetype(bold,48),fill='#151515')
 if lang=='es':body=['En la mañana, Lucía encontró un pequeño libro.','La niña leyó una historia de océanos y montañas.','Cada página tenía una explicación y una canción.','El árbol del jardín protegía a los lectores.','La familia se reunió después de la lectura.','¿Quién abrió la puerta? El gato volvió tranquilo.','La información conserva su significado original.']
 else:body=['The reader discovered a small book in the library.','The family and the child read a story in the garden.','Every page held a simple explanation for the reader.','The book opened and the reader continued the story.','This is a synthetic page with ordinary English text.']
 for i,line in enumerate(body):
  d.text((115,320+i*66+(45 if i>=3 else 0)),line,font=ImageFont.truetype(font,32),fill='#171717')
 if lang=='es':d.text((115,1390),'1 Nota al pie: ejemplo de anotación.',font=ImageFont.truetype(font,23),fill='#171717')
 if folio is not None:d.text((600,1515),str(folio),font=ImageFont.truetype(font,24),fill='#171717')
 return im
def image_page(c,im,w=612,h=792):
 c.drawImage(ImageReader(im),0,0,width=w,height=h);c.showPage()
c=canvas.Canvas(str(out/'escaneo.pdf'),pagesize=(612,792),pageCompression=1);c.setTitle('Escaneo sintético')
image_page(c,scanned('Capítulo I: la lectura','es',1));image_page(c,scanned('Chapter II: library','en',2));c.save()
# Clear double-page gutter, one physical PDF source page.
left=scanned('IZQUIERDA PRIMERO','es',6);right=scanned('DERECHA DESPUÉS','es',7)
spread=Image.new('RGB',(2500,1584),'white');spread.paste(left,(0,0));spread.paste(right,(1276,0))
c=canvas.Canvas(str(out/'doble-hoja.pdf'),pagesize=(1250,792),pageCompression=1);c.setTitle('Doble hoja');image_page(c,spread,1250,792);c.save()
# Digital text, body image with digital folio, blank and legitimate short text.
c=canvas.Canvas(str(out/'mixto.pdf'),pagesize=(612,792),pageCompression=1);c.setTitle('Mixto')
c.setFont('Helvetica-Bold',18);c.drawString(72,720,'Capitulo nativo');c.setFont('Helvetica',12);c.drawString(72,680,'La casa y el libro de la familia se leen en el jardin.');c.showPage()
c.drawImage(ImageReader(scanned('CUERPO ESCANEADO','es')),0,0,width=612,height=792);c.setFont('Helvetica',10);c.drawString(302,22,'2');c.showPage()
c.showPage()
c.setFont('Helvetica-Bold',18);c.drawString(72,700,'Interludio');c.showPage();c.save()
c=canvas.Canvas(str(out/'blanco.pdf'),pagesize=(612,792));c.setTitle('Blanco');c.showPage();c.save()
# Reuse the same self-authored image across a moderate document to test
# checkpoint cancellation without generating huge assets.
c=canvas.Canvas(str(out/'reanudar.pdf'),pagesize=(612,792),pageCompression=1);c.setTitle('Reanudar OCR')
for n in range(1,9):
 if n in (2,5,8):image_page(c,scanned('Capítulo de prueba '+str(n),'es',n))
 else:
  c.setFont('Helvetica-Bold',18);c.drawString(72,720,'Capitulo '+str(n));c.setFont('Helvetica',12);c.drawString(72,680,'La casa y el libro de la familia se leen en el jardin.');c.showPage()
c.save()
