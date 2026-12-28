#!/usr/bin/env python3
"""Verify two staged restores and reject tampering; tests only private disposable output."""
import argparse,importlib.util,pathlib,shutil,tempfile
script=pathlib.Path(__file__).with_name('restore-derived-profile.py')
spec=importlib.util.spec_from_file_location('profile',script);m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def rejected(fn,label):
    try:fn()
    except (ValueError,KeyError):print('PASS rejected',label)
    else:raise AssertionError('Accepted tampering: '+label)
def main():
    p=argparse.ArgumentParser()
    for k in ('a','b','evidence-a','evidence-b','notices','base-vendor','out','compare'):p.add_argument('--'+k,type=pathlib.Path,required=True)
    a=p.parse_args();meta,files=m.profile(a);assert meta==m.read_json(m.LOCK);files['OCR-DERIVED-PROFILE-LOCK.json']=m.encoded(meta)
    m.verify(a.out,files);m.verify(a.compare,files)
    with tempfile.TemporaryDirectory() as tmp:
        root=pathlib.Path(tmp)/'stage';shutil.copytree(a.out,root)
        for name in ['prototype/vendor/ocr-raw/bookhaven-raw-plain.wasm','prototype/vendor/ocr-raw/LICENSES/Tesseract/LICENSE','prototype/vendor/ocr-raw/LICENSES/Models/eng-provenance.json','prototype/vendor/ocr-raw/PROVENANCE/MODEL-TRAINING-STATE-EVIDENCE.json','prototype/vendor/ocr-raw/LICENSES/MODEL-UPSTREAM-LICENSE.txt','public-runtime.cdx.json','prototype/vendor/libarchive-r49/bsdtar-core.wasm']:
            target=root/name;original=target.read_bytes();target.write_bytes(original[:-1]+bytes([original[-1]^1]))
            rejected(lambda:m.verify(root,files),name);target.write_bytes(original)
        target=root/'prototype/vendor/ocr/worker.min.js';target.parent.mkdir();target.write_bytes(b'legacy fixture')
        rejected(lambda:m.verify(root,files),'extra old OCR worker');target.unlink();target.parent.rmdir()
        m.verify(root,files)
        bad=pathlib.Path(tmp)/'bad.zip';raw=a.notices.read_bytes();bad.write_bytes(raw[:-1]+bytes([raw[-1]^1]))
        rejected(lambda:m.zip_bytes(bad,'notices'),'notice ZIP identity')
    print('PASS exact two-stage restore and nine artifact/inventory tamper negatives')
if __name__=='__main__':main()
