#!/usr/bin/env python3
"""Compile real tracked native sources against pinned SDK, synthetic assets only.
No signing, networking, private resources, release APK, or app execution.
"""
import argparse, hashlib, json, os, pathlib, shutil, subprocess, tempfile, time, zipfile
from collections import Counter
from datetime import datetime, timezone
ROOT = pathlib.Path(__file__).resolve().parents[2]
EPOCH = 946684800  # 2000-01-01 UTC; ZIP supported, deterministic
FIXED_TIME = datetime.fromtimestamp(EPOCH, timezone.utc).timetuple()[:6]
TOOLCHAIN = {
    'platform-35_r02.zip': '0988cacad01b38a18a47bac14a0695f246bc76c1b06c0eeb8eb0dc825ab0c8e0',
    'build-tools_r35.0.1_linux.zip': '5993499f3229a021b89f87088c57242aeefaa62316bf3d69da7de40bfd5350f1',
    'ecj-3.40.0.jar': '05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b'
}
def sha(data): return hashlib.sha256(data).hexdigest()
def file_sha(path):
    with path.open('rb') as f: return hashlib.file_digest(f,'sha256').hexdigest()
def run(*args,cwd=None):
    env = {**os.environ, 'TZ':'UTC','LC_ALL':'C.UTF-8','SOURCE_DATE_EPOCH':str(EPOCH)}
    return subprocess.check_output([str(x) for x in args], cwd=cwd, env=env, stderr=subprocess.STDOUT)
def zip_bytes(file):
    with zipfile.ZipFile(file) as z:
        names = [x.filename for x in z.infolist() if not x.is_dir()]
        if len(names) != len(set(names)): raise ValueError('duplicate ZIP member')
        return {n:z.read(n) for n in names}
def write_zip(path, files):
    with zipfile.ZipFile(path,'w',compression=zipfile.ZIP_STORED) as z:
        for name,data in sorted(files.items()):
            info=zipfile.ZipInfo(name,FIXED_TIME);info.create_system=3
            info.external_attr=0o100644<<16;info.compress_type=zipfile.ZIP_STORED
            z.writestr(info,data)
def tracked(prefix):
    entries=run('git','ls-files','-z','--',prefix,cwd=ROOT).split(b'\0')
    return sorted(x.decode('utf-8') for x in entries if x)
def copy_tracked(prefix, dst):
    for name in tracked(prefix):
        src=ROOT/name
        if src.is_symlink() or not src.is_file(): raise ValueError('unexpected source entry: '+name)
        rel=src.relative_to(ROOT/prefix)
        # Lab only requires native Java and resources XML (no private image assets).
        if rel.suffix not in ('.java','.xml'): continue
        target=dst/rel;target.parent.mkdir(parents=True,exist_ok=True);target.write_bytes(src.read_bytes())
