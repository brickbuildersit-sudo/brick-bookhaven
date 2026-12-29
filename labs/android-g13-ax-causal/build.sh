#!/usr/bin/env bash
# Build only the standalone synthetic control APK; never install or deploy.
set -euo pipefail
SDKROOT="${1:?verified SDK root}" ECJ="${2:?verified ECJ jar}" OUT="${3:?new isolated output directory}"
LAB=labs/android-g13-ax-causal
SDK="$SDKROOT/android-35/android.jar"
TOOLS="$SDKROOT/android-15"
test ! -e "$OUT";mkdir "$OUT" "$OUT/classes" "$OUT/dex" "$OUT/assets"
printf '%s\n' "05cc22a24e7982970f63a405fc6c820bc80b806f27f3c5a6236fc475f8f7152b  $ECJ" "4566663c3876e022b4fa4ced8c8697c4ab1688267f090114fd92d027b32e619b  $SDK" | sha256sum -c -
# Exact failed product cut, no unreviewed CSS drift from later refactor work.
test "$(git hash-object prototype/reader-v2.css)" = d16a2728c4a4aed6b84e93daba791c11ba52648f
test "$(git hash-object prototype/reader-accessibility-controls.mjs)" = ec0622e22b1656966ba4a378370230f29256e433
cp "$LAB/assets/bare.html" "$LAB/assets/causal.html" "$OUT/assets/"
python - "$OUT" <<'PY'
from pathlib import Path
import sys
out=Path(sys.argv[1]);raw=Path('prototype/reader-v2.css').read_text();anchor='/* Focus-only entry is in the accessibility tree'
assert raw.count(anchor)==1
(out/'assets/exact-theme.css').write_text(raw[raw.index(anchor):])
bare=(out/'assets/bare.html').read_text().lower()
assert '<style' not in bare and 'style=' not in bare and '<script' not in bare and 'aria-' not in bare
assert '<input id="plain" type="checkbox">' in bare and '<label for="plain">' in bare
PY
java -jar "$ECJ" -8 -proc:none -encoding UTF-8 -cp "$SDK" -d "$OUT/classes" "$LAB"/src/org/brick/bookhaven/g13axcausal/*.java
python - "$OUT" <<'PY'
from pathlib import Path
from zipfile import ZipFile
import sys
p=Path(sys.argv[1]);files=sorted((p/'classes').rglob('*.class'));assert files
with ZipFile(p/'code.jar','w') as z:
 for f in files:z.write(f,f.relative_to(p/'classes').as_posix())
PY
"$TOOLS/d8" --min-api 26 --lib "$SDK" --output "$OUT/dex" "$OUT/code.jar"
"$TOOLS/aapt2" link -I "$SDK" --manifest "$LAB/AndroidManifest.xml" -A "$OUT/assets" --min-sdk-version 26 --target-sdk-version 35 --version-code 1 --version-name 0.1 -o "$OUT/undexed.apk"
python - "$OUT" <<'PY'
from pathlib import Path
from zipfile import ZipFile,ZIP_DEFLATED
import sys
p=Path(sys.argv[1])
with ZipFile(p/'undexed.apk') as src,ZipFile(p/'unsigned.apk','w') as out:
 for info in src.infolist():out.writestr(info,src.read(info.filename))
 out.write(p/'dex/classes.dex','classes.dex',compress_type=ZIP_DEFLATED)
PY
"$TOOLS/zipalign" -f -p 4 "$OUT/unsigned.apk" "$OUT/aligned.apk"
keytool -genkeypair -storetype PKCS12 -keystore "$OUT/disposable.p12" -alias causal -keyalg RSA -keysize 2048 -validity 10 -storepass synthetic-lab-only -keypass synthetic-lab-only -dname 'CN=Disposable G13 causal controls'
"$TOOLS/apksigner" sign --ks "$OUT/disposable.p12" --ks-pass pass:synthetic-lab-only --out "$OUT/causal.apk" "$OUT/aligned.apk"
"$TOOLS/zipalign" -c -p 4 "$OUT/causal.apk"
python - "$OUT" "$TOOLS" "$(git rev-parse HEAD)" <<'PY'
import hashlib,json,pathlib,re,subprocess,sys,zipfile
out,tools,revision=pathlib.Path(sys.argv[1]),pathlib.Path(sys.argv[2]),sys.argv[3]
apk=out/'causal.apk';pkg='org.brick.bookhaven.g13axcausal'
permissions=subprocess.check_output([tools/'aapt2','dump','permissions',apk],text=True).strip().splitlines()
assert permissions==['package: '+pkg],permissions
sig=subprocess.check_output([tools/'apksigner','verify','--verbose','--print-certs',apk],text=True)
assert 'Verified using v2 scheme (APK Signature Scheme v2): true' in sig and 'Verified using v3 scheme (APK Signature Scheme v3): true' in sig and 'Number of signers: 1' in sig
signer=re.search(r'certificate SHA-256 digest: ([a-f0-9]{64})',sig).group(1)
def sha(data):return hashlib.sha256(data).hexdigest()
with zipfile.ZipFile(apk) as z:
 names=z.namelist();assert len(names)==len(set(names)) and z.testzip() is None and 'classes.dex' in names
 assets={n:sha(z.read(n)) for n in names if n.startswith('assets/')}
 assert set(assets)=={'assets/bare.html','assets/causal.html','assets/exact-theme.css'},assets
 for n,h in assets.items():assert h==sha((out/n).read_bytes())
report={'package':pkg,'revision':revision,'sha256':sha(apk.read_bytes()),'signerSha256':signer,'permissions':[],'assetSha256':assets,
        'exactFailedSource':'ddc34811fb186ddef4371118544faa8363e68c10','cssBlob':'d16a2728c4a4aed6b84e93daba791c11ba52648f',
        'moduleBlob':'ec0622e22b1656966ba4a378370230f29256e433','compile':'PASS','runtime':'NOT_RUN'}
(out/'build-report.json').write_text(json.dumps(report,indent=2)+'\n')
print(json.dumps(report))
PY
