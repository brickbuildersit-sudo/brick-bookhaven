#!/usr/bin/env python3
"""Deterministic original synthetic 2-page comic (no depicted real people, no art assets)."""
import pathlib,sys,struct,zlib,zipfile,random
out=pathlib.Path(sys.argv[1]);out.parent.mkdir(parents=True,exist_ok=True)
def chunk(tag,body):return struct.pack('>I',len(body))+tag+body+struct.pack('>I',zlib.crc32(tag+body)&0xffffffff)
def png(page):
 w,h=220,320;r=random.Random(20261227+page);raw=bytearray()
 for y in range(h):
  raw.append(0)
  for x in range(w):
   # Abstract colored geometric panels, deterministic gentle texture.
   shade=r.randrange(20);r0,g,b=(40,120,165) if page==1 else (130,75,130)
   if 18<x<w-18 and 18<y<h-18 and ((x//80+y//100)%2==0):r0,g,b=(200,165,90)
   raw.extend((min(255,r0+shade),min(255,g+shade),min(255,b+shade)))
 return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+chunk(b'IDAT',zlib.compress(bytes(raw),9))+chunk(b'IEND',b'')
with zipfile.ZipFile(out,'w') as z:
 for n in (1,2):
  f=zipfile.ZipInfo(f'{n:03d}.png',(2020,1,1,0,0,0));f.create_system=0;f.compress_type=zipfile.ZIP_STORED;z.writestr(f,png(n))
