$lab=$PSScriptRoot
$adb=Join-Path $lab 'toolchain\platform-tools\adb.exe'
$env:ADB_SERVER_SOCKET='tcp:127.0.0.1:5039';$env:ANDROID_ADB_SERVER_PORT='5039'
if((& $adb -P 5039 -s emulator-5580 shell getprop ro.kernel.qemu).Trim() -ne '1'){throw 'Not lab emulator'}
function LabAdb {& $adb -P 5039 -s emulator-5580 @args}
function Snapshot([string]$Name){
 $remote="/sdcard/bookhaven-"+$Name+".xml";$local=Join-Path $lab ('evidence\'+$Name+'.xml')
 for($attempt=0;$attempt -lt 3;$attempt++){
  $out=LabAdb shell uiautomator dump $remote | Out-String
  if($out -match 'dumped to'){LabAdb pull $remote $local|Out-Null;if($LASTEXITCODE -eq 0){[xml]$x=Get-Content -LiteralPath $local -Raw;return $x}}
 }
 throw "No fresh UI dump $Name"
}
function TapLabel($x,[string]$Label){
 $n=$x.SelectNodes('//node')|Where-Object {$_.text -eq $Label -or $_.'content-desc' -eq $Label}|Select-Object -First 1
 if(!$n -or $n.bounds -notmatch '^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$'){throw "Missing UI control $Label"}
 $xx=[int](([int]$Matches[1]+[int]$Matches[3])/2);$yy=[int](([int]$Matches[2]+[int]$Matches[4])/2)
 LabAdb shell input tap $xx $yy | Out-Null
}
function ShowUI($x){$x.SelectNodes('//node')|Where-Object {$_.text -or $_.'content-desc'}|Select-Object text,'content-desc',bounds}
