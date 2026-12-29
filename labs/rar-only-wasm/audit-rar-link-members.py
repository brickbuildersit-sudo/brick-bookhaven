#!/usr/bin/env python3
"""Audit exact RAR A/B-equivalent linker evidence against source/notice ledger.
Recipe-constrained attribution is not an independent source-to-object rebuild.
"""
import argparse,collections,hashlib,json,pathlib,zipfile
HASHES={'linked-members.json':'2155bab089f0491c22ee3c8c941a705096f750e5f9e1ab2006889798a5817288','bsdtar-link.map':'fe8dcc175d0d824e62c62fbd964f785168b0b17cac7b847ab79796be90fb1747','compile_commands.json':'45a4743a91559bb32671764169e32fbab6b7ea1157b274a0c00b8e642fdfa7dd','original-link.txt':'dba85ce503633e32b6d4729b312fbf7542fbff37c20e62a114df4d21b548691a','instrumented-link.txt':'c3c45f1e062aa377e22b60df5004b7ac37126cd57410c59f34729a2203956e80','sha256.txt':'d218f27365c2f4a682c65e1bd52f2d6a98ddf99d5150c06cc73e1bede3282b82'}
SYSTEM='d2ba7462cdea088a3ae20175fa23ee5bd58eb53a079ea75b2a02d2489d021896'
NOTICES='3f01129d73c3acbe843111a49c342c533761bd6a948a5ddcfdcb43d2806507c7'
PAYLOAD={'bsdtar-core.js':'755498b696656bd95b2365c1747abdc9dbb8225b2ee8715fb51e5a9d2abb50d8','bsdtar-core.wasm':'efda416e35a3238698188806879ea22fb9978d28bdd5d712804a34abb8272ab8','LICENSE':'30e556b3959e3985d66efefec5eaac51d4995053caa1d3cffe6eb916f146f229'}
OVERRIDES={'kill.o':'kill.c','mktime.o':'mktime.c','pthread_sigmask.o':'pthread_sigmask.c','raise.o':'raise.c','sigaction.o':'sigaction.c'}
EXIT_PATH='system/lib/libc/musl/src/exit/_Exit.c'
EXIT_SHA='7a3f141fb48d3e8dec67380d7da86eac0b97cd224ec7c060d6fe15b161b4d4c9'

def require(v,msg):
    if not v:raise ValueError(msg)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def source_for(archive,member):
    candidates=member['sourceCandidates'];name=member['member']
    if archive=='libc.a':
        if name=='_Exit__1.o':
            require(not candidates,'unexpected exit candidates')
            return {'path':EXIT_PATH,'sha256':EXIT_SHA,'sourceStatus':'UPSTREAM_RECIPE_CASE_SUFFIX_INFERRED'}
        if name in OVERRIDES:valid=[c for c in candidates if c['path']=='system/lib/libc/'+OVERRIDES[name]]
        else:valid=[c for c in candidates if c['path'].startswith(('system/lib/libc/musl/','system/lib/libc/','system/lib/pthread/')) and not c['path'].startswith('system/lib/llvm-libc/')]
    elif archive=='libdlmalloc.a':valid=[c for c in candidates if c['path'] in ('system/lib/dlmalloc.c','system/lib/libc/sbrk.c')]
    elif archive=='libclang_rt.builtins.a':valid=[c for c in candidates if c['path'].startswith('system/lib/compiler-rt/')]
    elif archive=='libstubs.a':valid=[c for c in candidates if c['path'] in ('system/lib/libc/emscripten_libc_stubs.c','system/lib/libc/emscripten_syscall_stubs.c')]
    else:raise ValueError('unexpected archive '+archive)
    require(len(valid)==1,'ambiguous archive-constrained source '+archive+' '+name)
    return {**valid[0],'sourceStatus':'RECIPE_CONSTRAINED_INFERRED'}
