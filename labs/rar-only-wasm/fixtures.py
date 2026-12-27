"""Original synthetic RAR4/CBR plus exact public libarchive RAR5 fixtures; no extraction paths or user files."""
import base64,binascii,bz2,gzip,hashlib,json,pathlib,struct,sys,tarfile,zlib,zipfile,io
archive=pathlib.Path(sys.argv[1]);output=pathlib.Path(sys.argv[2]);expected='6f7a14d9988277aa115ef9b6c83a4aaae8e0ff0aa5861ed1e743dbd81f4d7454'
assert hashlib.sha256(archive.read_bytes()).hexdigest()==expected
with tarfile.open(archive) as tar:
 def fixed(name):
  path='libarchive-3.8.12/libarchive/test/test_read_format_'+name+'.rar.uu'
  data=tar.extractfile(path).read()
  return b''.join(binascii.a2b_uu(line) for line in data.splitlines()[1:] if line not in (b'end',b'`',b' '))
 public={n:fixed(n) for n in ['rar','rar_compress_normal','rar5_stored','rar5_compressed','rar5_blake2','rar5_multiple_files','rar5_multiple_files_solid','rar5_symlink','rar5_encrypted_filenames']}
def rar_header(kind,flags,body):
 hdr=struct.pack('<BHH',kind,flags,7+len(body))+body;return struct.pack('<H',zlib.crc32(hdr)&0xffff)+hdr
def rar4(entries):
 raw=b'Rar!\x1a\x07\x00'+rar_header(0x73,0,b'\x00'*6)
 for name,data in entries:
  name=name.encode('utf-8');body=struct.pack('<IIBIIBBHI',len(data),len(data),3,zlib.crc32(data),0,20,0x30,len(name),0o100644)+name
  raw+=rar_header(0x74,0x8000,body)+data
 return raw+rar_header(0x7b,0,b'')
def png(color):
 def chunk(t,d):return struct.pack('>I',len(d))+t+d+struct.pack('>I',zlib.crc32(t+d)&0xffffffff)
 w,h=20,30;return b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',w,h,8,2,0,0,0))+chunk(b'IDAT',zlib.compress((b'\x00'+bytes(color)*w)*h))+chunk(b'IEND',b'')
def pattern(m,n):return b''.join(struct.pack('<I',max(0,k*k-3*k+1+m)) for k in range(1,n//4+1))
def record(name,raw,files=None,comic=False):
 return {'name':name,'bytes':base64.b64encode(raw).decode(),'files':None if files is None else {k:hashlib.sha256(v).hexdigest() for k,v in files.items()},'comic':comic}
pages=[('pages/1.png',png((37,104,93))),('pages/2.png',png((100,60,45)))]
rows=[record('synthetic-rar4',rar4([('original.txt',b'Original synthetic lab')]),{'original.txt':b'Original synthetic lab'}),record('synthetic-cbr',rar4(pages),dict(pages),True),record('rar5_stored',public['rar5_stored'],{'helloworld.txt':b'hello libarchive test suite!\n'}),record('rar5_compressed',public['rar5_compressed'],{'test.bin':pattern(0,1200)})]
# Source fixture integrity and expected payload verified against upstream test CRC32
# 0x7E5EC49E, 814 bytes, and independent native no-codec libarchive extraction.
blake=public['rar5_blake2']
assert hashlib.sha256(blake).hexdigest()=='e2889c7498cb8065b9fd2338b142a135b906576a30d24acaf44850cca6fb845a'
good=record('rar5_blake2',blake)
good['files']={'cebula.txt':'1e98540238b2b13d1a22f4f4fa8e2eb6c66e24d46115ffdfafd3f3f981b212e7'}
rows.append(good)
# Modify only stored BLAKE2sp hash; recompute the intact header CRC32.
assert blake[54:57]==bytes.fromhex('220200')
assert struct.unpack_from('<I',blake,24)[0]==zlib.crc32(blake[28:100])
bad=bytearray(blake);bad[57]^=1
struct.pack_into('<I',bad,24,zlib.crc32(bad[28:100]))
assert hashlib.sha256(bad).hexdigest()=='fc22478dd72ee32241570879211c7b70a2ca6541a8cbf4b50f3118324dc17122'
rows.append(record('rar5_blake2_bad_checksum',bad))
for n in ['rar5_multiple_files','rar5_multiple_files_solid']:rows.append(record(n,public[n],{f'test{k}.bin':pattern(k,4096) for k in range(1,5)}))
for n in ['rar','rar_compress_normal','rar5_symlink','rar5_encrypted_filenames']:rows.append(record(n,public[n]))
rows.extend([record('traversal',rar4([('../bad.txt',b'x')])),record('duplicate',rar4([('same.txt',b'x'),('same.txt',b'y')])),record('bad magic',b'Rar!badbytes'),record('gzip wrapper',gzip.compress(public['rar5_stored'])),record('bzip2 wrapper',bz2.compress(public['rar5_stored']))])
mem=io.BytesIO()
with zipfile.ZipFile(mem,'w') as z:z.writestr('x.txt','synthetic')
rows.append(record('zip wrapper',mem.getvalue()));output.write_text(json.dumps(rows,indent=2))
print('Synthetic/public fixtures:',len(rows),'positive',sum(r['files'] is not None for r in rows))
