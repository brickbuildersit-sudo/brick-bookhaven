#!/usr/bin/env python3
"""Native-only RAR4/5/filter-none API compatibility and rejection fixture.
Never extracts to disk; public libarchive source test archives only.
No malformed exploit corpus and no claim of WASM compatibility.
"""
import binascii,bz2,ctypes as c,gzip,hashlib,io,json,pathlib,struct,sys,zipfile
source=pathlib.Path(sys.argv[1]); library=pathlib.Path(sys.argv[2]).resolve()
a=c.CDLL(str(library))
def bind(name,ret,args):
 f=getattr(a,name);f.restype=ret;f.argtypes=args;return f
P=c.c_void_p
new=bind('archive_read_new',P,[]);version=bind('archive_version_string',c.c_char_p,[])
none=bind('archive_read_support_filter_none',c.c_int,[P]);rar=bind('archive_read_support_format_rar',c.c_int,[P]);rar5=bind('archive_read_support_format_rar5',c.c_int,[P])
open_mem=bind('archive_read_open_memory',c.c_int,[P,P,c.c_size_t]);header=bind('archive_read_next_header',c.c_int,[P,c.POINTER(P)])
name=bind('archive_entry_pathname',c.c_char_p,[P]);size=bind('archive_entry_size',c.c_int64,[P]);ftype=bind('archive_entry_filetype',c.c_uint,[P])
is_encrypted=bind('archive_entry_is_encrypted',c.c_int,[P]);symlink=bind('archive_entry_symlink',c.c_char_p,[P]);hardlink=bind('archive_entry_hardlink',c.c_char_p,[P])
read=bind('archive_read_data',c.c_ssize_t,[P,P,c.c_size_t]);free=bind('archive_read_free',c.c_int,[P]);filter_code=bind('archive_filter_code',c.c_int,[P,c.c_int]);err=bind('archive_error_string',c.c_char_p,[P]);fmt=bind('archive_format_name',c.c_char_p,[P])
RAR4=bytes.fromhex('526172211a0700');RAR5=bytes.fromhex('526172211a070100')
def require(v,msg):
 if not v:raise ValueError(msg)
def fixture(n):
 f=source/'libarchive/test'/('test_read_format_'+n+'.rar.uu')
 return b''.join(binascii.a2b_uu(l) for l in f.read_bytes().splitlines()[1:] if l not in (b'end',b'`',b' '))
def valid_path(n):
 n=n.rstrip('/')
 return n and not n.startswith('/') and '\\' not in n and ':' not in n and all(p not in ('','.','..') for p in n.split('/')) and all(ord(ch)>=32 for ch in n)
def unpack(raw,strict=True,max_entry=22*1024*1024,max_total=400*1024*1024,max_count=1600):
 require(raw.startswith((RAR4,RAR5)) and len(raw)>8,'not complete RAR archive')
 require(len(raw)<=120*1024*1024,'input bound')
 ar=new();require(ar,'archive allocation')
 buf=c.create_string_buffer(raw);out={};count=total=0;seen=set();form=None
 try:
  require(none(ar)==0 and rar(ar)==0 and rar5(ar)==0,'RAR API setup')
  require(open_mem(ar,c.cast(buf,P),len(raw))==0,'open reject')
  require(filter_code(ar,0)==0,'external filter accepted')
  while True:
   e=P();code=header(ar,c.byref(e))
   if code==1:break
   require(code==0,'header reject: '+str(err(ar)))
   form=fmt(ar).decode();s=size(e);n=name(e).decode('utf-8');ft=ftype(e)
   count+=1;total+=max(s,0)
   require(count<=max_count and total<=max_total and 0<=s<=max_entry,'expansion or entry bound')
   normalized=n.rstrip('/')
   require(valid_path(n) and normalized not in seen,'unsafe/duplicate path');seen.add(normalized)
   require(is_encrypted(e)==0,'encrypted entry')
   if symlink(e) or hardlink(e) or ft not in (0o100000,0o040000):
    if strict:raise ValueError('non-file/link')
    continue # only for upstream mixed-link format compatibility check
   if ft==0o040000:
    require(s==0,'directory data');continue
   data=bytearray();chunk=c.create_string_buffer(8192)
   while True:
    got=read(ar,c.cast(chunk,P),8192)
    require(got>=0,'read reject: '+str(err(ar)))
    if not got:break
    data.extend(chunk.raw[:got]);require(len(data)<=s,'actual bytes exceed header')
   require(len(data)==s,'short data')
   out[n]=bytes(data)
  require(form is not None,'empty')
  return form,out
 finally:free(ar)
def pattern(m,n):
 return b''.join(struct.pack('<I',max(0,k*k-3*k+1+m)) for k in range(1,n//4+1))
def assert_reject(raw,**kwargs):
 try:unpack(raw,**kwargs)
 except ValueError:return
 raise AssertionError('accepted invalid/bounded fixture')
assert b'3.8.12' in version()
out=[]
for n in ['rar','rar_compress_normal','rar5_stored','rar5_compressed','rar5_multiple_files','rar5_multiple_files_solid']:
 raw=fixture(n);form,files=unpack(raw,strict=not n.startswith('rar_') and n!='rar')
 if n=='rar':assert files['test.txt']==b'test text document\r\n' and files['testdir/test.txt']==b'test text document\r\n'
 elif n=='rar_compress_normal':
  assert files['testdir/test.txt']==b'test text document\r\n'
  assert len(files['LibarchiveAddingTest.html'])==20111
  assert files['LibarchiveAddingTest.html']==files['testdir/LibarchiveAddingTest.html']
  assert files['LibarchiveAddingTest.html'].endswith(b'<P STYLE="margin-bottom: 0in"><BR>\n</P>\n</BODY>\n</HTML>')
 elif n=='rar5_stored':assert files=={'helloworld.txt':b'hello libarchive test suite!\n'}
 elif n=='rar5_compressed':assert files=={'test.bin':pattern(0,1200)}
 else:assert files=={f'test{k}.bin':pattern(k,4096) for k in range(1,5)}
 out.append({'fixture':n,'archiveSha256':hashlib.sha256(raw).hexdigest(),'format':form,'files':{k:{'bytes':len(v),'sha256':hashlib.sha256(v).hexdigest()} for k,v in files.items()}})
# strict application-oriented checks are separate from mixed-link decoder compatibility
assert_reject(fixture('rar'));assert_reject(fixture('rar_compress_normal'))
assert_reject(fixture('rar5_symlink'));assert_reject(fixture('rar5_encrypted_filenames'))
assert_reject(fixture('rar5_compressed'),max_entry=10)
assert_reject(fixture('rar5_multiple_files_solid'),max_total=4096)
assert_reject(fixture('rar5_multiple_files_solid'),max_count=2)
assert_reject(b'Rar!'+b'badbytes')
assert_reject(gzip.compress(fixture('rar5_stored')))
assert_reject(bz2.compress(fixture('rar5_stored')))
mem=io.BytesIO()
with zipfile.ZipFile(mem,'w') as z:z.writestr('x.txt','fixture')
assert_reject(mem.getvalue())
print(json.dumps({'status':'PASS','scope':'native libarchive with explicit RAR4/RAR5 + filter-none; no WASM/app/Android claim','version':version().decode(),'librarySha256':hashlib.sha256(library.read_bytes()).hexdigest(),'positive':out,'negativeCount':11},indent=2))
