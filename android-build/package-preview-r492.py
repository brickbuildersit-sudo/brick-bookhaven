import hashlib,pathlib,zipfile,struct,re,sys,json,copy
base=pathlib.Path(sys.argv[1]); dex=pathlib.Path(sys.argv[2]); out=pathlib.Path(sys.argv[3])
assert hashlib.sha256(base.read_bytes()).hexdigest()=='68072b07a14b6cfed09f4d310dfbb4f2eee83d4c23eba9dd826e200943102b6a'
def manifest(raw):
 b=bytearray(raw);strings=[];i=8;changed=[]
 while i<len(b):
  typ,hs,size=struct.unpack_from('<HHI',b,i);assert size>=hs and i+size<=len(b)
  if typ==1:
   n,sty,flags,start,st=struct.unpack_from('<5I',b,i+8);assert not flags&0x100
   for j in range(n):
    off=struct.unpack_from('<I',b,i+hs+j*4)[0]+i+start
    ln=struct.unpack_from('<H',b,off)[0];s=b[off+2:off+2+2*ln].decode('utf-16le');strings.append(s)
    if s=='0.49.1-preview':
     v='0.49.2-preview'.encode('utf-16le');assert len(v)==ln*2;b[off+2:off+2+2*ln]=v;changed.append('versionName')
  if typ==0x102:
   ns,name,attrStart,attrSize,count,idx1,idx2,idx3=struct.unpack_from('<II6H',b,i+hs)
   if strings[name]=='manifest':
    for j in range(count):
     off=i+hs+attrStart+j*attrSize;ns,attr,rawval,sz,res,t,value=struct.unpack_from('<IIIHBBI',b,off)
     if strings[attr]=='versionCode':assert t==0x10 and value==4910;struct.pack_into('<I',b,off+16,4920);changed.append('versionCode')
     if strings[attr]=='package':assert strings[value]=='org.brick.bookhaven.preview.r34'
  i+=size
 assert sorted(changed)==['versionCode','versionName']
 assert "android.permission.ACCESS_NETWORK_STATE" in strings;return bytes(b)
sig=lambda n:bool(re.fullmatch(r'META-INF/(?:MANIFEST\.MF|[^/]+\.(?:SF|RSA|DSA|EC))',n,re.I))
patches={'classes.dex':dex.read_bytes()};assert patches['classes.dex'].startswith(b'dex\n')
drop_old='--remove-old-libarchive' in sys.argv[4:]
for arg in sys.argv[4:]:
 if arg=='--remove-old-libarchive':continue
 n,p=arg.split('=',1)
 assert n.startswith('assets/prototype/') and '..' not in n.split('/') and '\\' not in n and n not in patches
 assert not re.search(r'(?i)(secret|/\.env|pass\.txt|\.(?:p12|jks|keystore|pem|key|pdf|epub|cbr|cbz)$)',n)
 data=pathlib.Path(p).read_bytes();assert not re.search(rb'-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----',data)
 patches[n]=data
assert len(patches)>=1
assert not drop_old
with zipfile.ZipFile(base) as a,zipfile.ZipFile(out,'w') as b:
 patches['AndroidManifest.xml']=manifest(a.read('AndroidManifest.xml'))
 removed={n for n in a.namelist() if drop_old and n.startswith('assets/prototype/vendor/libarchive/')}
 assert not drop_old or removed
 assert not drop_old or any(n.startswith('assets/prototype/vendor/libarchive-r49/') for n in patches)
 for entry in a.infolist():
  if sig(entry.filename) or entry.filename in removed:continue
  b.writestr(entry,patches.get(entry.filename,a.read(entry.filename)))
 for n in set(patches)-set(a.namelist()):
  b.writestr(n,patches[n],compress_type=zipfile.ZIP_DEFLATED)
json.dump({n:hashlib.sha256(v).hexdigest() for n,v in patches.items()},open(out.parent/'patches.json','w'),indent=2)
json.dump(sorted(removed),open(out.parent/'removed.json','w'),indent=2)
