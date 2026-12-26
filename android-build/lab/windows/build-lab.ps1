param([Parameter(Mandatory=$true)][ValidateSet("baseline","candidate")][string]$Source,[Parameter(Mandatory=$true)][int]$Version,[Parameter(Mandatory=$true)][ValidatePattern("^[A-Za-z0-9_-]{1,40}$")][string]$Label,[switch]$Full)
$ErrorActionPreference='Stop'
$lab=$PSScriptRoot
$repo=Join-Path $lab $Source
$sdk=Join-Path $lab 'toolchain'
$jdk=Join-Path $sdk 'jdk-17.0.21.1+2'
$env:JAVA_HOME=$jdk;$env:PATH=(Join-Path $jdk 'bin')+';'+$env:PATH
$jar=Join-Path $sdk 'platforms\android-35-ext15\android.jar'
$bt=Join-Path $sdk 'build-tools\android-15'
$build=Join-Path $lab ('build-'+$Label)
if(Test-Path -LiteralPath $build){throw "Build directory already exists: $build"}
$assets=Join-Path $build 'assets'
$prototype=Join-Path $assets 'prototype'
@($prototype,(Join-Path $build 'classes'),(Join-Path $build 'dex')) | ForEach-Object {New-Item -ItemType Directory -Path $_ -Force|Out-Null}
if($Full){
 Get-ChildItem -LiteralPath (Join-Path $lab 'reference-assets') -Directory | ForEach-Object {
  if($_.Name -eq 'prototype'){Get-ChildItem -LiteralPath $_.FullName | Copy-Item -Destination $prototype -Recurse -Force}
  else {Copy-Item -LiteralPath $_.FullName -Destination $assets -Recurse}
 }
 Get-ChildItem -LiteralPath (Join-Path $repo 'prototype') -File | Where-Object {$_.Extension -in @('.mjs','.css','.html','.js','.json')} | Copy-Item -Destination $prototype -Force
}else{
 Get-ChildItem -LiteralPath (Join-Path $repo 'prototype') -File | Where-Object {$_.Extension -in @('.mjs','.css')} | Copy-Item -Destination $prototype
 New-Item -ItemType Directory -Path (Join-Path $prototype 'vendor')|Out-Null
 Copy-Item -LiteralPath (Join-Path $repo 'prototype\vendor\page-flip') -Destination (Join-Path $prototype 'vendor\page-flip') -Recurse
 foreach($f in @('index.html','qa-harness.mjs','qa-bytes.txt')){Copy-Item -LiteralPath (Join-Path $lab ('harness\'+$f)) -Destination $prototype}
}
$manifest=Join-Path $build 'AndroidManifest.xml'
$m=Get-Content -LiteralPath (Join-Path $repo 'android-build\AndroidManifest.xml') -Raw
$m.Replace('package="org.brick.bookhaven"','package="org.brick.bookhaven.lab"').Replace('android:label="BookHaven"','android:label="BookHaven LAB"')|Set-Content -LiteralPath $manifest -Encoding utf8
$aapt=Join-Path $bt 'aapt2.exe'
$res=Join-Path $build 'res'
Copy-Item -LiteralPath (Join-Path $repo 'android-build\res') -Destination $res -Recurse
$drawable=Join-Path $res 'drawable'
New-Item -ItemType Directory -Path $drawable -Force|Out-Null
'<shape xmlns:android="http://schemas.android.com/apk/res/android" android:shape="rectangle"><solid android:color="#38265A"/><corners android:radius="8dp"/></shape>' | Set-Content -LiteralPath (Join-Path $drawable 'ic_launcher.xml') -Encoding utf8
& $aapt compile --dir $res -o (Join-Path $build 'res.zip')
if($LASTEXITCODE){throw 'aapt compile'}
& $aapt link --manifest $manifest -I $jar --min-sdk-version 26 --target-sdk-version 35 --version-code $Version --version-name ('0.50.5-lab-'+$Version) --no-auto-version -o (Join-Path $build 'unsigned.apk') (Join-Path $build 'res.zip')
if($LASTEXITCODE){throw 'aapt link'}
$javaFiles=@(Get-ChildItem -LiteralPath (Join-Path $repo 'android-build\src') -Recurse -Filter '*.java' | ForEach-Object {$_.FullName})
& (Join-Path $jdk 'bin\javac.exe') -encoding UTF-8 -source 8 -target 8 -classpath $jar -d (Join-Path $build 'classes') @javaFiles
if($LASTEXITCODE){throw 'javac'}
& (Join-Path $jdk 'bin\jar.exe') cf (Join-Path $build 'classes.jar') -C (Join-Path $build 'classes') .
if($LASTEXITCODE){throw 'jar classes'}
& (Join-Path $bt 'd8.bat') --min-api 26 --lib $jar --output (Join-Path $build 'dex') (Join-Path $build 'classes.jar')
if($LASTEXITCODE){throw 'd8'}
& (Join-Path $jdk 'bin\jar.exe') uf (Join-Path $build 'unsigned.apk') -C (Join-Path $build 'dex') classes.dex
if($LASTEXITCODE){throw 'jar APK'}
& (Join-Path $jdk 'bin\jar.exe') uf (Join-Path $build 'unsigned.apk') -C $build assets
if($LASTEXITCODE){throw 'jar assets'}
$entryList=& (Join-Path $jdk 'bin\jar.exe') tf (Join-Path $build 'unsigned.apk')
if(!($entryList -contains 'assets/prototype/index.html')){throw 'Invalid Android ZIP asset paths'}
& (Join-Path $bt 'zipalign.exe') -f 4 (Join-Path $build 'unsigned.apk') (Join-Path $build 'aligned.apk')
if($LASTEXITCODE){throw 'zipalign'}
$key=Join-Path $lab 'disposable-lab.p12'
if(!(Test-Path -LiteralPath $key)){
 & (Join-Path $jdk 'bin\keytool.exe') -genkeypair -alias bookhavenlab -keyalg RSA -keysize 2048 -validity 30 -dname 'CN=BookHaven Isolated Lab' -storetype PKCS12 -keystore $key -storepass 'bookhaven-lab-disposable' -keypass 'bookhaven-lab-disposable'
 if($LASTEXITCODE){throw 'keytool'}
}
$apk=Join-Path $build 'BookHaven-LAB.apk'
& (Join-Path $bt 'apksigner.bat') sign --ks $key --ks-key-alias bookhavenlab --ks-pass pass:bookhaven-lab-disposable --out $apk (Join-Path $build 'aligned.apk')
if($LASTEXITCODE){throw 'apksigner'}
& (Join-Path $bt 'apksigner.bat') verify --verbose --print-certs $apk
if($LASTEXITCODE){throw 'verify signing'}
& $aapt dump badging $apk | Select-Object -First 4
Get-FileHash -LiteralPath $apk -Algorithm SHA256
