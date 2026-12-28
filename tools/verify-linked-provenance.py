"""Verify public provenance claims against pinned restored bytes and optional public source-map archives."""
import argparse,base64,gzip,hashlib,json,pathlib,struct,tarfile
ROOT=pathlib.Path(__file__).resolve().parents[1]
def sha(b):return hashlib.sha256(b).hexdigest()
def require(ok,msg):
    if not ok:raise ValueError(msg)
def font_versions(b):
    n=struct.unpack_from('>H',b,4)[0]
    for i in range(n):
        tag,_,off,size=struct.unpack_from('>4sIII',b,12+i*16)
        if tag!=b'name':continue
        table=b[off:off+size]
        _,count,start=struct.unpack_from('>HHH',table,0)
        versions=set()
        for j in range(count):
            platform,_,_,name,length,offset=struct.unpack_from('>HHHHHH',table,6+j*12)
            if name==5:
                text=table[start+offset:start+offset+length]
                versions.add(text.decode('utf-16-be' if platform in (0,3) else 'mac_roman'))
        return versions
    raise ValueError('TTF name table missing')
def check(vendor,ledger,*,source_cache=None,ocr_archive=None):
    # The vendor restore gate verifies exhaustive file-set and strong hashes;
    # these independent checks test relationships rather than just identity.
    for item in ledger['pdfWasm']:
        b=(vendor/item['path']).read_bytes()
        require(sha(b)==item['sha256'],'PDF WASM digest')
        blob=hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
        require(blob==item['gitBlob'],'PDF Git blob mismatch')
        if item['path'].endswith('/qcms_bg.wasm'):
            for marker in (b'/qcms-0.3.0/src/',b'/wasm-bindgen-0.2.126/src/',b'/rustc/8bab26f4f68e0e26f0bb7960be334d5b520ea452/library/'):
                require(marker in b,'qcms embedded source path mismatch')
    la=ledger['libarchive']
    core=(vendor/'libarchive-r49/bsdtar-core.js').read_bytes()
    worker=(ROOT/'prototype/rar-worker-r49.js').read_bytes()
    require(sha(core)==la['coreSha256']==la['workerFactorySha256'],'archive core digest')
    require(worker.split(b'\n',1)[1].startswith(core+b'\n;\n/* Local'),'archive factory differs from pinned upstream')
    manifest=json.loads((vendor/'libarchive-r49/manifest.json').read_text())
    provenance=json.loads((vendor/'libarchive-r49/provenance.json').read_text())
    subjects={x['name']:x['digest']['sha256'] for x in provenance['subject']}
    for n,expected in [('bsdtar-core.js',la['coreSha256']),('bsdtar-core.wasm',la['wasmSha256'])]:
        require(sha((vendor/'libarchive-r49'/n).read_bytes())==expected==manifest['files'][n]['sha256']==subjects[n],'archive subject mismatch: '+n)
    for n,key in [('manifest.json','manifestSha256'),('provenance.json','provenanceSha256'),('sbom.cdx.json','nestedSbomSha256')]:
        require(sha((vendor/'libarchive-r49'/n).read_bytes())==la[key],'archive metadata mismatch: '+n)
    for item in ledger['models']:
        b=(vendor/item['path']).read_bytes();model=gzip.decompress(b)
        require(sha(b)==item['sha256'] and sha(model)==item['uncompressedSha256'],'model digest')
        require(item['embeddedMarker'].encode() in model,'model lineage marker absent')
    for item in ledger['fontVersionFields']:
        b=(vendor/item['path']).read_bytes()
        require(sha(b)==item['sha256'] and font_versions(b)=={item['nameVersion']},'font identity/version mismatch')
    matches=0
    if source_cache and ocr_archive:
        # No package code is executed. Compare public source map contents to the
        # exact package archive member after checking the package integrity.
        ocr_lock=json.loads((ROOT/'docs/PUBLIC-VENDOR-LOCK.json').read_text())
        pkg=next(x for x in ocr_lock['components'] if x['name']=='tesseract.js')
        data=ocr_archive.read_bytes()
        require(base64.b64encode(hashlib.sha512(data).digest()).decode()==pkg['integrity'].removeprefix('sha512-'),'OCR archive integrity')
        with tarfile.open(ocr_archive) as t:
            for row in ledger['linked']:
                if row['status']!='VERIFIED_SOURCE_MAP_MATCH':continue
                path=source_cache/(row['name']+'.tgz');data=path.read_bytes()
                algo,expected=row['integrity'].split('-',1)
                require(base64.b64encode(hashlib.new(algo,data).digest()).decode()==expected,'source package integrity '+row['name'])
                with tarfile.open(path) as package:
                    for m in row['matches']:
                        raw=t.extractfile(m['map']).read()
                        require(sha(raw)==m['mapSha256'],'source map hash')
                        d=json.loads(raw);i=d['sources'].index(m['source'])
                        b=package.extractfile(m['member']).read()
                        require(b.decode('utf8')==d['sourcesContent'][i] and sha(b)==m['sha256'],'source map content mismatch')
                        matches+=1
    return {'pdfWasm':len(ledger['pdfWasm']),'models':len(ledger['models']),'fontVersions':len(ledger['fontVersionFields']),'archiveFactory':'PASS','sourceMapMatches':matches,'sourceMapStatus':'PASS' if source_cache and ocr_archive else 'NOT_RUN'}
def main():
    p=argparse.ArgumentParser();p.add_argument('--vendor',type=pathlib.Path,required=True);p.add_argument('--source-cache',type=pathlib.Path);p.add_argument('--ocr-archive',type=pathlib.Path);a=p.parse_args()
    if bool(a.source_cache)!=bool(a.ocr_archive):raise ValueError('Both optional source-cache and OCR archive required')
    ledger=json.loads((ROOT/'docs/PUBLIC-LINKED-PROVENANCE.json').read_text())
    print(json.dumps(check(a.vendor,ledger,source_cache=a.source_cache,ocr_archive=a.ocr_archive),indent=2))
if __name__=='__main__':main()
