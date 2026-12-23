from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from PIL import Image
import random, sys
r=random.Random(17)
out=sys.argv[1]
c=canvas.Canvas(out,pagesize=(540,720))
c.drawImage(ImageReader(Image.new('RGB',(1600,1400),(185,24,55))),0,0,540,720)
c.showPage()
for i in range(10):
    im=Image.frombytes("RGB",(1100,900),r.randbytes(1100*900*3))
    c.drawImage(ImageReader(im),0,0,540,720)
    c.showPage()
c.drawImage(ImageReader(Image.new('RGB',(1600,1400),(15,45,180))),0,0,540,720)
c.showPage()
c.save()
