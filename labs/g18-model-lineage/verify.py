#!/usr/bin/env python3
"""Verify default OCR models' exact upstream distribution identity and compare integerization offline."""
import pathlib,tarfile,gzip,hashlib,base64,json,sys,subprocess
root=pathlib.Path(__file__).resolve().parents[2]
cache,out=map(pathlib.Path,sys.argv[1:3]);out.mkdir()
lock=json.loads((root/'docs/PUBLIC-VENDOR-LOCK.json').read_text())
ledger=json.loads((root/'docs/PUBLIC-LINKED-PROVENANCE.json').read_text())
sha=lambda b:hashlib.sha256(b).hexdigest()
def blob(b):return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
records=[]
commits={'eng':('730a6a59010b9440e38dd85f9fe6b6bf0637e6eb','176dc3220de7db34d3b3aecbfa42043a6038348b'),
'spa':('7cfdbef8c50d1f4c76581e98c5b1956cb349f979','18ceb5679049d25f9e5486a1571359829530e7e0')}
def run(argv):return subprocess.run([str(x) for x in argv],check=True,timeout=60,capture_output=True)
for lang,(distribution,source) in commits.items():
    archive=cache/(lang+'-1.0.0.tgz')
    expected=next(x['integrity'] for x in lock['components'] if x['name']=='@tesseract.js-data/'+lang)
    assert 'sha512-'+base64.b64encode(hashlib.sha512(archive.read_bytes()).digest()).decode()==expected
    with tarfile.open(archive) as t:
        compressed=t.extractfile('package/4.0.0_best_int/'+lang+'.traineddata.gz').read()
        package=json.load(t.extractfile('package/package.json'))
    model=next(x for x in ledger['models'] if x['path'].endswith('/'+lang+'.traineddata.gz'))
    default=gzip.decompress(compressed)
    assert sha(compressed)==model['sha256'] and sha(default)==model['uncompressedSha256'] and blob(compressed)==distribution
    assert model['embeddedMarker'].encode() in default
    rec={'language':lang,'distributionGitBlob':distribution,'gzipSha256':sha(compressed),'rawSha256':sha(default),
         'npmLicenseField':package['license'],'declaredSourceGitBlob':source}
    if '--convert' in sys.argv:
        original=cache/(lang+'-float.traineddata')
        assert blob(original.read_bytes())==source
        prefix=out/lang
        dp=out/(lang+'-default.traineddata');dp.write_bytes(default)
        lstm=out/(lang+'-float.lstm');rebuilt=out/(lang+'-rebuilt.traineddata')
        run(['combine_tessdata','-e',original,lstm])
        run(['lstmtraining','--stop_training','--convert_to_int','--continue_from',lstm,'--traineddata',original,'--model_output',rebuilt])
        rec.update({'rebuiltSha256':sha(rebuilt.read_bytes()),'equal':default==rebuilt.read_bytes(),'tool':run(['tesseract','--version']).stdout.decode().splitlines()[0],'components':[]})
        for label,p in [('default',dp),('rebuilt',rebuilt)]:
            d=out/(lang+'-'+label+'-components');d.mkdir()
            run(['combine_tessdata','-u',p,d/'model.'])
        a=out/(lang+'-default-components');b=out/(lang+'-rebuilt-components')
        for name in sorted(set(x.name for x in a.glob('model.*'))|set(x.name for x in b.glob('model.*'))):
            x=(a/name).read_bytes() if (a/name).exists() else None;y=(b/name).read_bytes() if (b/name).exists() else None
            rec['components'].append({'name':name,'defaultSha256':sha(x) if x is not None else None,'candidateSha256':sha(y) if y is not None else None,'equal':x==y})
    records.append(rec)
print(json.dumps({'scope':'pinned default eng/spa distribution and offline candidate, not upstream training reproduction','distributionCommit':'b86746569320a6103cea84cc2b8d9ee74f0f45d3','declaredFloatSubmodule':'e9f15884bc503cf905c8a1dbbc9cb14458152628','models':records},indent=2))
