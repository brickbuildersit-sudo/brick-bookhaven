import hashlib,pathlib,zipfile,struct,re,sys,json,copy
base=pathlib.Path(sys.argv[1]); dex=pathlib.Path(sys.argv[2]); out=pathlib.Path(sys.argv[3])
assert hashlib.sha256(base.read_bytes()).hexdigest()=='74ec41d5beb2ba96569b183d32c7282aa7f49d13b7a72e03f8edb8bc35039687'
def manifest(raw):
 b=bytearray(raw);strings=[];i=8;changed=[]
 while i<len(b):
  typ,hs,size=struct.unpack_from('<HHI',b,i);assert size>=hs and i+size<=len(b)
  if typ==1:
   n,sty,flags,start,st=struct.unpack_from('<5I',b,i+8);assert not flags&0x100
   for j in range(n):
    off=struct.unpack_from('<I',b,i+hs+j*4)[0]+i+start
    ln=struct.unpack_from('<H',b,off)[0];s=b[off+2:off+2+2*ln].decode('utf-16le');strings.append(s)
    if s=='0.48.0-preview':
     v='0.49.0-preview'.encode('utf-16le');assert len(v)==ln*2;b[off+2:off+2+2*ln]=v;changed.append('versionName')
  if typ==0x102:
   ns,name,attrStart,attrSize,count,idx1,idx2,idx3=struct.unpack_from('<II6H',b,i+hs)
   if strings[name]=='manifest':
    for j in range(count):
     off=i+hs+attrStart+j*attrSize;ns,attr,rawval,sz,res,t,value=struct.unpack_from('<IIIHBBI',b,off)
     if strings[attr]=='versionCode':assert t==0x10 and value==4800;struct.pack_into('<I',b,off+16,4900);changed.append('versionCode')
     if strings[attr]=='package':assert strings[value]=='org.brick.bookhaven.preview.r34'
  i+=size
 assert sorted(changed)==['versionCode','versionName']
 # New normal network-state permission for real Wi-Fi only control; reuse the
 # existing android:name attribute/resource map and unchanged compiled resources.
 pool=8;typ,hs,size=struct.unpack_from('<HHI',b,pool);assert typ==1
 n,sty,flags,start,st=struct.unpack_from('<5I',b,pool+8);assert sty==0 and st==0 and flags==0 and start==hs+n*4
 permission='android.permission.ACCESS_NETWORK_STATE';assert permission not in strings
 encoded=struct.pack('<H',len(permission))+permission.encode('utf-16le')+b'\0\0'
 old_data=b[pool+start:pool+size];offset=len(old_data)
 tail=encoded+b'\0'*((-len(encoded))%4)
 new_pool=bytearray(b[pool:pool+hs]);struct.pack_into('<I',new_pool,4,size+4+len(tail));struct.pack_into('<I',new_pool,8,n+1);struct.pack_into('<I',new_pool,20,start+4)
 new_pool+=b[pool+hs:pool+start]+struct.pack('<I',offset)+old_data+tail
 pos=pool+size;new_nodes=bytearray();inserted=False
 while pos<len(b):
  typ,hs,size=struct.unpack_from('<HHI',b,pos);node=bytearray(b[pos:pos+size]);new_nodes+=node
  if typ==0x102:
   ns,name,ast,asz,c,*_=struct.unpack_from('<II6H',b,pos+hs)
   if strings[name]=='uses-permission':
    attr=hs+ast;rawval=struct.unpack_from('<I',node,attr+8)[0];value=struct.unpack_from('<I',node,attr+16)[0]
    if strings[value]=='android.permission.INTERNET':
     assert not inserted and c==1 and rawval==value
     e_typ,e_hs,e_size=struct.unpack_from('<HHI',b,pos+size);assert e_typ==0x103
     end=b[pos+size:pos+size+e_size];new_nodes+=end
     struct.pack_into('<I',node,attr+8,n);struct.pack_into('<I',node,attr+16,n)
     new_nodes+=node+end;inserted=True;pos+=e_size
  pos+=size
 assert inserted
 out=bytearray(b[:8])+new_pool+new_nodes;struct.pack_into('<I',out,4,len(out));return bytes(out)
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
assert len(patches)>1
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
