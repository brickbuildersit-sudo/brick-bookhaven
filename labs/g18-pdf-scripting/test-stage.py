#!/usr/bin/env python3
"""Negative and deterministic replay checks; only writes explicit second disposable stage."""
import argparse,pathlib,shutil,importlib.util
spec=importlib.util.spec_from_file_location('quickjs_stage',pathlib.Path(__file__).with_name('stage.py'))
stage=importlib.util.module_from_spec(spec);spec.loader.exec_module(stage)
manifest,verify=stage.manifest,stage.verify
p=argparse.ArgumentParser();p.add_argument('--base',required=True,type=pathlib.Path);p.add_argument('--a',required=True,type=pathlib.Path);p.add_argument('--b',required=True,type=pathlib.Path);a=p.parse_args()
_,profile=manifest()
first,second=a.a.resolve(),a.b.resolve()
assert first!=second and second!=a.base.resolve()
verify(first,profile);verify(second,profile)
assert (first/'PROFILE.json').read_bytes()==(second/'PROFILE.json').read_bytes()
def deny():
    try:verify(second,profile)
    except ValueError:return
    raise AssertionError('Tampered stage accepted')
def exact(rel):
    target=second/rel
    if not target.resolve().is_relative_to(second):raise ValueError('Outside second stage')
    return target
for omitted in profile['omitted']:
    # No destructive move: only newly introduced exact synthetic stage member.
    path=exact('vendor/'+omitted['path']);assert not path.exists()
    shutil.copyfile(a.base/omitted['path'],path)
    try:deny()
    finally:path.unlink()
for rel in ('vendor/pdfjs/pdf.min.mjs','vendor/pdfjs/wasm/LICENSE_QUICKJS','PROFILE.json'):
    path=exact(rel);original=path.read_bytes();assert original
    altered=bytes([original[0]^1])+original[1:]
    path.write_bytes(altered)
    try:deny()
    finally:path.write_bytes(original)
verify(second,profile)
print('PASS two deterministic retained trees, five exact tamper negatives, restored second profile')