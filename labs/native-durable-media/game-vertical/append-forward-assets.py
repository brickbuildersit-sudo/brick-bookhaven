#!/usr/bin/env python3
"""Add staged synthetic assets and DEX to AAPT2 package using explicit POSIX ZIP paths.

Input must be resource-only APK (aapt2 link WITHOUT -A assets). Output must be new.
Alignment/signing and verify-only runner are separate, mandatory steps.
"""
import argparse,pathlib,shutil,zipfile,hashlib
p=argparse.ArgumentParser();p.add_argument("--base",required=True);p.add_argument("--stage",required=True);p.add_argument("--out",required=True);a=p.parse_args()
base=pathlib.Path(a.base);stage=pathlib.Path(a.stage);out=pathlib.Path(a.out)
assert not out.exists(),"New output required"
with zipfile.ZipFile(base) as z:
    assert all("\\" not in e.orig_filename and not e.filename.startswith("assets/") for e in z.infolist()),"Resource-only ZIP required"
fixtures={p.name for p in (stage/"assets/fixtures").iterdir() if p.is_file()}
expected={"legacy.txt","legacy.pdf","new.txt","new.pdf"}
if (stage/"synthetic-epub-enabled").exists():expected.add("new.epub")
if (stage/"synthetic-cbz-enabled").exists():expected.add("new.cbz")
if (stage/"synthetic-cbr-pack-enabled").exists():expected.add("new.cbr")
if (stage/"synthetic-cbr-enabled").exists():expected.update(("small4.cbr","small5.cbr"))
if (stage/"synthetic-legacy-derived-enabled").exists():expected.update(("new.cbz","new.epub","small4.cbr","small5.cbr"))
assert fixtures==expected,"Only named synthetic fixtures"
shutil.copyfile(base,out)
with zipfile.ZipFile(out,"a",compression=zipfile.ZIP_DEFLATED,compresslevel=6) as z:
    names=set(z.namelist())
    for f in sorted((stage/"assets").rglob("*")):
        if not f.is_file():continue
        name="assets/"+f.relative_to(stage/"assets").as_posix()
        assert name.startswith(("assets/prototype/","assets/fixtures/","assets/assets/r24/","assets/motion-assets/")),"Unexpected asset root"
        assert name not in names and "\\" not in name and ".." not in name.split("/")
        z.write(f,name);names.add(name)
    for f in sorted((stage/"dex").glob("classes*.dex")):
        assert f.name not in names;z.write(f,f.name);names.add(f.name)
    if (stage/"synthetic-cbr-pack-enabled").exists():
        for abi,sha in (("x86_64","787030990303a483c95da7ad18bd55cc128fdaa0529a4fb13c42c433766d2ac7"),("arm64-v8a","127a0361c81577de8362cb2439fb9d7a52f8ca6e0b1a61385b091226d1c19ae7")):
            name="lib/"+abi+"/libcbrfd.so";f=stage/name
            assert name not in names and hashlib.sha256(f.read_bytes()).hexdigest()==sha
            z.write(f,name,compress_type=zipfile.ZIP_STORED);names.add(name)
    assert "classes.dex" in names
print("PASS explicit POSIX asset and DEX names; unsigned only")
