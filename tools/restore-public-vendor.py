#!/usr/bin/env python3
"""Offline reconstruction from SHA-512-pinned public packages (no install scripts).
Restores only enumerated upstream runtime assets; lock verifies all output bytes.
"""
import argparse,base64,difflib,hashlib,json,pathlib,tarfile,subprocess
ROOT=pathlib.Path(__file__).resolve().parents[1]
LOCK=ROOT/'docs/PUBLIC-VENDOR-LOCK.json'
PACKAGES={
 'pdfjs-dist@6.5.438':('pdfjs-dist-6.5.438.tgz','vg8Pw1x+AFKy4AMDvhuWl5cOYV8d698UoEANoFFhc79hqXDnZQqnOXoxw3HG907WHOg1JYOvLhP756boddFxpA=='),
 'fflate@0.8.4':('fflate-0.8.4.tgz','31zLjOeUJqsPvFbeH42HtJbWsD1yuoqmx8qkBr34rC7FbWbN8R8wdFydoXLcT2zM+LjOdXZxUQ6e7lcub5vuoQ=='),
 'tesseract.js@6.0.1':('tesseract.js-6.0.1.tgz','/sPvMvrCtgxnNRCjbTYbr7BRu0yfWDsMZQ2a/T5aN/L1t8wUQN6tTWv6p6FwzpoEBA0jrN2UD2SX4QQFRdoDbA=='),
 'tesseract.js-core@6.0.0':('tesseract.js-core-6.0.0.tgz','1Qncm/9oKM7xgrQXZXNB+NRh19qiXGhxlrR8EwFbK5SaUbPZnS5OMtP/ghtqfd23hsr1ZvZbZjeuAGcMxd/ooA=='),
 '@tesseract.js-data/spa@1.0.0':('spa-1.0.0.tgz','9Ln+QKq/TNu4Hy4aOp5b4nXo9U0C6IqJMzNDpAJZe/fNtz6jXG9G/hQgR/Irxj+RGf0M7Xy1MNx1yl4wQUIfeg=='),
 '@tesseract.js-data/eng@1.0.0':('eng-1.0.0.tgz','mbTumm6KQPUHyzTPQaF3ObXYnx0SqqfV2nabqFVQBwD6Kl7PhGSLSzOlfFTWy0P3BjghaSKA2W9GB19Jk+ZcTg=='),
 '@wasm-zoo/libarchive@0.3.4':('libarchive-0.3.4.tgz','q4DkG3jdCgg7O0GHj8kbIpwwqOVdlhkQsBTB+F80sM5VuJYaOA+ArRkmjUiNp3iFnnhUWqfzTE/vZDCj0yshZA=='),
 'page-flip@2.0.7':('page-flip-2.0.7.tgz','96lQFUUz7r/LZzEUZJ3yBIMEKU9+m8HMFDzTvTdD6P7Ag/wXINjp9n0W7b4wanwnDbQETo4uNUoL3zMqpFxwGA=='),
}
def digest(v):return hashlib.sha256(v).hexdigest()
def tracked_bytes(path):
    # Compare the immutable tracked blob, independent of checkout CRLF settings.
    return subprocess.check_output(['git','show','HEAD:'+path],cwd=ROOT)
def get_package(cache,key):
    file,integrity=PACKAGES[key];path=cache/file
    if base64.b64encode(hashlib.sha512(path.read_bytes()).digest()).decode()!=integrity:raise ValueError('Archive hash mismatch: '+key)
    return tarfile.open(path,'r:gz')
def safe_file(t,name):
    matches=[m for m in t.getmembers() if m.name==name]
    if len(matches)!=1 or not matches[0].isfile():raise ValueError('Unsafe or ambiguous archive member: '+name)
    return t.extractfile(matches[0]).read()
