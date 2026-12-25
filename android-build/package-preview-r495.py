import hashlib,pathlib,zipfile,struct,re,sys,json
base=pathlib.Path(sys.argv[1]); assets=pathlib.Path(sys.argv[2]); out=pathlib.Path(sys.argv[3])
assert hashlib.sha256(base.read_bytes()).hexdigest()=='5c9e69ad9343c22c727f9483c57ae45986fb7e2009df732c5cb025d6d107f9a0'
def manifest(raw):
 b=bytearray(raw);strings=[];i=8;changed=[]
 while i<len(b):
  typ,hs,size=struct.unpack_from('<HHI',b,i);assert size>=hs and i+size<=len(b)
  if typ==1:
   n,sty,flags,start,st=struct.unpack_from('<5I',b,i+8);assert not flags&0x100
   for j in range(n):
    off=struct.unpack_from('<I',b,i+hs+j*4)[0]+i+start
    ln=struct.unpack_from('<H',b,off)[0];s=b[off+2:off+2+2*ln].decode('utf-16le');strings.append(s)
    if s=='0.49.4-preview':
     v='0.49.5-preview'.encode('utf-16le');assert len(v)==ln*2;b[off+2:off+2+2*ln]=v;changed.append('versionName')
  if typ==0x102:
   ns,name,attrStart,attrSize,count,idx1,idx2,idx3=struct.unpack_from('<II6H',b,i+hs)
   if strings[name]=='manifest':
    for j in range(count):
     off=i+hs+attrStart+j*attrSize;ns,attr,rawval,sz,res,t,value=struct.unpack_from('<IIIHBBI',b,off)
     if strings[attr]=='versionCode':assert t==0x10 and value==4940;struct.pack_into('<I',b,off+16,4950);changed.append('versionCode')
     if strings[attr]=='package':assert strings[value]=='org.brick.bookhaven.preview.r34'
  i+=size
 assert sorted(changed)==['versionCode','versionName'];return bytes(b)
files=['game.mjs','library-catalog-r49.mjs','library-drive-dialog-r49.mjs','original-catalog-r49.mjs','physical-shelf.mjs','radial-icons.mjs','reader-v2.mjs','pdf-audio.mjs','library-screen.css','library-organize-r495.mjs']
patches={'assets/prototype/'+n:(assets/n).read_bytes() for n in files}
sig=lambda n:bool(re.fullmatch(r'META-INF/(?:MANIFEST\.MF|[^/]+\.(?:SF|RSA|DSA|EC))',n,re.I))
with zipfile.ZipFile(base) as a,zipfile.ZipFile(out,'w') as b:
 patches['AndroidManifest.xml']=manifest(a.read('AndroidManifest.xml'))
 assert set(patches)-set(a.namelist())=={'assets/prototype/library-organize-r495.mjs'}
 for entry in a.infolist():
  if sig(entry.filename):continue
  b.writestr(entry,patches.get(entry.filename,a.read(entry.filename)))
 for n in set(patches)-set(a.namelist()):b.writestr(n,patches[n],compress_type=zipfile.ZIP_DEFLATED)
json.dump({n:hashlib.sha256(v).hexdigest() for n,v in patches.items()},open('patches.json','w'),indent=2)

