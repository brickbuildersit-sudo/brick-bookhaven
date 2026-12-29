"""Exact public source files and only named synthetic fixtures/vendors."""
import hashlib,json,pathlib,shutil,sys
app,lab,vendor,out=map(pathlib.Path,sys.argv[1:])
assert not out.exists();out.mkdir()
def verify(path,digest):
    assert path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest()==digest,path.name
for name,digest in json.loads((lab/'inputs.json').read_text()).items():
    p=app/name;verify(p,digest)
    if name.startswith('prototype/'):dest=out/'assets'/name
    elif name.endswith(('ocr-corpus.pdf','ocr-reference.json')):dest=out/'assets/fixtures'/p.name
    elif name.endswith('normalized-schema.sql'):dest=out/'assets/normalized-schema.sql'
    else:continue
    dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,dest)
for f in ('index.html','ocr-lab60.mjs'):shutil.copyfile(lab/f,out/'assets/prototype'/f)
for f in ('AndroidManifest.xml','build.py'):shutil.copyfile(lab/f,out/f)
(out/'src').mkdir();shutil.copyfile(lab/'OcrNativeActivity.java',out/'src/OcrNativeActivity.java')
lock=json.loads((app/'docs/PUBLIC-VENDOR-LOCK.json').read_text())
expected={x['path']:x for x in lock['files'] if x['path'].startswith(('ocr/','pdfjs/'))}
actual={str(p.relative_to(vendor)) for d in ('ocr','pdfjs') for p in (vendor/d).rglob('*') if p.is_file()}
assert actual==set(expected),'vendor inventory mismatch'
for name,item in expected.items():
    p=vendor/name;verify(p,item['sha256']);assert p.stat().st_size==item['size']
    dest=out/'assets/prototype/vendor'/name;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,dest)
print('Exact assets and source pins verified',len(expected),'vendor files')
