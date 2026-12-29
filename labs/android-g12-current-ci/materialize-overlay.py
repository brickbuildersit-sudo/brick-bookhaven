#!/usr/bin/env python3
from pathlib import Path,PurePosixPath
import hashlib,json,subprocess,sys,csv
repo,freeze,out,receipt=map(Path,sys.argv[1:5]);rev=sys.argv[5];manifest_sha=sys.argv[6]
assert not out.exists() and not receipt.exists()
def sha(b):return hashlib.sha256(b).hexdigest()
def git(*args):return subprocess.run(['git','-C',str(repo),*args],capture_output=True,check=True).stdout
assert git('rev-parse',rev+'^{commit}').decode().strip()==rev
assert sha((freeze/'MANIFEST.tsv').read_bytes())==manifest_sha
rows=list(csv.DictReader((freeze/'MANIFEST.tsv').open(),delimiter='\t'));assert len(rows)==34 and len({r['path'] for r in rows})==34
actual={str(f.relative_to(freeze)) for f in freeze.rglob('*') if f.is_file()};assert actual=={'MANIFEST.tsv'}|{r['path'] for r in rows}
overlay={}
for row in rows:
 path=row['path'];q=PurePosixPath(path);assert not q.is_absolute() and '..' not in q.parts
 b=(freeze/path).read_bytes();assert sha(b)==row['candidate_sha256']
 old=subprocess.run(['git','-C',str(repo),'show',rev+':'+path],capture_output=True)
 assert (old.returncode!=0 if row['preimage_sha256']=='ABSENT' else old.returncode==0 and sha(old.stdout)==row['preimage_sha256']),path
 overlay[path]=b
out.mkdir()
def write(name,b):
 f=out/name;f.parent.mkdir(parents=True,exist_ok=True);f.write_bytes(b)
# Entire native exact source from immutable git object + reviewed overlay. Prototype overlay only.
for name in git('ls-tree','-r','--name-only',rev,'android-build/src/org/brick/bookhaven/r13').decode().splitlines():
 if name.endswith('.java'):write(name.removeprefix('android-build/'),overlay.pop(name,git('show',rev+':'+name)))
for name,b in overlay.items():
 if name.startswith('android-build/src/org/brick/bookhaven/r13/') and name.endswith('.java'):write(name.removeprefix('android-build/'),b)
 elif name.startswith('prototype/') and name.endswith('.mjs'):write(name,b)
 else:assert name.startswith('tests/') or name.startswith('android-build/tests/'),name
receipt.write_text(json.dumps({'revision':rev,'overlay_review_sha256':manifest_sha,'files':{str(f.relative_to(out)):sha(f.read_bytes()) for f in sorted(out.rglob('*')) if f.is_file()}},indent=2,sort_keys=True)+'\n')
print('Exact 34-file overlay preimage/postimage verification PASS, materialized',len(list(out.rglob('*.java'))),'native Java source files')
