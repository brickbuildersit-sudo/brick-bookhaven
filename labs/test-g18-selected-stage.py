import importlib.util,pathlib,sys
p=pathlib.Path(__file__).with_name('g18-selected-stage.py')
s=importlib.util.spec_from_file_location('selected',p);m=importlib.util.module_from_spec(s);s.loader.exec_module(m)
base,payload,notices,font,dsc=map(pathlib.Path,sys.argv[1:])
args=(base,payload,notices,font,dsc);baseline=m.compose(*args)
class Corrupt:
 def __init__(self,p):self.p=p;self.name=p.name
 def read_bytes(self):
  b=self.p.read_bytes();return b[:-1]+bytes([b[-1]^1])
for i,target in enumerate(args[1:],1):
 bad=list(args);bad[i]=Corrupt(target)
 try:m.compose(*bad)
 except ValueError as e:
  assert str(e)=='input identity '+target.name;print('PASS changed input hash denied',target.name)
 else:raise AssertionError(target)
assert m.compose(*args)==baseline
print('PASS original selected profile exact')