def compile_once(directory, cache, java):
    # Re-extract from pinned archives every time, never trust unpacked directories.
    tc=directory/'toolchain';tc.mkdir()
    for name, expected in TOOLCHAIN.items():
        src=cache/name
        if file_sha(src)!=expected: raise ValueError('toolchain checksum mismatch: '+name)
        if name.endswith('.zip'): run('unzip','-q',src,'-d',tc)
        else: shutil.copyfile(src,tc/name)
    bt=tc/'android-15'; jar=tc/'android-35/android.jar'; ecj=tc/'ecj-3.40.0.jar'
    copy_tracked('android-build/src',directory/'src')
    copy_tracked('android-build/res',directory/'res')
    drawable=directory/'res/drawable';drawable.mkdir()
    (drawable/'ic_launcher.xml').write_text('<shape xmlns:android="http://schemas.android.com/apk/res/android"><solid android:color="#38265A"/></shape>')
    manifest=(ROOT/'android-build/AndroidManifest.xml').read_text().replace('package="org.brick.bookhaven"','package="org.brick.bookhaven.lab"').replace('android:label="BookHaven"','android:label="BookHaven LAB"')
    if 'package="org.brick.bookhaven.lab"' not in manifest: raise ValueError('lab package mismatch')
    for permission in ('INTERNET','REQUEST_INSTALL_PACKAGES'):
        manifest=manifest.replace('    <uses-permission android:name="android.permission.'+permission+'" />\n','')
    (directory/'AndroidManifest.xml').write_text(manifest)
    assets=directory/'assets/prototype';assets.mkdir(parents=True)
    (assets/'index.html').write_text('<!doctype html><title>BookHaven Synthetic Lab</title><p>Native compilation fixture; no app or private content.</p>')
    (assets/'qa-bytes.txt').write_text('synthetic lab fixture\n')
    (directory/'classes').mkdir();(directory/'dex').mkdir()
    # Relative source paths preserve identical compiler source metadata across two roots.
    run(bt/'aapt2','compile','--dir','res','-o','res.zip',cwd=directory)
    run(bt/'aapt2','link','--manifest','AndroidManifest.xml','-I',jar,'--min-sdk-version','26','--target-sdk-version','35','--version-code','1','--version-name','0.0.0-lab','--no-auto-version','-A','assets','-o','resources.apk','res.zip',cwd=directory)
    sources=sorted(p.relative_to(directory).as_posix() for p in (directory/'src').rglob('*.java'))
    if not sources: raise ValueError('empty native source tree')
    run(java,'-jar',ecj,'-8','-encoding','UTF-8','-proc:none','-nowarn','-classpath',jar,'-d','classes',*sources,cwd=directory)
    write_zip(directory/'classes.jar',{p.relative_to(directory/'classes').as_posix():p.read_bytes() for p in (directory/'classes').rglob('*.class')})
    run(bt/'d8','--min-api','26','--lib',jar,'--output','dex','classes.jar',cwd=directory)
    files=zip_bytes(directory/'resources.apk')
    files.update({p.name:p.read_bytes() for p in (directory/'dex').glob('classes*.dex')})
    # Repackage *all* entries in deterministic order/mode/timestamp, then align.
    write_zip(directory/'canonical-unsigned.apk',files)
    run(bt/'zipalign','-f','-p','4','canonical-unsigned.apk','aligned.apk',cwd=directory)
    run(bt/'zipalign','-c','-p','4','aligned.apk',cwd=directory)
    badging=run(bt/'aapt2','dump','badging','aligned.apk',cwd=directory).decode()
    perms=run(bt/'aapt2','dump','permissions','aligned.apk',cwd=directory).decode()
    if "name='org.brick.bookhaven.lab'" not in badging or 'android.permission.INTERNET' in perms or 'android.permission.REQUEST_INSTALL_PACKAGES' in perms: raise ValueError('lab package/permission invalid')
    final=zip_bytes(directory/'aligned.apk')
    expected={f'assets/{p.relative_to(directory/"assets").as_posix()}':p.read_bytes() for p in (directory/'assets').rglob('*') if p.is_file()}
    if {k:v for k,v in final.items() if k.startswith('assets/')}!=expected: raise ValueError('asset set mismatch')
    if not final['classes.dex'].startswith(b'dex\n'):raise ValueError('missing DEX')
    if any(k.startswith('META-INF/') for k in final):raise ValueError('unexpected signature metadata')
    return {'apk_sha256':file_sha(directory/'aligned.apk'),'entries':{n:sha(v) for n,v in sorted(final.items())},'native_sources':len(sources)}
def main():
    p=argparse.ArgumentParser();p.add_argument('--cache',type=pathlib.Path,required=True);p.add_argument('--report',type=pathlib.Path,required=True);p.add_argument('--java',default='java');p.add_argument('--java-runtime',required=True);args=p.parse_args()
    cache=args.cache.resolve();java=shutil.which(args.java)
    if not java:raise ValueError('Java missing')
    jver=run(java,'-version').decode().strip()
    if args.java_runtime not in jver:raise ValueError('Java runtime version mismatch')
    with tempfile.TemporaryDirectory(prefix='bh-synthetic-repro-') as tmp:
        a=pathlib.Path(tmp)/'a';b=pathlib.Path(tmp)/'different-build-root';a.mkdir();b.mkdir()
        first=compile_once(a,cache,java);time.sleep(2);second=compile_once(b,cache,java)
    report={'status':'PASS' if first==second else 'FAIL','scope':'two independent clean synthetic unsigned native APK builds; not the official/private release, not installed','revision':run('git','rev-parse','HEAD',cwd=ROOT).decode().strip(),'java':jver,'toolchain':TOOLCHAIN,'source_date_epoch':EPOCH,'first':first,'second':second}
    args.report.write_text(json.dumps(report,indent=2)+'\n')
    print(json.dumps(report,indent=2))
    if first!=second:raise SystemExit(1)
if __name__=='__main__':main()
