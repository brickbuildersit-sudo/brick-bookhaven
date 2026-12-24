from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED,ZIP_STORED
from hashlib import sha256
import struct,json,sys
root=Path(__file__).resolve().parent
base=Path(sys.argv[1]).resolve()
preview=Path(sys.argv[2]).resolve()
assert sha256(base.read_bytes()).hexdigest()=='ddc171b2fc97938af38a7e86e94762f23a1536ef34fe673c281ec0cc7c099898'
assert sha256(preview.read_bytes()).hexdigest()=='02a28922189a611184cc78ec137bb063e93e4c1473ce2153ae4f22f5b662089e'
u16=lambda b,p:struct.unpack_from('<H',b,p)[0]
u32=lambda b,p:struct.unpack_from('<I',b,p)[0]
def bump(data):
 b=bytearray(data); assert u16(b,0)==3 and u32(b,4)==len(b)
 pos=u16(b,2); pool=None; changed=0
 def length8(p):
  x=b[p];return (((x&127)<<8)|b[p+1],p+2) if x&128 else (x,p+1)
 def length16(p):
  x=u16(b,p);return (((x&32767)<<16)|u16(b,p+2),p+4) if x&32768 else (x,p+2)
 def string(i):
  if i==0xffffffff:return ('',None,None)
  pp,header,flags,starts,count=pool;assert i<count
  at=pp+starts+u32(b,pp+header+4*i)
  if flags&256:
   _,at=length8(at);n,at=length8(at);return (bytes(b[at:at+n]).decode(),at,n)
  n,at=length16(at);return (bytes(b[at:at+n*2]).decode('utf-16le'),at,n*2)
 while pos<len(b):
  t,head,size=struct.unpack_from('<HHI',b,pos);assert size>=head>=8 and pos+size<=len(b)
  if t==1:pool=(pos,head,u32(b,pos+16),u32(b,pos+20),u32(b,pos+8))
  if t==0x102 and string(u32(b,pos+20))[0]=='manifest':
   ext=pos+16;at=ext+u16(b,ext+8);st=u16(b,ext+10);n=u16(b,ext+12)
   for k in range(n):
    p=at+k*st;name=string(u32(b,p+4))[0];typ=b[p+15];value=u32(b,p+16)
    if name=='versionCode':
     assert typ in (0x10,0x11) and value==4600
     struct.pack_into('<I',b,p+16,4700);changed+=1
    if name=='versionName':
     assert typ==3
     v,a,l=string(value);assert v=='0.46.0'
     new='0.47.0'.encode('utf-8' if pool[2]&256 else 'utf-16le')
     assert len(new)==l;b[a:a+l]=new;changed+=1
   break
  pos+=size
 assert changed==2
 return bytes(b)

out=Path(sys.argv[3]).resolve()
with ZipFile(base) as z,ZipFile(preview) as p,ZipFile(out,'w',compression=ZIP_DEFLATED,compresslevel=6) as dest:
 for info in z.infolist():
  n=info.filename
  if n.startswith('META-INF/') and n.upper().endswith(('.SF','.RSA','.DSA','.EC','MANIFEST.MF')):continue
  if n.startswith('assets/') or n=='classes.dex':continue
  data=z.read(n)
  if n=='AndroidManifest.xml':data=bump(data)
  dest.writestr(info,data)
 for info in p.infolist():
  n=info.filename
  if n.startswith('assets/') or n=='classes.dex':dest.writestr(info,p.read(n))
with ZipFile(base) as z,ZipFile(preview) as p,ZipFile(out) as b:
 assert b.testzip() is None
 assets=[n for n in p.namelist() if n.startswith('assets/')]
 assert set(n for n in b.namelist() if n.startswith('assets/'))==set(assets)
 assert all(sha256(p.read(n)).digest()==sha256(b.read(n)).digest() for n in assets)
 assert p.read('classes.dex')==b.read('classes.dex')
 assert all(z.read(n)==b.read(n) for n in z.namelist() if n not in ['AndroidManifest.xml','classes.dex'] and not n.startswith(('assets/','META-INF/')))
 assert all(b.getinfo(n).compress_type==ZIP_STORED for n in b.namelist() if n.startswith('assets/assets/music/') and n.endswith('.ogg'))
 print(json.dumps({'stable_base':sha256(base.read_bytes()).hexdigest(),'approved_preview':sha256(preview.read_bytes()).hexdigest(),'identical_runtime_assets':len(assets),'identical_native_dex':True,'stable_resources_unchanged':True,'manifest_version':'0.47.0','code':4700},indent=2))