def audit(root,system,notices,exit_source):
    for name,digest in HASHES.items():require(sha(root/name)==digest,'changed evidence '+name)
    require(sha(system)==SYSTEM,'changed compiler source recipe')
    require(sha(exit_source)==EXIT_SHA,'changed public exit source')
    require(sha(notices)==NOTICES,'changed source-notice packet')
    s=system.read_text(encoding='utf8');require("class libc(MuslInternalLibrary" in s and 'class libmalloc(MTLibrary)' in s and "class libstubs(DebugLibrary)" in s and "f'{object_basename}__{object_uuid}.o'" in s,'source recipe identity')
    with zipfile.ZipFile(notices) as z:ledger=json.loads(z.read('NOTICE-LEDGER.json'))
    by_source={x['path']:x for x in ledger['files'] if x['compiledTranslationUnit']}
    require(len(by_source)==137,'notice compile unit count')
    actual=json.loads((root/'linked-members.json').read_bytes());require(actual['mapMemberCount']==307,'linked object count')
    prior=dict((line.split()[1],line.split()[0]) for line in (root/'sha256.txt').read_text().splitlines());require(all(prior.get(k)==v for k,v in PAYLOAD.items()),'payload mismatch')
    result=[];stats=collections.Counter()
    for a in actual['archives']:
        archive=pathlib.PurePosixPath(a['archive']).name;rows=[]
        for m in a['mapMembers']:
            if archive=='libarchive.a':
                n=by_source[m['sourcePath']];require(n['sourceSha256']==m['sourceSHA256'],'linked source-notice mismatch')
                source={'path':m['sourcePath'],'sha256':m['sourceSHA256'],'sourceStatus':'EXACT_COMPILE_COMMAND_NOTICE_MATCH','noticeBlocks':n['noticeBlockSha256']}
            else:source=source_for(archive,m)
            rows.append({'member':m['member'],'objectSHA256':m['sha256'],'bytes':m['bytes'],'source':source});stats[source['sourceStatus']]+=1
        result.append({'archive':a['archive'],'sha256':a['sha256'],'members':rows})
    require(len(result)==5 and sum(stats.values())==307,'archive/member count')
    compile_rows=json.loads((root/'compile_commands.json').read_bytes());require(len(compile_rows)==137,'compile command count')
    direct=[]
    for obj in actual['directObjects']:
        matching=[r for r in compile_rows if r['output']=='tar/'+obj['mapPath']]
        require(len(matching)==1 and obj['status']=='OBSERVED_FILE','direct object ambiguous')
        path=matching[0]['file'].split('/libarchive-3.8.12/',1)[1];n=by_source[path]
        direct.append({**obj,'sourcePath':path,'sourceSHA256':n['sourceSha256'],'noticeBlocks':n['noticeBlockSha256'],'sourceStatus':'EXACT_COMPILE_COMMAND_PRIOR_PINNED_SOURCE_NOTICE'})
    require(len(direct)==11,'direct object count')
    return {'schema':1,'ci':{'run':52424597407,'job':162168813268,'head':'4316494aa431890531a0932229ac32f2104fe68d','elapsedSeconds':485},'payloadExactAB':PAYLOAD,'evidenceSHA256':HASHES,'compilerSourceSHA256':SYSTEM,'noticePacketSHA256':NOTICES,'archiveSourceStatusCounts':dict(stats),'archives':result,'directObjects':direct,'scope':'pre-wasm-opt map member identity and recipe-constrained attribution; source hash from exact container candidates except _Exit upstream case-suffix; no independent compiler-object equality for runtime members; no assertion optimized final call reachability or legal clearance'}
if __name__=='__main__':
    p=argparse.ArgumentParser();[p.add_argument(n,type=pathlib.Path) for n in ('evidence','system_recipe','notices','exit_source','out')];a=p.parse_args();r=audit(a.evidence,a.system_recipe,a.notices,a.exit_source);a.out.open('x',encoding='utf8').write(json.dumps(r,sort_keys=True,separators=(',',':'))+'\n');print('PASS',r['archiveSourceStatusCounts'],'direct',len(r['directObjects']))
