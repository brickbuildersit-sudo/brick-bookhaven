#!/usr/bin/env python3
"""Dedicated synthetic-only profile. Exact original module bytes, no retail mutation."""
import hashlib,json,pathlib,shutil,sys
app,lab,stage,vendor=map(pathlib.Path,sys.argv[1:])
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def replace(path,old,new):
    t=path.read_text();assert t.count(old)==1,old;path.write_text(t.replace(old,new))
fixture={'ocr-corpus.pdf':'fd6be46baa4fb552d27f1578aaaae5cffb571496a4da73c97b6e031a1a188296','ocr-reference.json':'1c49e4c0604986ed2b58119c4991bbaf5b97d9d64496b4a4bbce492dd17085cd'}
for name,digest in fixture.items():
    p=lab/'fixtures'/name;assert sha(p)==digest;shutil.copyfile(p,stage/'assets/fixtures'/name)
for name in ('index.html','ocr-lab60.mjs'):shutil.copyfile(lab/name,stage/'assets/prototype'/name)
shutil.copytree(vendor/'ocr',stage/'assets/prototype/vendor/ocr')
for name in ('pdf-ocr.mjs','pdf-audio.mjs','local-books.mjs'):
    assert sha(stage/'assets/prototype'/name)==sha(app/'prototype'/name)
lock=json.loads((app/'docs/PUBLIC-VENDOR-LOCK.json').read_text());items=[e for e in lock['files'] if e['path'].startswith('ocr/')]
assert len(items)==13
for e in items:
    p=stage/'assets/prototype/vendor'/e['path'];assert p.stat().st_size==e['size'] and sha(p)==e['sha256']
host=stage/'src/org/brick/bookhaven/r13/NativeGameLabActivity.java'
replace(host,"script-src 'self'; worker-src",
         'script-src \'self\'"+(path.equals("/prototype/vendor/ocr/worker.min.js")?" \'wasm-unsafe-eval\'":"")+"; worker-src')
replace(host,'web.setWebViewClient(new WebViewClient(){',
        'web.setWebChromeClient(new WebChromeClient(){@Override public boolean onConsoleMessage(ConsoleMessage m){String message=m.message();if(message.length()<3500&&message.matches("BH_OCR_SYNTH (READY|CHECKPOINT|PAGE|CONTROL|SUMMARY|CANCEL|COMMIT|PAUSED|PERSIST_PAGE|PERSISTENCE|FAIL) .+"))android.util.Log.i("BH_OCR_SYNTH",message);return true;}});web.setWebViewClient(new WebViewClient(){')
assert not list(stage.glob('synthetic-*'))
(stage/'synthetic-ocr60-enabled').write_text('LAB60_EXACT_CORPUS')
# Only the disposable exact application checkout's asset assembler gets a
# new explicit named profile; keep every original guard and all other paths.
assembler=app/'labs/native-durable-media/game-vertical/append-forward-assets.py'
replace(assembler,'assert fixtures==expected,"Only named synthetic fixtures"',
'''if (stage/"synthetic-ocr60-enabled").exists():
    assert (stage/"synthetic-ocr60-enabled").read_text()=="LAB60_EXACT_CORPUS"
    assert 'package="org.brick.bookhaven.nativegamelab60"' in (stage/"AndroidManifest.xml").read_text()
    assert not any(p.name.startswith("synthetic-") and p.name!="synthetic-ocr60-enabled" for p in stage.iterdir())
    for name,digest,size in (("ocr-corpus.pdf","fd6be46baa4fb552d27f1578aaaae5cffb571496a4da73c97b6e031a1a188296",423981),("ocr-reference.json","1c49e4c0604986ed2b58119c4991bbaf5b97d9d64496b4a4bbce492dd17085cd",None)):
        f=stage/"assets/fixtures"/name
        assert f.is_file() and (size is None or f.stat().st_size==size) and hashlib.sha256(f.read_bytes()).hexdigest()==digest
        expected.add(name)
assert fixtures==expected,"Only named synthetic fixtures"''')
print('PASS exact LAB60 stage with named fixture admissions')
