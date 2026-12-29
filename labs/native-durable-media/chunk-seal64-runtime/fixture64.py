"""Generate exact 64MiB valid synthetic PDF identity without materializing its filler."""
import base64,hashlib,pathlib,sys
TOTAL=64*1024*1024
def make(filler):
    prefix=bytearray(b'%PDF-1.4\n')
    offsets=[0]
    objects=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Count 4 /Kids [3 0 R 5 0 R 7 0 R 9 0 R] >>']
    for p in range(1,5):
        content=2*p+2
        objects.append(f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources <<>> /Contents {content} 0 R >>'.encode())
        objects.append(b'<< /Length 0 >>\nstream\n\nendstream')
    for n,obj in enumerate(objects,1):
        offsets.append(len(prefix));prefix.extend(f'{n} 0 obj\n'.encode()+obj+b'\nendobj\n')
    offsets.append(len(prefix));prefix.extend(f'11 0 obj\n<< /Length {filler} >>\nstream\n'.encode())
    closing=b'\nendstream\nendobj\n';xref=len(prefix)+filler+len(closing)
    suffix=closing+f'xref\n0 {len(offsets)}\n0000000000 65535 f \n'.encode()
    for off in offsets[1:]:suffix+=f'{off:010d} 00000 n \n'.encode()
    suffix+=f'trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode()
    return bytes(prefix),suffix
n=TOTAL-900
for _ in range(10):
    pre,suf=make(n);adjust=TOTAL-len(pre)-len(suf)-n
    if adjust==0:break
    n+=adjust
assert len(pre)+n+len(suf)==TOTAL
h=hashlib.sha256(pre);part=b' '*32768
for pos in range(0,n,len(part)):h.update(part[:min(len(part),n-pos)])
h.update(suf);sha=h.hexdigest()
head=pre+b' '*(32768-len(pre));tail=b' '*(32768-len(suf))+suf
out=pathlib.Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
(out/'Fixture64.java').write_text('package org.brick.bookhaven.r13;\nfinal class Fixture64 {\n'+f' static final int TOTAL={TOTAL}, FILLER={n};\n static final String SHA="{sha}", PREFIX="{base64.b64encode(pre).decode()}", SUFFIX="{base64.b64encode(suf).decode()}", HEAD="{hashlib.sha256(head).hexdigest()}", TAIL="{hashlib.sha256(tail).hexdigest()}", MIDDLE="{hashlib.sha256(b" "*(4*1024*1024)).hexdigest()}";\n}}\n')
print('exact synthetic PDF64MiB',TOTAL,sha,'prefix',len(pre),'suffix',len(suf),'filler',n)
