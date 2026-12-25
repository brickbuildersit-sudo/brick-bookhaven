from zipfile import ZipFile,ZIP_STORED
from pathlib import Path
from hashlib import sha256
import struct,sys,re,json
base,preview,out=map(Path,sys.argv[1:4])
assert sha256(base.read_bytes()).hexdigest()=="12d5334b01a5bb469ad54d5a24ab310d182b60ad5a175b4f78f921a15e5e07a0"
assert sha256(preview.read_bytes()).hexdigest()=="ee8e53bd9d57f983081cbb8007a3865d9107da3368143be2cec39eac8d9faa20"
def manifest(raw):
 b=bytearray(raw);strings=[];i=8;changed=[]
 while i<len(b):
  typ,hs,size=struct.unpack_from('<HHI',b,i);assert size>=hs and i+size<=len(b)
  if typ==1:
   n,sty,flags,start,st=struct.unpack_from('<5I',b,i+8);assert not flags&0x100 and not flags&1
   for j in range(n):
    off=struct.unpack_from('<I',b,i+hs+j*4)[0]+i+start
    ln=struct.unpack_from('<H',b,off)[0];s=b[off+2:off+2+2*ln].decode('utf-16le');strings.append(s)
    replace={'org.brick.bookhaven.preview.r34':'org.brick.bookhaven','0.49.6-preview':'0.49.6','BookHaven Preview':'BookHaven'}
    if s in replace:
     new=replace[s];assert len(new)<=ln
     struct.pack_into('<H',b,off,len(new))
     b[off+2:off+2+2*ln]=new.encode('utf-16le')+bytes(2*(ln-len(new)))
     changed.append(s)
  if typ==0x102:
   ns,name,ast,asz,c,_,_,_=struct.unpack_from('<II6H',b,i+hs)
   if strings[name]=='manifest':
    for j in range(c):
     off=i+hs+ast+j*asz;ns,attr,rawval,sz,res,t,v=struct.unpack_from('<IIIHBBI',b,off)
     if strings[attr]=='versionCode':assert t==0x10 and v==4960
  i+=size
 assert sorted(changed)==['0.49.6-preview','BookHaven Preview','org.brick.bookhaven.preview.r34']
 return bytes(b)
sig=lambda n:bool(re.fullmatch(r'META-INF/(?:MANIFEST\.MF|[^/]+\.(?:SF|RSA|DSA|EC))',n,re.I))
with ZipFile(base) as a,ZipFile(preview) as p,ZipFile(out,'w') as b:
 for e in a.infolist():
  n=e.filename
  if sig(n) or n.startswith('assets/') or n in ('classes.dex','AndroidManifest.xml'):continue
  b.writestr(e,a.read(n))
 for e in p.infolist():
  n=e.filename
  if n=='assets/prototype/app-about.mjs':
   original=p.read(n);assert original.count(b"APP_VERSION='0.49.6-preview'")==1
   b.writestr(e,original.replace(b"APP_VERSION='0.49.6-preview'",b"APP_VERSION='0.49.6'"))
  elif n.startswith('assets/') or n=='classes.dex':b.writestr(e,p.read(n))
  elif n=='AndroidManifest.xml':b.writestr(e,manifest(p.read(n)))
with ZipFile(base) as a,ZipFile(preview) as p,ZipFile(out) as b:
 assert b.testzip() is None
 runtime={n for n in p.namelist() if n.startswith('assets/')}
 assert runtime=={n for n in b.namelist() if n.startswith('assets/')}
 assert all(p.read(n)==b.read(n) for n in (runtime|{'classes.dex'})-{'assets/prototype/app-about.mjs'})
 assert b.read('assets/prototype/app-about.mjs')==p.read('assets/prototype/app-about.mjs').replace(b"APP_VERSION='0.49.6-preview'",b"APP_VERSION='0.49.6'")
 assert a.read('resources.arsc')==b.read('resources.arsc')
 assert all(b.getinfo(n).compress_type==ZIP_STORED for n in runtime if n.startswith('assets/assets/music/') and n.endswith('.ogg'))
 print(json.dumps({'runtime_entries':len(runtime),'identical_dex':True,'stable_resources':True,'version':'0.49.6','code':4960}))
