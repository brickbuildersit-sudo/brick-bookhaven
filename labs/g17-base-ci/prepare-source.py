#!/usr/bin/env python3
"""Copy tracked public source only; explicit BASE-PUBLIC profile, never mutate repository."""
import pathlib,sys,subprocess,tarfile,io
repo,out=map(lambda p:pathlib.Path(p).resolve(),sys.argv[1:])
assert not out.exists() and repo not in out.parents
out.mkdir(mode=0o700)
data=subprocess.check_output(['git','-C',str(repo),'archive','--format=tar','HEAD'])
with tarfile.open(fileobj=io.BytesIO(data)) as t:
 t.extractall(out,filter='data')
lab=out/'labs/native-durable-media/game-vertical'
def sub(path,a,b):
 s=path.read_text(encoding='utf-8')
 assert s.count(a)==1,'Exact base-only stage preimage: '+a[:65]
 path.write_text(s.replace(a,b),encoding='utf-8',newline='\n')
sub(lab/'stage-native-drive.mjs',"if(process.env.BOOKHAVEN_NATIVE_COMBINED!=='1'||process.env.BOOKHAVEN_SELECTED_VENDOR_STAGE!=='1')throw Error('Exact network lab profile');","if(process.env.BOOKHAVEN_NATIVE_COMBINED!=='1'||process.env.BOOKHAVEN_SELECTED_VENDOR_STAGE||process.env.BOOKHAVEN_BASE_PUBLIC_LOOPBACK!=='1')throw Error('Exact BASE-PUBLIC network lab profile');writeFileSync(join(out,'synthetic-base-loopback-enabled'),'1');")
sub(lab/'build-android-portable.py',"'org.brick.bookhaven.nativegamelab55' if (stage/'synthetic-loopback-tls-enabled').exists()","'org.brick.bookhaven.nativegamelab58' if (stage/'synthetic-loopback-tls-enabled').exists()")
sub(lab/'build-android-portable.py',"assert a.package=='org.brick.bookhaven.nativegamelab55' and (stage/'selected-vendor-static.json').is_file()","assert a.package=='org.brick.bookhaven.nativegamelab58' and (stage/'synthetic-base-loopback-enabled').is_file() and not (stage/'selected-vendor-overlay-required').exists() and not (stage/'selected-vendor-static.json').exists() and (stage/'base-vendor-static.json').is_file(); run(sys.executable,source/'labs/g17-base-ci/verify-base-assets.py',stage)")
print('PASS explicit isolated BASE-PUBLIC source copy; tracked selected builder unchanged')
