"""Materialize only reviewed historical input blobs, not current product paths."""
import hashlib,json,pathlib,re,subprocess,sys

PIN='c09f477caf79128a6bc7a016253e34cd41496574'
TREE='fbe982cdb0c743964fcaa2caf2b5c587b30469c0'
MANIFEST='2b4f1db5858689189485b3647bced92045fb0e0a78a81ce2f74e3ac5dfbfcedc'
LAB='labs/native-durable-media/ranged-seal64-runtime'
EXTRAS={
    'docs/PUBLIC-VENDOR-LOCK.json':'1c740f3d2418917a37ceecc4440ffd1fe2cf46fa9095ae699200e086ea570b30',
    'android-build/lab/g17-webkit/dependencies.lock.json':'ef89638e0563bbb8ada56144944a4bd14132ac282b9d929294878505b0862151',
}
def digest(value):return hashlib.sha256(value).hexdigest()
def command(repo,*argv):return subprocess.check_output(['git','-C',str(repo),*argv])
def read_blob(repo,revision,path):
    # No content is materialized from a symlink, submodule, tree or arbitrary revision.
    assert revision==PIN,'Frozen revision mismatch'
    row=command(repo,'ls-tree',revision,'--',path).decode('utf-8').rstrip('\n')
    expected=re.fullmatch(r'100644 blob ([a-f0-9]{40})\t(.+)',row)
    assert expected and expected[2]==path,'Frozen regular blob required'
    value=command(repo,'cat-file','blob',expected[1])
    assert 0<len(value)<=8*1024*1024,'Frozen blob length'
    return value
def freeze(repo,lab,out,revision=PIN):
    assert revision==PIN,'Frozen revision mismatch'
    assert command(repo,'rev-parse',revision+'^{commit}').decode().strip()==PIN
    assert command(repo,'rev-parse',revision+'^{tree}').decode().strip()==TREE
    manifest=(lab/'inputs.json').read_bytes()
    assert digest(manifest)==MANIFEST,'Frozen pin manifest mismatch'
    assert read_blob(repo,revision,LAB+'/inputs.json')==manifest,'Frozen manifest object mismatch'
    inputs=json.loads(manifest)
    assert len(inputs)==25 and all(isinstance(v,str) and re.fullmatch(r'[a-f0-9]{64}',v) for v in inputs.values())
    for path in inputs:
        assert re.fullmatch(r'prototype/[A-Za-z0-9-]+\.mjs|labs/native-durable-media/chunk-seal64-runtime/(NativeChunkStore|ProductPdfLease|StreamingPageValidator)\.java|labs/native-durable-media/game-vertical/StrictJson\.java',path),'Frozen path outside reviewed scope'
    assert len(EXTRAS)==2 and not set(inputs)&set(EXTRAS)
    validated={}
    for path,expected in {**inputs,**EXTRAS}.items():
        value=read_blob(repo,revision,path);assert digest(value)==expected,'Frozen SHA mismatch: '+path
        validated[path]=value
    assert not out.exists();out.mkdir()
    for path,value in validated.items():
        target=out/path;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(value)
    result={'frozenSourceRevision':PIN,'frozenSourceTree':TREE,'inputManifestSha256':MANIFEST,'verifiedBlobs':len(validated),'scope':'historical reviewed input blobs, current isolated lab logic'}
    (out/'frozen-source-report.json').write_text(json.dumps(result,sort_keys=True,indent=2)+'\n')
    return result
if __name__=='__main__':
    repo,lab,out=map(lambda p:pathlib.Path(p).resolve(),sys.argv[1:])
    print(json.dumps(freeze(repo,lab,out),sort_keys=True))
