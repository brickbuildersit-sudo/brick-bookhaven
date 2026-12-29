#!/usr/bin/env python3
"""Verify normalized selected APK against each signed package, not install them."""
import pathlib,sys,zipfile,hashlib,struct,json
EXPECTED={'META-INF/SYNTHETI.SF','META-INF/SYNTHETI.RSA','META-INF/MANIFEST.MF'}
def read(p):
 with zipfile.ZipFile(p) as z,p.open('rb') as f:
  n=z.namelist();assert len(n)==len(set(n)) and z.testzip() is None
  out={k:z.read(k) for k in n}
  for i in z.infolist():
   f.seek(i.header_offset);h=f.read(30);assert h[:4]==b'PK\x03\x04'
   nl,el=struct.unpack_from('<HH',h,26);assert f.read(nl).decode('utf8' if i.flag_bits&0x800 else 'cp437')==i.orig_filename
  return out
unsigned,a,b=map(pathlib.Path,sys.argv[1:]);expected=read(unsigned);assert len(expected)==(508 if 'assets/prototype/vendor/pdfjs/standard_fonts/SOURCES/fonts-liberation_1.07.4.orig.tar.gz' in expected else 503) and not EXPECTED&set(expected)
for p in (a,b):
 x=read(p);assert set(x)-set(expected)==EXPECTED and {k:v for k,v in x.items() if k not in EXPECTED}==expected
 manifest=json.loads(x['assets/prototype/PACKAGE-BUILD-MANIFEST.json'])
 record=lambda v:{'size':len(v),'sha256':hashlib.sha256(v).hexdigest()}
 covered={**manifest['preMetadataEntries'],**manifest['packageMetadataEntries']}
 assert set(covered)==set(expected)-{'assets/prototype/PACKAGE-BUILD-MANIFEST.json'}
 assert all(record(x[k])==v for k,v in covered.items())
 print('PASS signed exact entry inventory',len(x),p.stat().st_size,hashlib.sha256(p.read_bytes()).hexdigest())

