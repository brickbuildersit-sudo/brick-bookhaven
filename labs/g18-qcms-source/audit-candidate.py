#!/usr/bin/env python3
"""Audit exact qcms candidate A/B map, lock, actual ICC results and source notices.
No generated WASM/JS or runtime replacement; output is evidence only.
"""
import argparse,collections,hashlib,json,pathlib,re,tarfile,tomllib,zipfile
EVIDENCE='0417eefffc5d64eee29a4001cff0898a4a306cd9f3fbeb44c68518fc429953b4'
LOCK='2035090f115e3d689f3ca652681bda87cf8a77b1a7949cdbe159aaf829ffcba7'
WASM='947cb927e63cc0e67ca74249fc5839b1fdf8fbd4a4f601c4bffd9fa5bfd46622'
BASE='663d86126d5f5fcb1c61490f94353e2a8375660b8c5498ab3ebab5a34b08800e'
NORMAL='c1e455a180bc345d6c0bb124ed86c9e20808a661da1e15a53d561da3340b8474'
WRAPPER='c0ca3cb21a8411009138e51992553de26c8df22ee10392e189d5dc9d91e3b27c'
RUST_PACKET='be69db7e43b1be83bf6f680d9bfb640c079d00fd839f1fbc70df688506bf8256'
RUST_LICENSES={'COPYRIGHT':'172020dbfd5b53a226dfde77616190a48dcff519b0bc0e6deb91a8450782c4af','LICENSE-APACHE':'62c7a1e35f56406896d7aa7ca52d0cc0d272ac022b5d2796e7d6905db8a3636a','LICENSE-MIT':'b71bd43a069ca0641a9ecfe585ca7b3c53b5cc1608f8b68321168698e28b5ea1'}
ARCHIVES={'qcms':1,'wasm_bindgen':1,'panic_abort':1,'std':1,'dlmalloc':1,'alloc':1,'core':1,'compiler_builtins':5}
RUNTIME_CRATES={'qcms','wasm-bindgen','cfg-if','once_cell','wasm-bindgen-shared'}
MARKER=re.compile(rb'copyright|spdx-license|licensed? under|all rights reserved|public domain|redistribution and use|permission is hereby granted',re.I)
COMMENTS=re.compile(rb'/\*.*?\*/|(?m:(?:^[ \t]*//[^\r\n]*(?:\r?\n|$))+)',re.S)
def sha(b):return hashlib.sha256(b).hexdigest()
def require(v,m):
    if not v:raise ValueError(m)
def enc(v):return (json.dumps(v,sort_keys=True,separators=(',',':'))+'\n').encode()
def extract_evidence(path):
    require(sha(path.read_bytes())==EVIDENCE,'evidence packet identity')
    with zipfile.ZipFile(path) as z:
        names=z.namelist();require(len(names)==len(set(names)) and z.testzip() is None,'ZIP integrity');data={n:z.read(n) for n in names}
    pins={n:h for h,n in (l.split('  ',1) for l in data.pop('sha256.txt').decode().splitlines())};require(set(pins)==set(data) and all(sha(data[n])==h for n,h in pins.items()),'evidence manifest');return data,pins

