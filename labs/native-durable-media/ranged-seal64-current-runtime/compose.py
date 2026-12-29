"""Distinct current-source G15 repro: exact passing lab files + one reviewed source delta."""
import hashlib,json,pathlib,re,subprocess,sys

BASE='2689f10e8a4c6e819562e18e948b35e411d0f28c'
BASE_TREE='1c1461d81ad8ba9f1f03b8d6687d5069a08fb8f4'
SOURCE='e4554c62e71061d17f1a9184170472b7b75eabd4'
SOURCE_TREE='86465e77f8c0be7ed4187c43b50197b918513702'
LAB='labs/native-durable-media/ranged-seal64-runtime'
BASE_FILES={
 'stage.py':'1e79e095996e71711613c961eba41c1808e63ee50d13b454447957c6f5d4af15',
 'build.py':'f763c8aa97bb2de5fe9de5800495711a36b479acad538a44f91f7e6999813f46',
 'inputs.json':'2b4f1db5858689189485b3647bced92045fb0e0a78a81ce2f74e3ac5dfbfcedc',
 'fixture64text.py':'f233b89c332f3207442ca2f0539fd53f50c176ef315eba45d27d9c6b14a6af1f',
 'RangeSealActivity.java':'7f0bf5e1f0f9b930828aa259141f9b3723acd97ca9f6fc20cd7dcaef1031db84',
 'LocalRangeHeader.java':'b82340dfa80437848bb4caea34f9114d8ac695114a4fc0bc7061a295b6d4cbc6',
 'AndroidManifest.xml':'cf3d7b97f3a7d013422a533467239f658c1915fca6375af6efbfba2b3381c4f9',
 'index.html':'4d8929ac63386e95b1ea500b850aa5b0423e55eec6bebc6ec9c345404b055e8f',
 'range-seal.mjs':'eff71fab9c0cf93dfdd1633b9a3d5713e37350bd710900aa9931ff741c1904c5',
 'native-store-overlay.diff':'8edb29435cc53d11e33c56ba8e616a5d8d2d9b89a2a78837836112cd49dcc6c1',
 'overlay-pins.json':'8aa76b36c0189dd7acb098573655d7356bfaa7c26369f55810e28ae96d29ee79',
 'run-ci.py':'7f74bed663bc5f42807d79e54d8ec8da0161e699a4729f6e5793d8361c82fde3',
}
OLD_LOCAL='153918d378202584ff299c84bfed479d5e02df3188b4b56b4f0893232a997602'
NEW_LOCAL='a1ccc8a0a8d3b9352fc7cacf1248122cb38c5eb68bbd2569e93213d855cade14'
MANIFEST='3a9351b593216228705b675a582157c100f6d7656a2743e51c0f4c856f720ea0'
RUNNER='082f3bd09d9a002c7a9b188d9ef369d5ab6db3a037e1425fffb1118e4a16b895'
EXTRAS={
 'docs/PUBLIC-VENDOR-LOCK.json':'1c740f3d2418917a37ceecc4440ffd1fe2cf46fa9095ae699200e086ea570b30',
 'android-build/lab/g17-webkit/dependencies.lock.json':'ef89638e0563bbb8ada56144944a4bd14132ac282b9d929294878505b0862151',
}
REPORT={'frozenSourceRevision':SOURCE,'frozenSourceTree':SOURCE_TREE,'inputManifestSha256':MANIFEST,'verifiedBlobs':27,'scope':'current-as-of reviewed input blobs, immutable passing lab logic','baseLabRevision':BASE,'baseLabTree':BASE_TREE}
OLD_REPORT={'frozenSourceRevision':'c09f477caf79128a6bc7a016253e34cd41496574','frozenSourceTree':'fbe982cdb0c743964fcaa2caf2b5c587b30469c0','inputManifestSha256':BASE_FILES['inputs.json'],'verifiedBlobs':27,'scope':'historical reviewed input blobs, current isolated lab logic'}
OLD_SCOPE='actual 64MiB local ranged source to shipped PDF.js extraction/classifier and native streamed seal; synthetic fixture, not production, physical or G15 closure'
NEW_SCOPE='actual 64MiB local ranged source to current-as-of PDF.js extraction/classifier and native streamed seal; immutable passing lab logic, synthetic fixture; not production, physical or G15 closure'
def digest(data):return hashlib.sha256(data).hexdigest()
def checked(data,expected):
 assert digest(data)==expected,'Pinned SHA mismatch'
 return data
def replace_once(data,old,new):
 assert data.count(old)==1,'Expected exact overlay preimage'
 return data.replace(old,new)
def command(repo,*args):return subprocess.check_output(['git','-C',str(repo),*args])
def read_blob(repo,revision,path):
 assert revision in (BASE,SOURCE),'Unreviewed object'
 row=command(repo,'ls-tree',revision,'--',path).decode().rstrip('\n')
 match=re.fullmatch(r'100644 blob ([a-f0-9]{40})\t(.+)',row)
 assert match and match[2]==path,'Expected regular pinned blob'
 data=command(repo,'cat-file','blob',match[1]);assert 0<len(data)<=8*1024*1024
 return data
def compose(base_read,source_read,out):
 # All blobs and overlay outputs validated before any file publication.
 base={name:checked(base_read(name),sha) for name,sha in BASE_FILES.items()}
 manifest=checked(replace_once(base['inputs.json'],OLD_LOCAL.encode(),NEW_LOCAL.encode()),MANIFEST)
 old,new=json.loads(base['inputs.json']),json.loads(manifest)
 assert len(old)==len(new)==25 and {p for p in old if old[p]!=new[p]}=={'prototype/local-books.mjs'}
 assert all(re.fullmatch(r'prototype/[A-Za-z0-9-]+\.mjs|labs/native-durable-media/chunk-seal64-runtime/(NativeChunkStore|ProductPdfLease|StreamingPageValidator)\.java|labs/native-durable-media/game-vertical/StrictJson\.java',p) for p in new)
 src={p:checked(source_read(p),sha) for p,sha in {**new,**EXTRAS}.items()}
 assert len(src)==27
 runner=replace_once(base['run-ci.py'],OLD_SCOPE.encode(),NEW_SCOPE.encode())
 runner=checked(replace_once(runner,('{'+','.join(repr(k)+':'+repr(v) for k,v in OLD_REPORT.items())+'}').encode(),repr(REPORT).encode()),RUNNER)
 base['inputs.json']=manifest;base['run-ci.py']=runner
 assert not out.exists();out.mkdir()
 for directory,files in [('current-lab',base),('frozen',src)]:
  for path,data in files.items():
   target=out/directory/path;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(data)
 (out/'frozen-source-report.json').write_text(json.dumps(REPORT,sort_keys=True,indent=2)+'\n')
 return REPORT
def run(repo,out):
 for revision,tree in [(BASE,BASE_TREE),(SOURCE,SOURCE_TREE)]:
  assert command(repo,'rev-parse',revision+'^{commit}').decode().strip()==revision
  assert command(repo,'rev-parse',revision+'^{tree}').decode().strip()==tree
 return compose(lambda name:read_blob(repo,BASE,LAB+'/'+name),lambda path:read_blob(repo,SOURCE,path),out)
if __name__=='__main__':
 repo,out=map(lambda p:pathlib.Path(p).resolve(),sys.argv[1:]);print(json.dumps(run(repo,out),sort_keys=True))
