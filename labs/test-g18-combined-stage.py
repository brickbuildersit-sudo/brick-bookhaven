import importlib.util,pathlib,sys
p=pathlib.Path(__file__).with_name('g18-combined-stage.py')
s=importlib.util.spec_from_file_location('combined',p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
r,o=map(pathlib.Path,sys.argv[1:])
orig=m.tree
baseline=m.compose(r,o)
cases=[(r,'prototype/vendor/libarchive-r49/bsdtar-core.wasm'),(o,'prototype/vendor/ocr-raw/bookhaven-raw-plain.wasm'),(o,'prototype/vendor/ocr-raw/models/spa.traineddata.gz'),(o,'PUBLIC-LINKED-PROVENANCE.json'),(r,'prototype/vendor/pdfjs/wasm/LICENSE_QUICKJS')]
for target,key in cases:
 def fault(path):
  data=orig(path)
  if path==target:
   b=data[key];data[key]=b[:-1]+bytes([b[-1]^1])
  return data
 m.tree=fault
 try:m.compose(r,o)
 except ValueError as e:print('PASS tamper denied',key,str(e))
 else:raise AssertionError('tamper accepted: '+key)
m.tree=orig
assert m.compose(r,o)==baseline
print('PASS original still exact')

