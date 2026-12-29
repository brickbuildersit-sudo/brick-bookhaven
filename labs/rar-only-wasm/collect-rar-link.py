#!/usr/bin/env python3
"""Instrument exactly the known CMake final link; collect map member/source evidence, no new build."""
import argparse,collections,hashlib,json,pathlib,re,shlex,subprocess,sys
def require(x,msg):
    if not x: raise ValueError(msg)
def hashfile(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def command_hash(txt):return hashlib.sha256(json.dumps(shlex.split(txt),separators=(',',':')).encode()).hexdigest()
EXACT_FINAL_COMMAND='1aa0d7583dbadfc453b94cd461af82e88a4efc206c52c12cd3f2d6dcc1ca5188'

def instrument(link,out):
    # Old matrix final command is one simple generated line, no shell chaining.
    raw=link.read_bytes();txt=raw.decode('utf8')
    require(len(txt.splitlines())==1,'expected one generated target link line')
    require(command_hash(txt)==EXACT_FINAL_COMMAND,'final target command differs from both original observed builds')
    require(txt.startswith('/emsdk/upstream/emscripten/emcc -O3 '),'unexpected compiler invocation')
    require(txt.count(' -o ../bin/bsdtar.js ')==1 and txt.count('../libarchive/libarchive.a')==1,'unexpected bsdtar target/link library')
    require(' -Wl,--gc-sections ' in txt and '-sEXPORT_NAME=createLibarchiveCore' in txt,'unexpected original linker flags')
    require(not re.search(r'(?:^|\s)(-Map|--trace|-Wl,-Map|-Wl,--trace)',txt),'existing evidence flags')
    require(str(out)=='/out/result' or not str(out).startswith('/out/'),'unexpected mounted output')
    require(not re.search(r'[\s,;]',str(out)),'unsupported output path')
    flags=f'-Wl,-Map,{out}/bsdtar-link.map -Wl,--trace '
    generated=txt.replace('/emsdk/upstream/emscripten/emcc ','/emsdk/upstream/emscripten/emcc '+flags,1)
    require(generated.replace(flags,'',1).encode()==raw,'non-observational command mutation')
    (out/'original-link.txt').open('xb').write(raw)
    (out/'instrumented-link.txt').open('xb').write(generated.encode())
    link.write_text(generated,encoding='utf8')
    print('INSTRUMENTED FINAL TARGET ONLY; no compile here')
def cmd(*args):return subprocess.run(args,check=True,stdout=subprocess.PIPE).stdout
def collect(out,build,cache,source):
    path=out/'bsdtar-link.map';text=path.read_text()
    old=(out/'original-link.txt').read_text()
    instrumented=(out/'instrumented-link.txt').read_text()
    require(command_hash(old)==EXACT_FINAL_COMMAND,'saved original command drift')
    expected=shlex.split(old);new=shlex.split(instrumented)
    require(new[:1]+new[3:]==expected and new[1:3]==[f'-Wl,-Map,{out}/bsdtar-link.map','-Wl,--trace'],'new command not exact original plus two observational flags')
    lines=[x for x in (out/'link-commands.txt').read_text().splitlines() if x.startswith('/emsdk/upstream/emscripten/emcc ') and ' -o ../bin/bsdtar.js ' in x]
    require(len(lines)==1 and shlex.split(lines[0])==new,'actual final invocation differs from instrumented command')
    compile_rows=json.loads((build/'compile_commands.json').read_text())
    source_objects=collections.defaultdict(set)
    for row in compile_rows:
        p=pathlib.Path(row['file']).resolve()
        require(p.is_relative_to(source.resolve()),'non-libarchive source in compile_commands: '+str(p))
        args=shlex.split(row['command']) if 'command' in row else row['arguments']
        require(args.count('-o')==1,'compile row has no unique object output')
        member=pathlib.Path(args[args.index('-o')+1]).name
        source_objects[member].add(p)
    # Link map includes archive members built by Emscripten system_libs.py.
    # Names are candidate hints only; do not promote basename guesses to exact provenance.
    runtime_sources=collections.defaultdict(list)
    for p in pathlib.Path('/emsdk/upstream/emscripten/system/lib').rglob('*'):
        if p.is_file() and p.suffix in ('.c','.cpp','.cc','.S','.s'):
            runtime_sources[p.stem+'.o'].append(p)

    # Different lld versions can change map grammar. Fail closed instead of granting closure.
    groups=collections.defaultdict(set)
    for name,member in re.findall(r'([^\s()]+\.a)\(([^)\r\n]+)\)',text):
        groups[name].add(member)
    require(groups,'no archive member identities in map')
    require(any(pathlib.PurePath(n).name=='libarchive.a' for n in groups),'libarchive archive missing in map')
    require(not any(re.search(r'(^|/)lib(z|bz2|bzip2|zlib)\.a$',n,re.I) for n in groups),'unexpected codec archive')
    roots=[build.resolve(),cache.resolve()]
    archives=[];names=set()
    for name,members in sorted(groups.items()):
        q=pathlib.Path(name)
        candidates=[q] if q.is_absolute() else [build/'tar'/q,build/q]
        existing={x.resolve() for x in candidates if x.is_file()}
        require(len(existing)==1,'archive path missing/ambiguous: '+name)
        f=next(iter(existing))
        require(any(f.is_relative_to(root) for root in roots),'archive outside authorized clean build/cache: '+str(f))
        label=('BUILD/' if f.is_relative_to(roots[0]) else 'EM_CACHE/')+str(f.relative_to(roots[0] if f.is_relative_to(roots[0]) else roots[1]))
        inventory=cmd('llvm-ar','t',str(f)).decode().splitlines();counts=collections.Counter(inventory)
        require(all(counts[m]==1 for m in members),'missing/ambiguous archive member: '+name)
        extracted=[]
        for member in sorted(members):
            b=cmd('llvm-ar','p',str(f),member)
            e={'member':member,'sha256':hashlib.sha256(b).hexdigest(),'bytes':len(b)}
            if f.name=='libarchive.a':
                sources=source_objects[member]
                require(len(sources)==1,'not unique source for libarchive member '+member)
                p=next(iter(sources))
                e.update({'sourcePath':str(p.relative_to(source.resolve())),'sourceSHA256':hashfile(p),'sourceStatus':'EXACT_COMPILE_COMMAND'})
            else:
                candidates=runtime_sources.get(member,[])
                e['sourceCandidates']=[{'path':str(p.relative_to('/emsdk/upstream/emscripten')), 'sha256':hashfile(p)} for p in sorted(candidates)]
                e['sourceStatus']='INFERRED_BASENAME_CANDIDATE' if len(candidates)==1 else 'UNKNOWN_AMBIGUOUS_OR_GENERATED_SOURCE'
            extracted.append(e)
        # Store only inventory/hash and symbol listing (no actual object code).
        sym=cmd('llvm-nm','--print-file-name','--defined-only',str(f))
        symbolname=f'archive-symbols-{len(archives):03d}.txt'
        (out/symbolname).open('xb').write(sym)
        archives.append({'archive':label,'mapPath':name,'sha256':hashfile(f),'bytes':f.stat().st_size,'allMembers':inventory,'mapMembers':extracted,'symbolsFile':symbolname,'symbolsSHA256':hashlib.sha256(sym).hexdigest()})
        names.update(members)
        (out/'linked-members.partial.json').write_text(json.dumps({'status':'PARTIAL_DURING_COLLECTION','archives':archives},indent=2)+'\n')
    # Direct object labels: do not confuse them with archive member names.
    direct=sorted(set(re.findall(r'([^\s()]+\.o):\(',text)))
    # Compiler-generated temporary stubs may have been removed by emcc. Record as unknown.
    directrows=[]
    for name in direct:
        q=pathlib.Path(name);candidates=[q] if q.is_absolute() else [build/'tar'/q,build/q]
        exist={x.resolve() for x in candidates if x.is_file()}
        if len(exist)==1 and any(next(iter(exist)).is_relative_to(r) for r in roots):
            f=next(iter(exist));directrows.append({'mapPath':name,'sha256':hashfile(f),'bytes':f.stat().st_size,'status':'OBSERVED_FILE'})
        else:directrows.append({'mapPath':name,'status':'UNKNOWN_TEMP_OR_AMBIGUOUS_SOURCE'})
    report={'scope':'pre-wasm-opt lld map member identity; no full final reachability or license certification','mapSHA256':hashfile(path),'canonicalOriginalLinkCommandSHA256':EXACT_FINAL_COMMAND,'archives':archives,'mapMemberCount':sum(len(a['mapMembers']) for a in archives),'directObjects':directrows,'sourceMapping':'NEXT: map archive members to exact source tree and notices, ambiguous or generated unknown explicitly','weakness':'map is intermediate linker evidence; final actual payload hash must match both previous A/B'}
    (out/'linked-members.json').open('x').write(json.dumps(report,indent=2)+'\n')
    (out/'linked-members.partial.json').unlink()
    print('LINK MAP COLLECTED',len(archives),'archives;',report['mapMemberCount'],'members; SOURCE/LICENSE CLOSURE separate')
def main():
    p=argparse.ArgumentParser(description=__doc__);a=p.add_subparsers(dest='cmd',required=True)
    i=a.add_parser('instrument');i.add_argument('link',type=pathlib.Path);i.add_argument('out',type=pathlib.Path)
    c=a.add_parser('collect');[c.add_argument(n,type=pathlib.Path) for n in ('out','build','cache','source')]
    x=p.parse_args()
    if x.cmd=='instrument':instrument(x.link,x.out)
    else:collect(x.out,x.build,x.cache,x.source)
if __name__=='__main__':main()
