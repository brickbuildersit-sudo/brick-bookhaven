#!/usr/bin/env python3
"""Synthetic localhost only: actual OriginalDriveClient TLS, no Android claims."""
import argparse, pathlib, subprocess, tempfile

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--jdk', type=pathlib.Path, required=True)
    parser.add_argument('--android-jar', type=pathlib.Path, required=True)
    a=parser.parse_args()
    root=pathlib.Path(__file__).resolve().parents[2]
    def tool(name):
        return next(str(p) for p in (a.jdk/'bin'/name,a.jdk/'bin'/(name+'.exe')) if p.is_file())
    def run(*args):
        subprocess.run([str(x) for x in args], cwd=root, check=True)
    assert a.android_jar.is_file()
    import os
    with tempfile.TemporaryDirectory(prefix='bh-native-tls-') as temp:
        out=pathlib.Path(temp); keystore=out/'synthetic.p12'
        run(tool('keytool'),'-genkeypair','-storetype','PKCS12','-keystore',keystore,'-alias','synthetic','-keyalg','RSA','-keysize','2048','-validity','1','-storepass','synthetic-only','-keypass','synthetic-only','-dname','CN=localhost','-ext','SAN=dns:localhost')
        source=root/'android-build/src/org/brick/bookhaven/r13/OriginalDriveClient.java'
        names=('OriginalDriveTlsTest','OriginalDriveV2Test','OriginalDriveRangeTest','OriginalDrivePreviewTest','OriginalDriveClientTest')
        run(tool('javac'),'-encoding','UTF-8','-cp',a.android_jar,'-d',out,source,*(root/'android-build/tests'/(n+'.java') for n in names))
        cp=os.pathsep.join((str(out),str(a.android_jar)))
        for name in names:
            run(tool('java'),'-Dsun.net.http.allowRestrictedHeaders=true','-cp',cp,'org.brick.bookhaven.r13.'+name,*([keystore] if name=='OriginalDriveTlsTest' else []))
if __name__=='__main__':
    main()
