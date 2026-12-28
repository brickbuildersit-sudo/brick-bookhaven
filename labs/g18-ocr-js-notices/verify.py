#!/usr/bin/env python3
"""Exact default OCR JS source-map and notice inventory; no execution of archives."""
import pathlib,tarfile,hashlib,base64,json,sys,zipfile,re
root=pathlib.Path(__file__).resolve().parents[2]
cache,out=map(pathlib.Path,sys.argv[1:3]);assert not out.exists()
ledger=json.loads((root/'docs/PUBLIC-LINKED-PROVENANCE.json').read_text());lock=json.loads((root/'docs/PUBLIC-VENDOR-LOCK.json').read_text())
sha=lambda b:hashlib.sha256(b).hexdigest()
def verify(p,integrity):
    b=p.read_bytes();assert integrity=='sha512-'+base64.b64encode(hashlib.sha512(b).digest()).decode(),p.name
    return b
ocr=cache/'tesseract.js.tgz';verify(ocr,next(x['integrity'] for x in lock['components'] if x['name']=='tesseract.js'))
files={};report=[];matches=0
with tarfile.open(ocr) as src:
    for m in src.getmembers():
        if m.isfile() and ('LICENSE' in m.name.split('/')[-1].upper() or 'NOTICE' in m.name.split('/')[-1].upper()):files['tesseract.js/'+m.name.removeprefix('package/')]=src.extractfile(m).read()
    for row in ledger['linked']:
        if not row.get('npm'):continue
        name=row['name'];p=cache/(name+'.tgz');verify(p,row['integrity']);notices=[];sources=[]
        with tarfile.open(p) as dep:
            for m in dep.getmembers():
                if not m.isfile():continue
                base=m.name.split('/')[-1];label=base.lower()
                if re.fullmatch(r'(?:licen[cs]e|copying|notice|copyright)(?:[._-].*)?',label) or label=='package.json' or label.startswith('readme'):
                    assert m.name.startswith('package/') and '..' not in m.name.split('/');b=dep.extractfile(m).read();assert len(b)<512*1024
                    dest=name+'/'+m.name.removeprefix('package/');files[dest]=b
                    if re.match(r'licen[cs]e|copying|notice|copyright',label):notices.append(dest)
            for item in row['matches']:
                raw=src.extractfile(item['map']).read();assert sha(raw)==item['mapSha256'];d=json.loads(raw);i=d['sources'].index(item['source']);b=dep.extractfile(item['member']).read();assert b.decode('utf8')==d['sourcesContent'][i] and sha(b)==item['sha256'];matches+=1
                dest=name+'/'+item['member'].removeprefix('package/');files[dest]=b;sources.append(dest)
        report.append({'name':name,'version':row['version'],'integrity':row['integrity'],'declaredLicense':row['license'],'noticeFiles':sorted(set(notices)),'matchedSources':sorted(set(sources)),'standaloneNoticePresent':bool(notices)})
assert matches==12 and len(report)==9
with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
    for name,b in sorted(files.items()):
        assert '..' not in name.split('/');i=zipfile.ZipInfo(name,(1980,1,1,0,0,0));i.compress_type=zipfile.ZIP_DEFLATED;i.external_attr=0o100644<<16;z.writestr(i,b)
if len(sys.argv)==4:
    supplement=pathlib.Path(sys.argv[3]);assert not supplement.exists()
    parts=[b'Tesseract.js 6.0.1 linked JavaScript source-map dependencies\nExact package-license texts from the pinned public archives; attribution supplement only.\nNative WASM codecs and complete release obligations are separate.\n']
    for row in report:
        for path in row['noticeFiles']:
            parts.extend([f"\n===== {row['name']}@{row['version']} : {path} =====\n".encode(),files[path],b'\n'])
    supplement.write_bytes(b''.join(parts[:-1]))
print(json.dumps({'scope':'default Tesseract.js JavaScript source-map verified dependencies; not linked WASM codecs or all runtime notices','sourceMapMatches':matches,'components':report,'noticePacketSha256':sha(out.read_bytes()),'noticePacketFiles':len(files),'noticePacketBytes':out.stat().st_size,'packetMembers':{n:sha(b) for n,b in sorted(files.items())}},indent=2,sort_keys=True))
