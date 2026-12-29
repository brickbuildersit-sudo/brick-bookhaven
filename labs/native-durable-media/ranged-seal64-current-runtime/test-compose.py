"""Host copy-only profile checks using independently fetched verified blobs."""
import hashlib,importlib.util,pathlib,sys,tempfile
here=pathlib.Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('composition',here/'compose.py')
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
base,source=map(lambda p:pathlib.Path(p).resolve(),sys.argv[1:])
b=lambda path:(base/path).read_bytes()
s=lambda path:(source/path).read_bytes()
with tempfile.TemporaryDirectory() as d:
 root=pathlib.Path(d);ok=root/'ok'
 report=m.compose(b,s,ok)
 assert report==m.REPORT
 assert m.digest((ok/'current-lab/inputs.json').read_bytes())==m.MANIFEST
 assert m.digest((ok/'current-lab/run-ci.py').read_bytes())==m.RUNNER
 for name,expected in m.BASE_FILES.items():
  if name not in ('inputs.json','run-ci.py'):
   assert m.digest((ok/'current-lab'/name).read_bytes())==expected
 for name,callback in [('base-drift',lambda: m.compose(lambda p:b(p)+(b'\n' if p=='range-seal.mjs' else b''),s,root/'base-drift')),
                       ('source-drift',lambda: m.compose(b,lambda p:s(p)+(b'\n' if p=='prototype/local-books.mjs' else b''),root/'source-drift')),
                       ('existing',lambda:m.compose(b,s,ok)),
                       ('overlay-preimage',lambda:m.replace_once(b'xx',b'x',b'y'))]:
  try:callback()
  except AssertionError:pass
  else:raise AssertionError(name+' not denied')
 assert not (root/'base-drift').exists() and not (root/'source-drift').exists()
 assert report['verifiedBlobs']==27
print('PASS exact 12 base lab files + 27 source blobs, 4 negative profile controls; no Android runtime')
