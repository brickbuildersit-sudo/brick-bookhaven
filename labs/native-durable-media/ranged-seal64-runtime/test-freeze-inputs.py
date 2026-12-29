"""Host fixture preflight; no checkout modification, network or product bytes beyond pins."""
import hashlib,importlib.util,pathlib,shutil,sys,tempfile
path=pathlib.Path(__file__).resolve()
spec=importlib.util.spec_from_file_location('freeze_inputs',path.with_name('freeze-inputs.py'))
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
repo=pathlib.Path(sys.argv[1]).resolve();lab=path.parent
with tempfile.TemporaryDirectory() as d:
    root=pathlib.Path(d)
    result=module.freeze(repo,lab,root/'ok')
    assert result['verifiedBlobs']==27 and result['frozenSourceRevision']==module.PIN
    assert hashlib.sha256((root/'ok/prototype/local-books.mjs').read_bytes()).hexdigest()=='153918d378202584ff299c84bfed479d5e02df3188b4b56b4f0893232a997602'
    assert len(list((root/'ok/prototype').glob('*.mjs')))==21
    try:module.freeze(repo,lab,root/'unknown','0'*40)
    except AssertionError:pass
    else:raise AssertionError('Unknown revision admitted')
    assert not (root/'unknown').exists()
    drift=root/'drift';drift.mkdir();shutil.copyfile(lab/'inputs.json',drift/'inputs.json')
    (drift/'inputs.json').write_bytes((drift/'inputs.json').read_bytes()+b'\n')
    try:module.freeze(repo,drift,root/'wrong-manifest')
    except AssertionError:pass
    else:raise AssertionError('Drifted manifest admitted')
    assert not (root/'wrong-manifest').exists()
    try:module.read_blob(repo,module.PIN,'prototype')
    except AssertionError:pass
    else:raise AssertionError('Tree admitted as blob')
    try:module.freeze(repo,lab,root/'ok')
    except AssertionError:pass
    else:raise AssertionError('Existing output admitted')
    assert result==__import__('json').loads((root/'ok/frozen-source-report.json').read_text())
print('PASS frozen 27 blobs + four negative cases: unknown revision, manifest drift, non-blob, existing output; no Android runtime')
