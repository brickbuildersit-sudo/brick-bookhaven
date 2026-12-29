"""Exact pinned source + native boundary adapter staged on copy, no product mutation."""
import hashlib,json,pathlib,shutil,sys,subprocess
app,lab,vendor,out=map(lambda p:pathlib.Path(p).resolve(),sys.argv[1:])
assert not out.exists();out.mkdir()
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def verify(path,digest):assert path.is_file() and sha(path)==digest,path.name
for name,digest in json.loads((lab/'inputs.json').read_text()).items():
    p=app/name;verify(p,digest)
    if name.startswith('prototype/'):
        dest=out/'assets'/name;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,dest)
for f in ('index.html','range-seal.mjs'):shutil.copyfile(lab/f,out/'assets/prototype'/f)
for f in ('AndroidManifest.xml','build.py'):shutil.copyfile(lab/f,out/f)
(out/'src').mkdir();shutil.copyfile(lab/'RangeSealActivity.java',out/'src/RangeSealActivity.java');shutil.copyfile(lab/'LocalRangeHeader.java',out/'src/LocalRangeHeader.java')
boundary=app/'labs/native-durable-media/chunk-seal64-runtime'
base=boundary/'NativeChunkStore.java';overlay=lab/'native-store-overlay.diff';pins=json.loads((lab/'overlay-pins.json').read_text())
verify(base,pins['baseline']);verify(overlay,pins['overlay']);shutil.copyfile(base,out/'src/NativeChunkStore.java')
subprocess.run(['patch','-p1','--batch','--forward','--fuzz=0'],cwd=out/'src',input=overlay.read_bytes(),check=True)
verify(out/'src/NativeChunkStore.java',pins['candidate']);verify(base,pins['baseline'])
for name in ('StreamingPageValidator.java','ProductPdfLease.java'):shutil.copyfile(boundary/name,out/'src'/name)
shutil.copyfile(app/'labs/native-durable-media/game-vertical/StrictJson.java',out/'src/StrictJson.java')
# Generated original fixture only; no actual 64MiB asset embedded or source read in JS.
subprocess.run(['python3',str(lab/'fixture64text.py'),str(out/'generated')],check=True)
manifest=json.loads((out/'generated/manifest.json').read_text())
assert manifest['bytes']==67108864 and manifest['sha256']=='da73e7423568f345c07a5b8e785a0128076267cf926b5ab5ee36db909e2d8736' and len(manifest['pages'])==4
assert [p['markers'] for p in manifest['pages']]==[24,30,0,3] and len(manifest['pages'][0]['annotationSha256'])==100
shutil.copyfile(out/'generated/RangeFixture64.java',out/'src/RangeFixture64.java')
(out/'assets/fixtures').mkdir();shutil.copyfile(out/'generated/manifest.json',out/'assets/fixtures/oracle.json')
lock=json.loads((app/'docs/PUBLIC-VENDOR-LOCK.json').read_text());expected={x['path']:x for x in lock['files'] if x['path'].startswith(('ocr/','pdfjs/'))}
actual={str(p.relative_to(vendor)) for d in ('ocr','pdfjs') for p in (vendor/d).rglob('*') if p.is_file()}
assert actual==set(expected),'Vendor inventory mismatch'
for name,item in expected.items():
    p=vendor/name;verify(p,item['sha256']);assert p.stat().st_size==item['size']
    dest=out/'assets/prototype/vendor'/name;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,dest)
print('Exact source, overlay and 218 vendor files staged; large source generated privately at runtime')