def audit(evidence,lockfile,cache,pdf_vendor):
    data,digests=extract_evidence(evidence);lock=lockfile.read_bytes();require(sha(lock)==LOCK,'lock checksum');rows=tomllib.loads(lock.decode())['package'];require(len(rows)==14,'lock count')
    maps=[data[f'{slot}/out/raw-link.map'].replace(f'/qcms-lab/{slot}/'.encode(),b'/qcms-lab/SLOT/') for slot in ('a','b')];require(maps[0]==maps[1] and sha(maps[0])==NORMAL,'normalized map mismatch');text=maps[0].decode();archives=collections.defaultdict(set)
    for arc,member in re.findall(r'([^\s()]+\.rlib)\(([^)\r\n]+)\)',text):archives[arc].add(member)
    found={pathlib.PurePosixPath(k).name[3:].split('-',1)[0]:len(v) for k,v in archives.items()};require(found==ARCHIVES and len(archives)==len(ARCHIVES),'actual archive inventory')
    direct=sorted(set(re.findall(r'([^\s()]+\.o):\(',text)));require(len(direct)==2 and all('qcms_pdf_js' in n for n in direct),'direct wrapper object inventory')
    meta=[json.loads(data[f'{slot}/out/cargo-metadata.json']) for slot in ('a','b')];expected={(p['name'],p['version']) for p in rows};require(all({(p['name'],p['version']) for p in m['packages']}==expected for m in meta),'locked actual metadata')
    qa=json.loads(data['icc-report.json']);a,b=qa['results'];require(a['wasmSHA256']==BASE and b['wasmSHA256']==WASM and a['rows']==b['rows'] and len(a['rows'])==6 and a['rows'][3]['sha']!=a['rows'][5]['sha'] and a['rows'][4]['sha']==a['rows'][5]['sha'] and len(a['requests'])==len(b['requests'])==5,'actual ICC oracle')
    input_inventory=json.loads(data['prepared/input-inventory.json']);by_name={p['name']:p for p in input_inventory['registryPackages']};require(len(by_name)==13,'actual registry inventory');files={};source_notices={};refs=collections.defaultdict(list);components=[];build=[]
    for row in rows:
        if 'source' not in row:continue
        n,v=row['name'],row['version'];prefix=f'{n}-{v}';path=cache/(prefix+'.crate');require(sha(path.read_bytes())==row['checksum']==by_name[n]['packageSHA256'],'actual crate bytes '+n);license_files={}
        with tarfile.open(path) as t:
            for item in t:
                if not item.isfile():continue
                require(item.name.startswith(prefix+'/') and '..' not in item.name.split('/'),'crate member path');rel=item.name[len(prefix)+1:]
                if pathlib.PurePosixPath(rel).name.lower().startswith(('license','copying','copyright','notice')):
                    raw=t.extractfile(item).read();license_files[rel]=sha(raw);files['crate-licenses/'+item.name]=raw
                if rel.endswith('.rs') and item.size<=4*1024*1024:
                    raw=t.extractfile(item).read()
                    for m in COMMENTS.finditer(raw):
                        notice=m.group()
                        if MARKER.search(notice):h=sha(notice);source_notices[h]=notice;refs[h].append(item.name)
        require(license_files==by_name[n]['licenseFiles'],'actual license inventory '+n)
        ref=f'pkg:cargo/{n}@{v}';c={'type':'library','bom-ref':ref,'name':n,'version':v,'purl':ref,'hashes':[{'alg':'SHA-256','content':row['checksum']}],'licenses':[{'expression':by_name[n]['license']}],'properties':[{'name':'bookhaven:hash-scope','value':'exact registry source archive; not linked object bytes'},{'name':'bookhaven:source-status','value':'observed pre-bindgen map archive' if n in ('qcms','wasm-bindgen') else 'locked conservative runtime dependency; separate map archive not observed LTO' if n in RUNTIME_CRATES else 'locked build-time dependency'}]};build.append(c)
        if n in RUNTIME_CRATES:components.append(c)
    # qcms crate declares MIT but no top-level LICENSE; exact PDF.js public notice from same pinned source version retained.
    for n,h in {'LICENSE_QCMS':'36d847ae882f6574ebc72f56a4f354e4f104fde4a584373496482e97d52d31bc','LICENSE_PDFJS_QCMS':'508a77d2e7b51d98adeed32648ad124b7b30241a8e70b2e72c99f92d8e5874d1'}.items():
        raw=(pdf_vendor/'wasm'/n).read_bytes();require(sha(raw)==h,'PDF.js notice identity');files['pdfjs/'+n]=raw
    wrapper=cache/'pdfjs-qcms-wrapper-2ae4ee7.tar.gz';require(sha(wrapper.read_bytes())==WRAPPER,'wrapper source');
    with tarfile.open(wrapper) as t:
        raw=t.extractfile('pdf.js.qcms-2ae4ee72334782928210ba4050e3e77d9b2d35be/LICENSE').read();require(sha(raw)=='508a77d2e7b51d98adeed32648ad124b7b30241a8e70b2e72c99f92d8e5874d1','wrapper license');files['wrapper/LICENSE']=raw
    for n,h in RUST_LICENSES.items():raw=(cache/('rust-'+n)).read_bytes();require(sha(raw)==h,'Rust license identity');files['rust/'+n]=raw
    runtime_pack=(cache/'notice-a.zip').read_bytes();require(sha(runtime_pack)==RUST_PACKET,'Rust runtime notice packet');files['rust/RUST-RUNTIME-NOTICES.zip']=runtime_pack
    for name,version,license in [('panic_abort','1.97.1','MIT OR Apache-2.0'),('std','1.97.1','MIT OR Apache-2.0'),('alloc','1.97.1','MIT OR Apache-2.0'),('core','1.97.1','MIT OR Apache-2.0'),('dlmalloc','0.2.13','MIT OR Apache-2.0'),('compiler_builtins','0.1.160','MIT AND Apache-2.0 WITH LLVM-exception AND (MIT OR Apache-2.0)')]:
        components.append({'type':'library','bom-ref':'bookhaven:rust-runtime:'+name,'name':name,'version':version,'licenses':[{'expression':license}],'properties':[{'name':'bookhaven:provenance-status','value':'observed actual Rust pre-bindgen archive; version from exact pinned Rust source lock; target std release archive checksum verified'}]})
    build.extend([{'type':'application','bom-ref':'bookhaven:rustc','name':'rustc','version':'1.97.1','properties':[{'name':'bookhaven:source-commit','value':'8bab26f4f68e0e26f0bb7960be334d5b520ea452'}]},{'type':'application','bom-ref':'bookhaven:wasm-bindgen-cli','name':'wasm-bindgen-cli','version':'0.2.126','hashes':[{'alg':'SHA-256','content':'064948d58e2d6c0a745216477a639ba696216d6309aaa902939d1b865b1d869d'}],'properties':[{'name':'bookhaven:hash-scope','value':'official prebuilt tool release tarball'}]}])
    def sbom(scope,cs):
        root='bookhaven:qcms-'+scope;refs={c['bom-ref'] for c in cs}
        packages={p['id']:p for p in meta[0]['packages']};root_id=meta[0]['resolve']['root'];require(packages[root_id]['name']=='qcms_pdf_js','Cargo root')
        def ref(id):
            p=packages[id];return root if id==root_id else f"pkg:cargo/{p['name']}@{p['version']}"
        edges={}
        for n in meta[0]['resolve']['nodes']:
            owner=ref(n['id'])
            if owner!=root and owner not in refs:continue
            targets=set()
            for d in n['deps']:
                target=ref(d['pkg'])
                if target in refs and (scope=='build' or any(k['kind'] is None for k in d['dep_kinds'])):targets.add(target)
            edges[owner]=targets
        require(root in edges,'missing actual Cargo root graph')
        # Observed runtime std archive membership and two pinned build tools are
        # represented as candidate-root dependencies, not invented inter-archive call edges.
        edges[root].update(ref for ref in refs if ref.startswith('bookhaven:'))
        require(all(v<=refs for v in edges.values()),'SBOM dangling refs')
        dependencies=[{'ref':k,'dependsOn':sorted(v)} for k,v in sorted(edges.items())]
        return {'bomFormat':'CycloneDX','specVersion':'1.5','version':1,'metadata':{'component':{'type':'application','bom-ref':root,'name':'BookHaven qcms '+scope+' candidate'},'properties':[{'name':'bookhaven:coverage','value':'actual locked Cargo graph, observed runtime archives and pinned build tools; runtime graph conservatively includes normal dependencies, not exact reachability; not whole BookHaven'}]},'components':cs,'dependencies':dependencies}
    # Build and runtime scopes deliberately separate; actual Cargo graph plus observed archive membership.
    files['RUNTIME-SBOM.cdx.json']=enc(sbom('runtime',components));files['BUILD-SBOM.cdx.json']=enc(sbom('build',build));files['SOURCE-NOTICES.txt']=b'\n'.join(('\n--- SHA256 '+h+'\nPaths: '+', '.join(sorted(set(refs[h])))+'\n').encode()+source_notices[h]+b'\n' for h in sorted(source_notices))
    summary={'schema':1,'run':52429050176,'job':162183669947,'head':'c6e3257048541afa3b2b4e587781139f67257644','evidenceSHA256':EVIDENCE,'evidenceMembers':digests,'candidateWasmSHA256':WASM,'candidateWasmBytes':116374,'baselineWasmBytes':96589,'normalizedLinkMapSHA256':NORMAL,'archives':{k:sorted(v) for k,v in sorted(archives.items())},'directObjects':direct,'lockedPackages':sorted(expected),'sourceNoticeBlocks':len(source_notices),'sourceNoticeScope':'exact 13 public registry archives, original license files, conservative Rust source comment blocks; source-to-object mapping LTO-limited','actualIccReport':qa,'runtimeComponents':len(components),'buildComponents':len(build),'limitations':'no historical build identity; standalone stage only, compiler map before bindgen, LTO may inline/eliminate dependencies; not complete BookHaven distribution or legal/CVE safety certification'}
    files['AUDIT.json']=enc(summary);files['sha256.txt']=''.join(sha(b)+'  '+n+'\n' for n,b in sorted(files.items())).encode();return files,summary
if __name__=='__main__':
    p=argparse.ArgumentParser();[p.add_argument(n,type=pathlib.Path) for n in ('evidence','lock','cache','pdf_vendor','out')];a=p.parse_args();files,summary=audit(a.evidence,a.lock,a.cache,a.pdf_vendor)
    with zipfile.ZipFile(a.out,'x',compression=zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for n,b in sorted(files.items()):i=zipfile.ZipInfo(n,(2000,1,1,0,0,0));i.create_system=3;i.external_attr=0o100644<<16;i.compress_type=zipfile.ZIP_DEFLATED;z.writestr(i,b)
    print('PASS qcms audit/notice/SBOM',summary['sourceNoticeBlocks'],'notices',summary['runtimeComponents'],'runtime',summary['buildComponents'],'build; packet',sha(a.out.read_bytes()),a.out.stat().st_size)
