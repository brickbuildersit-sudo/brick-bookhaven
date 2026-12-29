#!/usr/bin/env python3
"""Replay exact notice stage negatives only on disposable synthetic outputs."""
import argparse,importlib.util,pathlib,tempfile
spec=importlib.util.spec_from_file_location('overlay',pathlib.Path(__file__).with_name('restore-linked-notice-stage.py'))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
EXPECTED='4d7ae8e58c79d0fb94b7e2375319582d6ffd57dbc1efe7afb01112ab6ad60474'
def main():
    p=argparse.ArgumentParser();[p.add_argument(n,type=pathlib.Path) for n in ('base','pack','link','stage_a','stage_b')];a=p.parse_args();require=m.require;require(a.stage_a.resolve()!=a.base.resolve() and a.stage_b.resolve()!=a.base.resolve() and a.stage_a.resolve()!=a.stage_b.resolve(),'distinct disposable stage roots required');expect=m.compose(a.base,a.pack,a.link)
    require(m.verify(a.stage_a,expect)==m.verify(a.stage_b,expect)==EXPECTED,'stage equality')
    for rel in ['prototype/vendor/libarchive-r49/LICENSES/EMSCRIPTEN-RUNTIME-NOTICES.zip','prototype/vendor/libarchive-r49/LICENSES/EMSCRIPTEN-RUNTIME-NOTICES.txt','prototype/vendor/libarchive-r49/LICENSES/RAR-LINK-MAP.json','SBOM.cdx.json','prototype/rar-worker-r49.js']:
        f=a.stage_a/rel;old=f.read_bytes();f.write_bytes(old+b' ')
        try:
            try:m.verify(a.stage_a,expect)
            except ValueError as err:require('stage byte difference' in str(err),'wrong tamper failure')
            else:raise AssertionError('accepted tampered '+rel)
        finally:f.write_bytes(old)
    require(m.verify(a.stage_a,expect)==EXPECTED,'stage restore')
    with tempfile.TemporaryDirectory() as t:
        bad=pathlib.Path(t)/'bad.zip';bad.write_bytes(a.pack.read_bytes()+b' ')
        try:m.compose(a.base,bad,a.link)
        except ValueError as err:require('notice pack identity' in str(err),'wrong input failure')
        else:raise AssertionError('accepted tampered input')
    before=m.load_tree(a.base);require(set(k for k in before if expect[k]!=before[k])=={'PROFILE.json','PUBLIC-VENDOR-LOCK.json','PUBLIC-LINKED-PROVENANCE.json','SBOM.cdx.json','prototype/app-about.mjs'},'unexpected baseline-byte change')
    print('PASS exact 393-file two-stage inventory, six tamper cases, restored original stage bytes')
if __name__=='__main__':main()
