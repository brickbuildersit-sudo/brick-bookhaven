#!/usr/bin/env python3
"""Exact disposable actual-game stage overlay. No production/retail mutation."""
import argparse,hashlib,json,os,pathlib,re,shutil,subprocess,tarfile
p=argparse.ArgumentParser()
for k in ('checkout','work','vendor'):p.add_argument('--'+k,type=pathlib.Path,required=True)
a=p.parse_args();lab=pathlib.Path(__file__).resolve().parent
lock=json.loads((lab/'overlay-pins.json').read_text())
sha=lambda path:hashlib.sha256(path.read_bytes()).hexdigest()
def run(*args,**kw):return subprocess.run([str(x) for x in args],check=True,**kw)
repo=a.checkout.resolve();work=a.work.resolve();vendor=a.vendor.resolve()
assert not work.exists()
assert re.fullmatch('[a-f0-9]{40}',lock['sourceRevision']) and re.fullmatch('[a-f0-9]{40}',lock['sourceTree'])
rev=lock['sourceRevision']
assert run('git','-C',repo,'rev-parse',rev+'^{tree}',capture_output=True,text=True).stdout.strip()==lock['sourceTree']
# Verify integration-source equivalence to this candidate, not a silent old-source claim.
run('git','-C',repo,'diff','--exit-code',rev,'HEAD','--','prototype','labs/native-durable-media/game-vertical','labs/native-durable-media/logical','labs/native-durable-media/vertical','android-build/lab/g17-real-adapter','docs/PUBLIC-VENDOR-LOCK.json','labs/android-ocr-ci/fixtures')
work.mkdir();source=work/'source';source.mkdir()
archive=work/'source.tar'
with archive.open('xb') as f:run('git','-C',repo,'archive',rev,stdout=f)
with tarfile.open(archive) as t:
 for m in t.getmembers():assert not m.issym() and not m.islnk() and not m.name.startswith('/') and '..' not in m.name.split('/')
 t.extractall(source,filter='data')
archive.unlink()
stage=work/'stage'
env={k:v for k,v in os.environ.items() if not k.startswith('BOOKHAVEN_NATIVE_')}
env.update(BOOKHAVEN_NATIVE_SAF='1',BOOKHAVEN_NATIVE_TRANSCRIPT='1',BOOKHAVEN_NATIVE_READER_PROJECTION='1')
run('node',source/'labs/native-durable-media/game-vertical/stage-android.mjs',source,vendor/'pdfjs',stage,env=env)
for rel,entry in lock['files'].items():
 assert re.fullmatch(r'(?:assets/prototype|src/lab/bookhaven|src/org/brick/bookhaven/r13)/[A-Za-z0-9_./-]+',rel) and '..' not in rel.split('/')
 f=stage/rel
 assert (not f.exists()) if entry['pre'] is None else f.is_file() and sha(f)==entry['pre'],rel
run('git','apply','--check',lab/'overlay.diff',cwd=stage)
run('git','apply',lab/'overlay.diff',cwd=stage)
for rel,entry in lock['files'].items():assert sha(stage/rel)==entry['post'],rel
# Only exact known OCR corpus replaces the otherwise synthetic new.pdf; legacy fixture stays exact.
fixture=source/'labs/android-ocr-ci/fixtures/ocr-corpus.pdf'
assert fixture.stat().st_size==423981 and sha(fixture)=='fd6be46baa4fb552d27f1578aaaae5cffb571496a4da73c97b6e031a1a188296'
shutil.copyfile(fixture,stage/'assets/fixtures/new.pdf')
vendors=json.loads((source/'docs/PUBLIC-VENDOR-LOCK.json').read_text())
want={x['path'].removeprefix('ocr/'):x for x in vendors['files'] if x['path'].startswith('ocr/')}
found={p.relative_to(vendor/'ocr').as_posix():p for p in (vendor/'ocr').rglob('*') if p.is_file()}
assert want.keys()==found.keys()
for k,f in found.items():assert not f.is_symlink() and f.stat().st_size==want[k]['size'] and sha(f)==want[k]['sha256']
shutil.copytree(vendor/'ocr',stage/'assets/prototype/vendor/ocr')
# Verify full prebuild staged public source/assets inventory, not just the overlay.
inventory=[]
for f in sorted(stage.rglob('*')):
    assert not f.is_symlink()
    if f.is_file():inventory.append((f.relative_to(stage).as_posix(),f.stat().st_size,sha(f)))
stage_digest=hashlib.sha256(json.dumps(inventory,separators=(',',':'),ensure_ascii=True).encode()).hexdigest()
assert len(inventory)>100
# Exact source/report only, not media or APK.
(work/'stage-report.json').write_text(json.dumps({'sourceRevision':rev,'sourceTree':lock['sourceTree'],'candidateRevision':run('git','-C',repo,'rev-parse','HEAD',capture_output=True,text=True).stdout.strip(),'stageOverlaySha256':sha(lab/'overlay.diff'),'stageSha256':stage_digest,'stageFiles':len(inventory),'stagedPaths':len(lock['files']),'ocrVendorFiles':len(want),'fixtureSha':sha(fixture),'status':'PASS'},indent=2)+'\n')