def restore(cache, out, patch, components=tuple(PACKAGES)):
    if out.exists():raise ValueError('Output directory must not exist')
    out.mkdir(parents=True)
    files=[];metadata=[]
    def put(key,source,path,data):
        target=out/path
        if target.exists() or target.is_symlink():raise ValueError('duplicate output: '+path)
        target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(data)
        files.append({'path':path,'component':key,'sourceMember':source,'size':len(data),'sha256':digest(data)})
    for key in components:
        with get_package(cache,key) as t:
            package=json.loads(safe_file(t,'package/package.json'))
            metadata.append({'name':package['name'],'version':package['version'],'license':package['license'],'archive':PACKAGES[key][0],'integrity':'sha512-'+PACKAGES[key][1]})
            def add(source,dest):put(key,source,dest,safe_file(t,source))
            if key.startswith('pdfjs-dist'):
                for f in ('pdf.min.mjs','pdf.worker.min.mjs'):add('package/legacy/build/'+f,'pdfjs/'+f)
                add('package/LICENSE','pdfjs/LICENSE')
                for m in t.getmembers():
                    if m.isfile() and m.name.startswith(('package/cmaps/','package/standard_fonts/','package/iccs/','package/wasm/')):
                        rel=m.name.removeprefix('package/')
                        if any(x in ('','.','..') for x in rel.split('/')):raise ValueError('unsafe path')
                        add(m.name,'pdfjs/'+rel)
            elif key.startswith('fflate'):
                add('package/esm/browser.js','fflate/index.mjs');add('package/LICENSE','fflate/LICENSE')
            elif key.startswith('tesseract.js@'):
                for a,b in [('dist/tesseract.esm.min.js','tesseract.esm.min.js'),('dist/worker.min.js','worker.min.js'),('LICENSE.md','LICENSE-TESSERACT-JS.md'),('dist/worker.min.js.LICENSE.txt','LICENSE-WORKER.txt'),('dist/tesseract.min.js.LICENSE.txt','LICENSE-DIST.txt')]:add('package/'+a,'ocr/'+b)
            elif key.startswith('tesseract.js-core'):
                add('package/LICENSE','ocr/LICENSE-CORE.txt')
                for core in ('tesseract-core-lstm','tesseract-core-simd-lstm'):
                    for suffix in ('.wasm','.wasm.js'):add('package/'+core+suffix,'ocr/'+core+suffix)
            elif key.startswith('@tesseract.js-data/'):
                lang=package['name'].split('/')[-1];add('package/4.0.0_best_int/'+lang+'.traineddata.gz','ocr/models/'+lang+'.traineddata.gz')
            elif key.startswith('@wasm-zoo/'):
                for f in ('bsdtar-core.js','bsdtar-core.wasm','LICENSE','LICENSE.wasm-zoo.txt','BUILDINFO.txt','manifest.json','features.json','sbom.cdx.json','provenance.json'):
                    add('package/'+f,'libarchive-r49/'+f)
                for m in t.getmembers():
                    if m.isfile() and m.name.startswith('package/LICENSES/'):
                        rel=m.name.removeprefix('package/')
                        if any(x in ('','.','..') for x in rel.split('/')):raise ValueError('unsafe path')
                        add(m.name,'libarchive-r49/'+rel)
            elif key.startswith('page-flip'):
                source='package/dist/js/page-flip.module.js';data=safe_file(t,source)
                if digest(data)!=patch['upstreamSha256']:raise ValueError('PageFlip upstream mismatch')
                for op in reversed(patch['operations']):
                    i,j=op['start'],op['end'];data=data[:i]+base64.b64decode(op['replacement'])+data[j:]
                if digest(data)!=patch['adaptedSha256'] or data!=tracked_bytes('prototype/vendor/page-flip/page-flip.mjs'):raise ValueError('PageFlip reconstruction mismatch')
                put(key,source+' + BookHaven adapter', 'page-flip/page-flip.mjs',data);add('package/LICENSE','page-flip/LICENSE')
    if 'tesseract.js@6.0.1' in components:
        put('BookHaven','docs/third-party/TESSERACT-NOTICE.md','ocr/NOTICE.md',tracked_bytes('docs/third-party/TESSERACT-NOTICE.md'))
    return {'schema':1,'scope':'Public reconstructed vendor tree only; excludes private art/fonts/audio and official APK; not complete CVE coverage','components':metadata,'pageFlipPatch':patch,'files':sorted(files,key=lambda x:x['path'])}
def verify_tree(root, manifest):
    expected={x['path']:x for x in manifest['files']}
    if len(expected)!=len(manifest['files']):raise ValueError('Duplicate manifest path')
    actual={}
    for p in root.rglob('*'):
        if p.is_symlink():raise ValueError('Unexpected vendor symlink')
        if p.is_file():actual[p.relative_to(root).as_posix()]=p
    if set(actual)!=set(expected):raise ValueError('Public vendor inventory differs')
    for key,p in actual.items():
        if p.stat().st_size!=expected[key]['size'] or digest(p.read_bytes())!=expected[key]['sha256']:raise ValueError('Public vendor file mismatch: '+key)
    return len(actual)
def main():
    p=argparse.ArgumentParser();p.add_argument('--cache',type=pathlib.Path,required=True);p.add_argument('--out',type=pathlib.Path,required=True)
    p.add_argument('--component',choices=['fflate@0.8.4'],help='Restore only the exact locked public EPUB browser-test dependency');a=p.parse_args()
    lock=json.loads(LOCK.read_text());components=(a.component,) if a.component else tuple(PACKAGES)
    expected=lock
    if a.component:
        name,version=a.component.rsplit('@',1)
        expected={**lock,'components':[c for c in lock['components'] if (c['name'],c['version'])==(name,version)],'files':[f for f in lock['files'] if f['component']==a.component]}
        if len(expected['components'])!=1 or len(expected['files'])!=2:raise ValueError('Incomplete pinned test dependency inventory')
    actual=restore(a.cache,a.out,lock['pageFlipPatch'],components)
    if actual!=expected:raise ValueError('Reconstructed inventory differs from pinned lock')
    print(f'PASS: {verify_tree(a.out,expected)} pinned public vendor files; not complete release SBOM/CVE gate')
if __name__=='__main__':main()
