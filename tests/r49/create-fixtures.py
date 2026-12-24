"""Synthetic QA only, no user books, no production asset packaging."""
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED,ZIP_STORED
from io import BytesIO
from PIL import Image,ImageDraw
import sys
out=Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
def png(n):
 im=Image.new("RGB",(300,450),[(150,65,50),(50,110,130),(65,125,75)][n%3])
 d=ImageDraw.Draw(im); d.rectangle((22,22,278,428),outline=(230,215,185),width=3);d.text((45,60),f"SYNTHETIC QA  PAGE {n}",fill="white")
 b=BytesIO();im.save(b,format="PNG");return b.getvalue()
with ZipFile(out/"synthetic-issue-001.cbz","w",ZIP_DEFLATED) as z:
 for number in (10,1,2):z.writestr(f"pages/{number}.png",png(number))
 z.writestr("ComicInfo.xml","<ComicInfo><Title>QA issue 1</Title><Series>QA Universe</Series><Number>1</Number><Writer>QA</Writer></ComicInfo>")
with ZipFile(out/"unsafe-path.cbz","w",ZIP_DEFLATED) as z:z.writestr("../bad.png",png(1))
with ZipFile(out/"synthetic.epub","w") as z:
 z.writestr("mimetype","application/epub+zip",ZIP_STORED)
 z.writestr("META-INF/container.xml",'<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
 z.writestr("OPS/book.opf",'<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:uuid:synthetic</dc:identifier><dc:title>QA epub</dc:title><dc:language>es</dc:language></metadata><manifest><item id="chapter" href="chapter.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="chapter"/></spine></package>')
 z.writestr("OPS/chapter.xhtml",'<html xmlns="http://www.w3.org/1999/xhtml"><head><title>QA chapter</title></head><body><h1>Prueba</h1><p>Texto sintético de prueba.</p></body></html>')
(out/"synthetic.txt").write_text("Prueba\n\nSolo texto sintético para validar descargas.\n",encoding="utf-8")
# Minimal stored RAR4, original synthetic images only.
import struct,zlib
def rar_header(type_,flags,body):
 h=struct.pack('<BHH',type_,flags,7+len(body))+body
 return struct.pack('<H',zlib.crc32(h)&0xffff)+h
rar=b'Rar!\x1a\x07\x00'+rar_header(0x73,0,b'\x00'*6)
for n,num in [('pages/page 10.png',10),('pages/page 2.png',2),('pages/page 1.png',1)]:
 name=n.encode();data=png(num)
 body=struct.pack('<IIBIIBBHI',len(data),len(data),3,zlib.crc32(data),0,20,0x30,len(name),0o100644)+name
 rar+=rar_header(0x74,0x8000,body)+data
rar+=rar_header(0x7b,0,b'')
(out/'synthetic-nested.cbr').write_bytes(rar)
