from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
from hashlib import sha256
import struct,re,sys
base,src,out=map(Path,sys.argv[1:4])
assert sha256(base.read_bytes()).hexdigest()=="0d09e30c8edd946161c1a7b7ae39f313786f969c6a1ff0a8429d608a77d2a67e"
def manifest(raw):
 b=bytearray(raw);strings=[];i=8;changed=[]
 while i<len(b):
  typ,hs,size=struct.unpack_from('<HHI',b,i);assert size>=hs and i+size<=len(b)
  if typ==1:
   n,sty,flags,start,st=struct.unpack_from('<5I',b,i+8);assert not flags&0x100
   for j in range(n):
    off=struct.unpack_from('<I',b,i+hs+j*4)[0]+i+start
    ln=struct.unpack_from('<H',b,off)[0];s=b[off+2:off+2+ln*2].decode('utf-16le');strings.append(s)
    if s=='0.49.5-preview':
     v='0.49.6-preview'.encode('utf-16le');assert len(v)==ln*2;b[off+2:off+2+ln*2]=v;changed.append('versionName')
  if typ==0x102:
   ns,name,ast,asz,c,_,_,_=struct.unpack_from('<II6H',b,i+hs)
   if strings[name]=='manifest':
    for j in range(c):
     off=i+hs+ast+j*asz;ns,attr,rawval,sz,res,t,v=struct.unpack_from('<IIIHBBI',b,off)
     if strings[attr]=='versionCode':assert t==0x10 and v==4950;struct.pack_into('<I',b,off+16,4960);changed.append('versionCode')
     if strings[attr]=='package':assert strings[v]=='org.brick.bookhaven.preview.r34'
  i+=size
 assert sorted(changed)==['versionCode','versionName'];return bytes(b)
files=['reader-v2.mjs','reader-v2.css','reader-ink.mjs','game.mjs','style.css','app-about.mjs']
patches={'assets/prototype/'+n:(src/n).read_bytes() for n in files}
assert b"APP_VERSION='0.49.6-preview'" in patches['assets/prototype/app-about.mjs'] and b'APP_BUILD=4960' in patches['assets/prototype/app-about.mjs']
sig=lambda n:bool(re.fullmatch(r'META-INF/(?:MANIFEST\.MF|[^/]+\.(?:SF|RSA|DSA|EC))',n,re.I))
with ZipFile(base) as a,ZipFile(out,'w') as b:
 patches['AndroidManifest.xml']=manifest(a.read('AndroidManifest.xml'))
 assert set(patches)-set(a.namelist())=={'assets/prototype/reader-ink.mjs','assets/prototype/app-about.mjs'}
 for e in a.infolist():
  if not sig(e.filename):b.writestr(e,patches.get(e.filename,a.read(e.filename)))
 for n in set(patches)-set(a.namelist()):b.writestr(n,patches[n],compress_type=ZIP_DEFLATED)
with ZipFile(base) as a,ZipFile(out) as b:
 assert b.testzip() is None
 assert all(a.read(n)==b.read(n) for n in a.namelist() if n not in patches and not sig(n))
 assert all(b.read(n)==data for n,data in patches.items())
 print('PASS: exact approved base, new version metadata, unchanged native DEX/resources/media, only',len(patches),'patches')
