"""Deterministic 64MiB PDF with actual native text and annotations.
No large asset copied into app: generated prefix/suffix constants and streamed filler.
"""
import base64,hashlib,pathlib,sys,json
TOTAL=64*1024*1024

def esc(s):return s.replace('\\','\\\\').replace('(','\\(').replace(')','\\)').encode('ascii')

def body_lines(label,count,length):
    return [(f'{label} paragraph {i:03d} '+('lantern book garden quiet melody '*100))[:length] for i in range(count)]

def annotation(i):
    return (f'ANNOTATION-{i:03d} '+('synthetic notes and margins '*200))[:4000]

def text_stream(label, count, length):
    out=bytearray()
    for i,body in enumerate(body_lines(label,count,length)):
        # Readable synthetic rows, non-overlapping and inside page bounds.
        # Large logical-page stress comes from separate annotations, not tiny fonts.
        font=10
        y=700-i*21
        out.extend(f'BT /F1 {font} Tf 1 0 0 1 72 {y} Tm ('.encode()+esc(body)+b') Tj ET\n')
    return bytes(out)

def make(filler):
    prefix=bytearray(b'%PDF-1.4\n');offsets=[0]
    annotations=list(range(12,112))
    objects=[b'<< /Type /Catalog /Pages 2 0 R >>',b'<< /Type /Pages /Count 4 /Kids [3 0 R 5 0 R 7 0 R 9 0 R] >>']
    for p in range(1,5):
        content=2*p+2
        ann=(' /Annots ['+' '.join(str(a)+' 0 R' for a in annotations)+']') if p==1 else ''
        objects.append(f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 11 0 R >> >> /Contents {content} 0 R{ann} >>'.encode())
        code=text_stream('BOUNDARY-ONE',24,72) if p==1 else text_stream('BOUNDARY-TWO',30,72) if p==2 else b'' if p==3 else text_stream('BOUNDARY-FOUR',3,70)
        objects.append(f'<< /Length {len(code)} >>\nstream\n'.encode()+code+b'\nendstream')
    objects.append(b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
    for i in range(100):
        content=annotation(i)
        x=450+(i%5)*15;y=700-(i//5)*22
        objects.append(f'<< /Type /Annot /Subtype /Text /Rect [{x} {y} {x+12} {y+12}] /F 4 /T (Fixture) /Contents ('.encode()+esc(content)+b') >>')
    for n,obj in enumerate(objects,1):
        offsets.append(len(prefix));prefix.extend(f'{n} 0 obj\n'.encode()+obj+b'\nendobj\n')
    big=len(objects)+1;offsets.append(len(prefix));prefix.extend(f'{big} 0 obj\n<< /Length {filler} >>\nstream\n'.encode())
    closing=b'\nendstream\nendobj\n';xref=len(prefix)+filler+len(closing)
    suffix=closing+f'xref\n0 {len(offsets)}\n0000000000 65535 f \n'.encode()
    for off in offsets[1:]:suffix+=f'{off:010d} 00000 n \n'.encode()
    suffix+=f'trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode()
    return bytes(prefix),suffix
n=TOTAL-600000
for _ in range(10):
    pre,suf=make(n);adjust=TOTAL-len(pre)-len(suf)-n
    if adjust==0:break
    n+=adjust
assert len(pre)+len(suf)+n==TOTAL
h=hashlib.sha256(pre);part=b' '*32768
for pos in range(0,n,len(part)):h.update(part[:min(len(part),n-pos)])
h.update(suf);sha=h.hexdigest()
out=pathlib.Path(sys.argv[1]);out.mkdir(parents=True,exist_ok=True)
def java_chunks(data):
    return ',\n        '.join('"'+base64.b64encode(data[i:i+12288]).decode()+'"' for i in range(0,len(data),12288))
(out/'RangeFixture64.java').write_text('package org.brick.bookhaven.r13;\nfinal class RangeFixture64 {\n'+f' static final int TOTAL={TOTAL}, FILLER={n};\n static final String SHA="{sha}";\n static final String[] PREFIX={{{java_chunks(pre)}}}, SUFFIX={{{java_chunks(suf)}}};\n}}\n')
def digest_text(v):return hashlib.sha256(' '.join(v.split()).encode('ascii')).hexdigest()
pages=[]
for number,label,count,length in ((1,'BOUNDARY-ONE',24,72),(2,'BOUNDARY-TWO',30,72),(3,'',0,0),(4,'BOUNDARY-FOUR',3,70)):
    lines=body_lines(label,count,length) if count else []
    pages.append({'page':number,'extraction':'empty' if not count else 'native','marker':label,'markers':count,'bodySha256':digest_text(' '.join(lines)),'annotationSha256':[digest_text(annotation(i)) for i in range(100)] if number==1 else []})
(out/'manifest.json').write_text(json.dumps({'bytes':TOTAL,'sha256':sha,'pages':pages,'prefixBytes':len(pre),'suffixBytes':len(suf),'fillerBytes':n},indent=2))
if len(sys.argv)>2:
    with open(sys.argv[2],'wb') as f:
        f.write(pre)
        for pos in range(0,n,len(part)):f.write(part[:min(len(part),n-pos)])
        f.write(suf)
print('exact annotated 64MiB source',sha,'prefix',len(pre),'suffix',len(suf),'filler',n)
