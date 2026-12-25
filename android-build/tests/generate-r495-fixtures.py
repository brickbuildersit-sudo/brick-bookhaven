"""Generate only synthetic QA books; no user material or network required."""
from pathlib import Path
from PIL import Image, ImageDraw
from reportlab.pdfgen import canvas
import io, zipfile
d=Path(__file__).parent/'fixtures'
d.mkdir(exist_ok=True)
for i in range(3):
    with zipfile.ZipFile(d/f'comic{i+1}.cbz','w',zipfile.ZIP_DEFLATED) as z:
        for j in range(1,4):
            image=Image.new('RGB',(420,630),((40+i*62)%255,45+j*45,90))
            draw=ImageDraw.Draw(image)
            draw.rectangle((20,20,400,610),outline='gold',width=10)
            draw.text((35,55),f'QA COMIC {i+1} PAGE {j}',fill='white')
            b=io.BytesIO()
            image.save(b,'PNG')
            z.writestr(f'{j:03d}.png',b.getvalue())
c=canvas.Canvas(str(d/'manual.pdf'))
c.drawString(60,750,'QA Manual de ejemplo')
c.showPage()
c.drawString(60,750,'Segunda pagina')
c.save()
