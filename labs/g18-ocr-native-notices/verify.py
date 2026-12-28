#!/usr/bin/env python3
"""Public default OCR native source-declared notices, not linked closure."""
import pathlib,tarfile,hashlib,base64,json,sys,zipfile,re
here=pathlib.Path(__file__).resolve().parent;repo=here.parents[1];cache,out=map(pathlib.Path,sys.argv[1:3]);assert not out.exists()
sha=lambda b:hashlib.sha256(b).hexdigest()
def gitblob(b):return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
rows=json.loads((here/'notice-inputs.json').read_text());files={};evidence=[]
for row in rows:
    b=(cache/row['file']).read_bytes();assert gitblob(b)==row['gitBlob'];files['source-notices/'+row['file']]=b;evidence.append({**row,'sha256':sha(b),'bytes':len(b)})
for name,h in {'build-with-docker.sh':'2e0417bd858ba96270c65165646adeb254b191ef','build.sh':'bd0802250afacd8dd503c63286c80a231c8edb95','.gitmodules':'b499765bfe2cfdd732cbd637130ef575cd5e5d7c'}.items():
    b=(cache/('core-'+name)).read_bytes();assert gitblob(b)==h;files['core-source/'+name]=b
assert b'EM_VERSION=3.1.38' in files['core-source/build-with-docker.sh']
lock=json.loads((repo/'docs/PUBLIC-VENDOR-LOCK.json').read_text());archive=cache/'tesseract.js-core-6.0.0.tgz';b=archive.read_bytes();assert 'sha512-'+base64.b64encode(hashlib.sha512(b).digest()).decode()==next(x['integrity'] for x in lock['components'] if x['name']=='tesseract.js-core')
binaries=[]
with tarfile.open(archive) as t:
    for item in lock['files']:
        if item['component']!='tesseract.js-core@6.0.0':continue
        b=t.extractfile(item['sourceMember']).read();assert len(b)==item['size'] and sha(b)==item['sha256'];n=item['sourceMember']
        if n.endswith('/LICENSE'):files['core-distribution/LICENSE']=b
        if n.endswith('.wasm'):
            paths=sorted(set(x.decode() for x in re.findall(rb'/src/third_party/[A-Za-z0-9_.\-/]+\.(?:cpp|c|h)',b)))
            markers={label:marker in b for label,marker in [('libpng',b'libpng error:'),('libtiff',b'TIFFRead'),('zlib',b'unsupported zlib version'),('tesseract_source',b'/src/third_party/tesseract/src/')]}
            binaries.append({'name':n,'sha256':sha(b),'bytes':len(b),'embeddedSourcePaths':paths,'embeddedStringMarkers':markers})
assert len(binaries)==2
with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for name,b in sorted(files.items()):
        i=zipfile.ZipInfo(name,(1980,1,1,0,0,0));i.compress_type=zipfile.ZIP_DEFLATED;i.external_attr=0o100644<<16;z.writestr(i,b)
print(json.dumps({'scope':'default OCR core actual public binary hashes and source-declared native licenses; Emscripten tag source notices conservatively retained, not final linked closure','buildSourceRevision':'8135c61fadee753821cb6a9916e17e1309a6bbf7','emscriptenSourceCommit':'9eff02bc816c50ab0e3b70a3bd5b72a8dc2893a2','notices':evidence,'wasm':binaries,'packetSha256':sha(out.read_bytes()),'packetFiles':len(files),'packetBytes':out.stat().st_size,'packetMembers':{n:sha(b) for n,b in sorted(files.items())}},indent=2,sort_keys=True))
