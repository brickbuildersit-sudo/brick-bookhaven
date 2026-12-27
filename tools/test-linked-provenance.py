"""Negative fixture tests against a copy of the public restored vendor tree."""
import importlib.util,json,pathlib,shutil,sys,tempfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('verify_linked',ROOT/'tools/verify-linked-provenance.py');v=importlib.util.module_from_spec(spec);spec.loader.exec_module(v)
ledger=json.loads((ROOT/'docs/PUBLIC-LINKED-PROVENANCE.json').read_text())
source=pathlib.Path(sys.argv[1]).resolve()
with tempfile.TemporaryDirectory(prefix='bh-public-provenance-negative-') as tmp:
    tmp=pathlib.Path(tmp);copy=tmp/'vendor';shutil.copytree(source,copy)
    v.ROOT=tmp;(tmp/'prototype').mkdir()
    worker=tmp/'prototype/rar-worker-r49.js';shutil.copyfile(ROOT/'prototype/rar-worker-r49.js',worker)
    assert v.check(copy,ledger)['archiveFactory']=='PASS'
    for item in ['pdfjs/wasm/openjpeg.wasm','ocr/models/eng.traineddata.gz','pdfjs/standard_fonts/LiberationSans-Regular.ttf','libarchive-r49/manifest.json','worker']:
        p=worker if item=='worker' else copy/item;original=p.read_bytes()
        try:
            p.write_bytes(b'not the approved input')
            try:v.check(copy,ledger)
            except (ValueError,IndexError,EOFError,OSError):pass
            else:raise AssertionError('tampered input accepted: '+item)
        finally:p.write_bytes(original)
    print('PASS: valid public provenance + 5 negative tampering cases, no native app/runtime execution')
