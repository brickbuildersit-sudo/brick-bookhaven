"""Deterministic original PDF page-count fixtures, no real books or models."""
from pathlib import Path
import hashlib
import sys

def write_pdf(path, sources):
    objects=[b'<< /Type /Catalog /Pages 2 0 R >>',b'']
    # Font object shared by all text pages.
    objects.append(b'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>')
    pages=[]
    for source in sources:
        page=len(objects)+1
        stream=page+1
        pages.append(f'{page} 0 R')
        objects.append(f'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents {stream} 0 R >>'.encode())
        code=b'' if not source else b'BT /F1 18 Tf 72 720 Td ('+source.encode('ascii')+b') Tj ET'
        objects.append(f'<< /Length {len(code)} >>\nstream\n'.encode()+code+b'\nendstream')
    objects[1]=f'<< /Type /Pages /Count {len(pages)} /Kids [{" ".join(pages)}] >>'.encode()
    out=bytearray(b'%PDF-1.4\n%\xe2\xe3\xcf\xd3\n')
    offsets=[0]
    for index,obj in enumerate(objects,1):
        offsets.append(len(out));out.extend(f'{index} 0 obj\n'.encode()+obj+b'\nendobj\n')
    xref=len(out)
    out.extend(f'xref\n0 {len(offsets)}\n0000000000 65535 f \n'.encode())
    for offset in offsets[1:]:
        out.extend(f'{offset:010d} 00000 n \n'.encode())
    out.extend(f'trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n'.encode())
    path.write_bytes(out)
    return len(out),hashlib.sha256(out).hexdigest()

def main():
    assets=Path(sys.argv[1]);gen=Path(sys.argv[2]);assets.mkdir(parents=True,exist_ok=True);gen.mkdir(parents=True,exist_ok=True)
    # OCR classifications are explicitly synthetic wire witnesses. Real OCR engine not exercised here.
    mixed=write_pdf(assets/'mixed.pdf',['Native fixture','OCR shape witness: left then right','','Last fixture'])
    legacy=write_pdf(assets/'legacy.pdf',['Legacy one','Legacy two'])
    (gen/'FixtureManifest.java').write_text('package org.brick.bookhaven.r13;\nfinal class FixtureManifest {\n'
        f' static final int MIXED_SIZE={mixed[0]}, LEGACY_SIZE={legacy[0]};\n'
        f' static final String MIXED_SHA="{mixed[1]}", LEGACY_SHA="{legacy[1]}";\n}}\n')
    print('MIXED PDF',*mixed,'LEGACY PDF',*legacy)
if __name__=='__main__':main()
