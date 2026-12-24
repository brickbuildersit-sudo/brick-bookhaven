from pathlib import Path
from reportlab.pdfgen import canvas
import sys
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
c=canvas.Canvas(str(out/'paginas-exactas.pdf'),pagesize=(612,792),pageCompression=1);c.setTitle('Paginas exactas')
for n in (1,2,3,4):
 c.setFont('Helvetica',10);c.drawString(72,766,'NOVELA SINTETICA')
 if n==3:c.rect(80,150,400,400,fill=1)
 else:
  c.setFont('Helvetica-Bold',18);c.drawString(72,720,f'Inicio exclusivo {n}');c.setFont('Helvetica',11)
  for i in range(32):c.drawString(72,692-i*17,f'La casa y el libro en el jardin. Texto propio de pagina {n}, fila {i:02d}.')
  c.drawString(72,130,'2026');c.drawString(72,110,f'Ultima marca exclusiva {n}.')
 c.setFont('Helvetica',10);c.drawString(290,30,str(n));c.showPage()
c.save()
