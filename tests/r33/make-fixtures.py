from PIL import Image, ImageDraw
import io, zipfile, struct, zlib, pathlib, sys
d=pathlib.Path(sys.argv[1] if len(sys.argv)>1 else 'tests/fixtures/r33');d.mkdir(parents=True,exist_ok=True)
pages=[]
for i in [1,2,10]:
 im=Image.new('RGB',(500,700),'#f8f0df');draw=ImageDraw.Draw(im)
 for k in range(3):
  draw.rectangle((25,25+k*225,475,220+k*225),outline='#242424',width=4)
  draw.text((70,80+k*225),f'PAGINA {i} - VINETA {k+1}',fill='#242424')
 b=io.BytesIO();im.save(b,format='PNG');pages.append((f'{i}.png',b.getvalue()))
with zipfile.ZipFile(d/'prueba.cbz','w') as z:
 for name,data in pages:z.writestr(name,data)
def head(type,flags,body):
 h=struct.pack('<BHH',type,flags,7+len(body))+body
 return struct.pack('<H',zlib.crc32(h)&0xffff)+h
rar=b'Rar!\x1a\x07\x00'+head(0x73,0,b'\x00'*6)
for name,data in pages:
 n=name.encode();body=struct.pack('<IIBIIBBHI',len(data),len(data),3,zlib.crc32(data),0,20,0x30,len(n),0o100644)+n
 rar+=head(0x74,0x8000,body)+data
rar+=head(0x7b,0,b'')
(d/'prueba.cbr').write_bytes(rar)
with zipfile.ZipFile(d/'prueba-fijo.epub','w') as z:
 z.writestr('mimetype','application/epub+zip')
 z.writestr('META-INF/container.xml','<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="book.opf"/></rootfiles></container>')
 z.writestr('book.opf','<package xmlns="http://www.idpf.org/2007/opf"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>Prueba fija</dc:title><meta property="rendition:layout">pre-paginated</meta></metadata><manifest><item id="p" href="1.png" media-type="image/png"/></manifest><spine page-progression-direction="rtl"><itemref idref="p"/></spine></package>')
 z.writestr('1.png',pages[0][1])
