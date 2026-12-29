"""Optional independent host oracle (pypdf, not used by Android build or runtime).
Generate source with fixture64text.py, then compare actual parsed source pages.
No external data or network.
"""
import hashlib,json,pathlib,sys
from pypdf import PdfReader
pdf,manifest=map(pathlib.Path,sys.argv[1:])
m=json.loads(manifest.read_text())
h=hashlib.sha256()
with pdf.open('rb') as stream:
    while chunk:=stream.read(32768):h.update(chunk)
assert pdf.stat().st_size==m['bytes']==67108864 and h.hexdigest()==m['sha256']
reader=PdfReader(str(pdf));assert len(reader.pages)==len(m['pages'])==4
def digest(text):return hashlib.sha256(' '.join(text.split()).encode('ascii')).hexdigest()
for index,page in enumerate(reader.pages):
    oracle=m['pages'][index];text=page.extract_text()
    annotations=[a.get_object()['/Contents'] for a in page.get('/Annots',[])]
    assert digest(text)==oracle['bodySha256'] and [digest(a) for a in annotations]==oracle['annotationSha256']
    assert (text.count(oracle['marker']) if oracle['marker'] else 0)==oracle['markers']
    print(index+1,'actual pypdf body chars',len(text),'markers',oracle['markers'],'annotations',len(annotations),'all ordered digests PASS')
