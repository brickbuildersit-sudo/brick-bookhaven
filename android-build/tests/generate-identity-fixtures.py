"""Two original, same-title RAR4 comics >64 MiB; no user media."""
from pathlib import Path
from io import BytesIO
from PIL import Image, ImageDraw
import struct, sys, zlib
out=Path(sys.argv[1])
def header(kind, flags, body):
    payload=struct.pack('<BHH',kind,flags,7+len(body))+body
    return struct.pack('<H',zlib.crc32(payload)&0xffff)+payload
def entry(name, data):
    key=name.encode()
    body=struct.pack('<IIBIIBBHI',len(data),len(data),3,zlib.crc32(data),0,20,0x30,len(key),0o100644)+key
    return header(0x74,0x8000,body)+data
for i in (1,2):
    path=out/str(i)/'Same title.cbr'
    path.parent.mkdir(parents=True,exist_ok=True)
    with path.open('wb') as stream:
        stream.write(b'Rar!\x1a\x07\x00'+header(0x73,0,b'\x00'*6))
        for page in (1,2,3):
            im=Image.new('RGB',(220,320),(70*i,40*page,120))
            ImageDraw.Draw(im).text((15,20),f'Synthetic {i} page {page}',fill='white')
            buffer=BytesIO();im.save(buffer,format='PNG')
            stream.write(entry(f'pages/{page}.png',buffer.getvalue()))
        # Stored non-image entries are deliberately ignored by comic extractor.
        # Each is below the existing 22 MiB safety cap.
        for padding in range(4):
            stream.write(entry(f'padding/{padding}.bin',bytes([i+padding])*17*1024*1024))
        stream.write(header(0x7b,0,b''))
    assert 64*1024*1024 < path.stat().st_size < 120*1024*1024
    print(path.name,i,path.stat().st_size)
