#!/usr/bin/env python3
"""Explicit offline QA vendor profile omitting two pinned scripting artifacts, never retail."""
import argparse, hashlib, importlib.util, json, pathlib, shutil
ROOT=pathlib.Path(__file__).resolve().parents[2]
spec=importlib.util.spec_from_file_location('restore_public_vendor',ROOT/'tools/restore-public-vendor.py')
restore=importlib.util.module_from_spec(spec);spec.loader.exec_module(restore)
OMIT={'pdfjs/wasm/quickjs-eval.js','pdfjs/wasm/quickjs-eval.wasm'}
def canonical(value):
    return (json.dumps(value,sort_keys=True,indent=2,ensure_ascii=True)+'\n').encode()
def manifest():
    raw=restore.LOCK.read_bytes()
    # Git checkout line endings must not change canonical profile identity.
    lock=json.loads(raw)
    excluded=[x for x in lock['files'] if x['path'] in OMIT]
    if len(excluded)!=2 or {x['path'] for x in excluded}!=OMIT:
        raise ValueError('Exact QuickJS omission paths required')
    selected=[x for x in lock['files'] if x['path'] not in OMIT]
    if not all(any(x['path']==name for x in selected) for name in ('pdfjs/wasm/LICENSE_QUICKJS','pdfjs/wasm/LICENSE_PDFJS_QUICKJS')):
        raise ValueError('Retain both upstream notices')
    profile={'schema':1,'scope':'Synthetic QA only, two scripting binaries physically omitted; no release, upstream component/risk inventory remains.',
             'baseLockCanonicalSha256':hashlib.sha256(canonical(lock)).hexdigest(),
             'omitted':excluded,'retained':selected,'upstreamComponents':lock['components'],
             'quickjsRiskDisposition':'Two direct distributable files absent in this explicit profile; no claim of transitive absence, global source non-reachability, CVE clearance, or default package change.'}
    return lock,profile
def verify(stage, profile):
    if stage.is_symlink() or (stage/'vendor').is_symlink() or {p.name for p in stage.iterdir()}!={'vendor','PROFILE.json'}:
        raise ValueError('Exact stage roots required')
    if (stage/'PROFILE.json').is_symlink() or (stage/'PROFILE.json').read_bytes()!=canonical(profile):
        raise ValueError('Profile metadata mismatch')
    count=restore.verify_tree(stage/'vendor',{'files':profile['retained']})
    print(f'PASS exact {count} retained public files, two scripting binaries absent, both notices retained')
def build(source,stage,lock,profile):
    if source.is_symlink() or stage.is_symlink() or stage.exists() or source==stage:raise ValueError('New isolated output required')
    restore.verify_tree(source,lock)
    stage.mkdir(parents=True)
    for row in profile['retained']:
        dst=stage/'vendor'/row['path']
        dst.parent.mkdir(parents=True,exist_ok=True)
        shutil.copyfile(source/row['path'],dst)
    (stage/'PROFILE.json').write_bytes(canonical(profile))
    verify(stage,profile)
def main():
    p=argparse.ArgumentParser();p.add_argument('--base',type=pathlib.Path);p.add_argument('--out',required=True,type=pathlib.Path)
    p.add_argument('--verify-existing',action='store_true');a=p.parse_args()
    lock,profile=manifest()
    if a.verify_existing:
        if a.base:raise ValueError('No fallback base allowed for verification')
        verify(a.out.absolute(),profile)
    else:
        if not a.base:raise ValueError('Exact pinned public base required')
        build(a.base.absolute(),a.out.absolute(),lock,profile)
if __name__=='__main__':main()