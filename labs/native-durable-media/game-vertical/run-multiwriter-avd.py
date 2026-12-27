#!/usr/bin/env python3
"""Run only the synthetic multiwriter lab14 on the verified private API35 AVD."""
import argparse, json, pathlib, re, subprocess, sys, time
parser=argparse.ArgumentParser()
for k in ("apk","sha256","signer-sha256","aapt2","apksigner","adb","report","avd-name","serial"):
    parser.add_argument("--"+k,required=True)
parser.add_argument("--adb-port",type=int,required=True)
parser.add_argument("--package-name",choices=["org.brick.bookhaven.nativegamelab14","org.brick.bookhaven.nativegamelab15"],required=True)
a=parser.parse_args();PACKAGE=a.package_name;COMPONENT=PACKAGE+"/org.brick.bookhaven.r13.NativeGameLabActivity";report={"package":PACKAGE,"apk_sha256":a.sha256,"runtime":"NOT_RUN","cold":"NOT_RUN"}

def run(args,check=True):return subprocess.run(args,check=check,capture_output=True,text=True,encoding="utf8",errors="replace",timeout=60).stdout.strip()
def adb(*args,check=True):return run([a.adb,"-P",str(a.adb_port),"-s",a.serial,*args],check)
def pid():return adb("shell","pidof",PACKAGE)
def logs(p):return adb("logcat","-d","--pid="+p,"-s","BH_MULTIWRITER")
def wait(p,marker):
    deadline=time.monotonic()+180
    while time.monotonic()<deadline:
        s=logs(p)
        if "FINAL FAIL" in s:raise RuntimeError(s.split("FINAL FAIL",1)[1][:160])
        if marker in s:return s
        time.sleep(1)
    raise RuntimeError("Concurrent runtime evidence timeout")
try:
    archive=pathlib.Path(a.report).with_suffix(".archive.json")
    run([sys.executable,str(pathlib.Path(__file__).with_name("run-native-game-avd.py")),"--verify-only","--package-name",PACKAGE,"--apk",a.apk,"--sha256",a.sha256,"--signer-sha256",a.signer_sha256,"--aapt2",a.aapt2,"--apksigner",a.apksigner,"--report",str(archive)])
    report["archive"]=json.loads(archive.read_text(encoding="utf8"))
    manifest=run([a.aapt2,"dump","xmltree",a.apk,"--file","AndroidManifest.xml"])
    services=manifest.split("E: service")[1:];assert len(services)==2
    for role in ("A","B"):
        found=[block for block in services if "MultiwriterService$Writer"+role in block];assert len(found)==1
        assert 'exported(0x01010010)=false' in found[0] and ('process(0x01010011)=":writer'+role+'"') in found[0],"Nonexported distinct process required"
    assert a.adb_port==5039 and a.serial=="emulator-5580" and a.avd_name=="BookHavenLab35"
    assert adb("emu","avd","name").splitlines()[0].strip()==a.avd_name and adb("shell","getprop","ro.kernel.qemu")=="1"
    assert adb("shell","getprop","sys.boot_completed")=="1" and adb("shell","getprop","ro.build.version.sdk")=="35"
    assert "package:" not in adb("shell","pm","path",PACKAGE,check=False)
    assert "Success" in adb("install",a.apk);adb("shell","am","start","-W","-n",COMPONENT);p=pid();assert p.isdecimal();report["coordinator_pid"]=int(p)
    s=wait(p,"FINAL PASS rev8 shared2 receipts3")
    rounds=[]
    for m in re.finditer(r"ROUND_PASS (\d+) PID_A=(\d+) PID_B=(\d+) INITIAL=(PASS|DENIED)/(PASS|DENIED)",s):
        number,pa,pb=int(m[1]),int(m[2]),int(m[3]);assert pa!=pb and pa!=int(p) and pb!=int(p)
        rounds.append({"round":number,"pidA":pa,"pidB":pb,"initialA":m[4],"initialB":m[5]})
    assert [r["round"] for r in rounds]==[1,2,3,4];report["rounds"]=rounds;report["runtime"]="PASS"
    adb("shell","am","force-stop",PACKAGE)
    for suffix in ("",":writerA",":writerB"):assert not adb("shell","pidof",PACKAGE+suffix,check=False)
    adb("shell","am","start","-W","-n",COMPONENT);q=pid();assert q.isdecimal() and q!=p;report["cold_pid"]=int(q)
    wait(q,"FINAL COLD_PASS rev8 shared2 receipts3");report["cold"]="PASS"
except Exception as e:report["error"]=type(e).__name__+": "+str(e)[:200]
finally:pathlib.Path(a.report).write_text(json.dumps(report,indent=2),encoding="utf8");print(json.dumps(report))
if report["runtime"]!="PASS" or report["cold"]!="PASS":raise SystemExit(1)
