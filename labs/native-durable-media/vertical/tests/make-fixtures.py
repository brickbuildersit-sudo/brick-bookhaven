"""Only created synthetic files; no user books."""
import pathlib,sys
out=pathlib.Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
for mode in ('legacy','new'):
 (out/(mode+'.txt')).write_text(mode+' synthetic text. Reading proof for the native library.\nSecond paragraph.',encoding='utf-8')
 def pdf():
  streams=[]
  for n in (1,2):
   s=f'BT /F1 18 Tf 72 700 Td ({mode} synthetic page {n}) Tj ET'.encode()
   streams.append(b'<< /Length '+str(len(s)).encode()+b' >>\nstream\n'+s+b'\nendstream')
  objs=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 6 0 R >>',b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 5 0 R >> >> /Contents 7 0 R >>',b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',*streams]
  result=bytearray(b'%PDF-1.4\n');offsets=[0]
  for i,body in enumerate(objs,1):
   offsets.append(len(result));result+=f'{i} 0 obj\n'.encode()+body+b'\nendobj\n'
  x=len(result);result+=f'xref\n0 {len(offsets)}\n0000000000 65535 f \n'.encode()
  for offset in offsets[1:]:result+=f'{offset:010} 00000 n \n'.encode()
  result+=f'trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{x}\n%%EOF\n'.encode();return result
 (out/(mode+'.pdf')).write_bytes(pdf())
