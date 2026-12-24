from reportlab.pdfgen import canvas
from pathlib import Path
import sys
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
for name,pages,lang in [('novela-larga.pdf',845,'es'),('novela-corta.pdf',3,'en')]:
 c=canvas.Canvas(str(out/name),pagesize=(612,792),pageCompression=1)
 c.setTitle('Novela sintética '+lang)
 for n in range(1,pages+1):
  c.setFont('Helvetica',10);c.drawString(72,766,'LIBRO DE PRUEBA');c.setFont('Helvetica-Bold',18);c.drawString(72,714,('Capítulo ' if lang=='es' else 'Chapter ')+str(n));c.setFont('Helvetica',11)
  for i in range(33):
   text=('La casa y el libro de la familia se leen en el jardín. Una historia para los lectores. ' if lang=='es' else 'The house and the book are in the library. The reader and the family share a story. ')
   c.drawString(72,692-i*17,text+str(n)+'-'+str(i))
  c.setFont('Helvetica',10);c.drawString(290,30,str(n));c.showPage()
 c.save()
c=canvas.Canvas(str(out/'pagina-sin-texto.pdf'),pagesize=(612,792));c.setFillColorRGB(.2,.4,.6);c.rect(80,100,400,500,fill=1);c.showPage();c.save()
