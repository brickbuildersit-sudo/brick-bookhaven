#!/usr/bin/env python3
"""Verify exact chain, optionally execute on named isolated API35 AVD only."""
import argparse, hashlib, json, pathlib, re, struct, subprocess, time, zipfile, xml.etree.ElementTree as ET
p=argparse.ArgumentParser()
for k in ("directory","chain-report","aapt2","apksigner","report"):p.add_argument("--"+k,required=True)
p.add_argument("--verify-only",action="store_true")
p.add_argument("--adb");p.add_argument("--adb-port",type=int);p.add_argument("--serial");p.add_argument("--avd-name")
a=p.parse_args()
pkg="org.brick.bookhaven.updatelabrollback";label="BookHaven Rollback Lab"
directory=pathlib.Path(a.directory);chain=json.loads(pathlib.Path(a.chain_report).read_text())
report={"package":pkg,"archive":"NOT_RUN","signature":"NOT_RUN","manifest":"NOT_RUN","steps":{},"androidRuntime":"NOT_RUN"}
assert chain["package"]==pkg and chain["exactRollbackDex"] and chain["nestedChainExact"]
def cmd(*args):return subprocess.check_output(args,text=True,encoding="utf-8",errors="replace",stderr=subprocess.STDOUT,timeout=45)
def verify():
    previous=None;dexes=[]
    for n in (3,2,1):
        info=chain["apk"][f"v{n}"];apk=directory/f"G19-Rollback-v{n}.apk";raw=apk.read_bytes()
        assert info["versionCode"]==4960+n and info["bytes"]==len(raw) and info["sha256"]==hashlib.sha256(raw).hexdigest()
        with zipfile.ZipFile(apk) as z:
            names=z.namelist();assert len(names)==len(set(names)) and z.testzip() is None
            assert set(names)==({"AndroidManifest.xml","resources.arsc","classes.dex","META-INF/SYNTHETI.SF","META-INF/SYNTHETI.RSA","META-INF/MANIFEST.MF"}|({"assets/fixtures/correct.apk","assets/fixtures/catalog.json"} if n<3 else set()))
            ranges=[]
            for e in z.infolist():
                assert e.orig_filename==e.filename and "\\" not in e.filename and ".." not in e.filename.split("/") and not e.filename.startswith("/") and not e.flag_bits&1
                h=struct.unpack_from("<IHHHHHIIIHH",raw,e.header_offset)
                assert h[0]==0x04034b50 and h[2]==e.flag_bits and h[3]==e.compress_type
                start=e.header_offset+30
                assert raw[start:start+h[-2]].decode("utf-8" if e.flag_bits&2048 else "cp437")==e.filename
                if not e.flag_bits&8:assert h[6:9]==(e.CRC,e.compress_size,e.file_size)
                ranges.append((e.header_offset,start+h[-2]+h[-1]+e.compress_size))
            ranges.sort();assert all(a[1]<=b[0] for a,b in zip(ranges,ranges[1:]))
            dex=z.read("classes.dex");dexes.append(dex);assert hashlib.sha256(dex).hexdigest()==info["dexSha256"]
            if previous:
                nested=z.read("assets/fixtures/correct.apk");assert nested==previous
                rel=json.loads(z.read("assets/fixtures/catalog.json"))["correct"]["release"]
                assert rel["sha256"]==hashlib.sha256(nested).hexdigest() and rel["bytes"]==len(nested) and rel["versionCode"]==4961+n and rel["packageName"]==pkg and rel["certificateSha256"]==chain["signerSha256"]
        previous=raw
        badging=cmd(a.aapt2,"dump","badging",str(apk))
        assert f"package: name='{pkg}' versionCode='{4960+n}'" in badging and "minSdkVersion:'26'" in badging and "targetSdkVersion:'35'" in badging
        perms=cmd(a.aapt2,"dump","permissions",str(apk))
        assert set(re.findall(r"uses-permission: name='([^']+)'",perms))=={"android.permission.REQUEST_INSTALL_PACKAGES","android.permission.POST_NOTIFICATIONS"}
        sig=cmd(a.apksigner,"verify","--verbose","--print-certs",str(apk))
        assert "Verified using v2 scheme (APK Signature Scheme v2): true" in sig and "Verified using v3 scheme (APK Signature Scheme v3): true" in sig and "Number of signers: 1" in sig and chain["signerSha256"] in sig.lower()
    assert dexes[0]==dexes[2] and dexes[0]!=dexes[1]
    report.update(archive="PASS",signature="PASS",manifest="PASS",exactRollbackDex="PASS",nestedChainExact="PASS")
def adb(*args):return cmd(a.adb,"-P",str(a.adb_port),"-s",a.serial,*args).strip()
def preflight():
    assert a.adb and a.adb_port==5039 and a.serial=="emulator-5580" and a.avd_name=="BookHavenLab35"
    assert adb("shell","getprop","ro.kernel.qemu")=="1" and adb("emu","avd","name").splitlines()[0]==a.avd_name
    assert adb("shell","getprop","sys.boot_completed")=="1" and adb("shell","getprop","ro.build.version.sdk")=="35"
    assert "package:"+pkg not in adb("shell","pm","list","packages",pkg)
def version():
    m=re.search(r"\bversionCode=(\d+)",adb("shell","dumpsys","package",pkg));return int(m.group(1)) if m else -1
dump="/sdcard/bh-g19-rollback.xml"
def visible():
    adb("shell","uiautomator","dump",dump)
    return [n for n in ET.fromstring(adb("shell","cat",dump)).iter("node") if (lambda b:len(b)==4 and int(b[2])>int(b[0]) and int(b[3])>int(b[1]))(re.findall(r"\d+",n.get("bounds","")))]
def wait_label(expected,timeout=45):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        try:
            for n in visible():
                if expected in n.get("text","") and n.get("package")==pkg:return n
        except (subprocess.SubprocessError,ET.ParseError):pass
        time.sleep(.5)
    raise RuntimeError("Expected lab label absent: "+expected)
def tap(n):
    x,y,z,w=map(int,re.findall(r"\d+",n.get("bounds","")));adb("shell","input","tap",str((x+z)//2),str((y+w)//2))
def check(n,impl):
    wait_label("VERSION_CODE="+str(n));wait_label("IMPLEMENTATION_"+impl)
    assert version()==n
    return wait_label("G19_MARKER_").get("text")
def upgrade(target,impl):
    tap(wait_label("Stage correct"));wait_label("LAB_VERIFIED");tap(wait_label("Install verified update"))
    # The human reviewer observes exact system/app prompts. No appops or adb install -r.
    input("In PRIVATE AVD only, permit and confirm "+label+" update through Android system UI; decline optional notifications. Enter after completion (abort if another app): ")
    end=time.monotonic()+60
    while time.monotonic()<end and version()!=target:time.sleep(1)
    assert version()==target,"Version not installed"
    try:marker=check(target,impl);report["steps"][f"auto_return_{target}"]="PASS"
    except Exception:
        report["steps"][f"auto_return_{target}"]="NOT_OBSERVED"
        adb("shell","am","start","-W","-n",pkg+"/org.brick.bookhaven.r13.MainActivity");marker=check(target,impl)
    assert marker==report["marker"],"Marker lost"
    report["steps"][f"update_{target}"]="PASS"
validated=False
try:
    verify()
    if not a.verify_only:
        preflight();validated=True
        adb("install",str(directory/"G19-Rollback-v1.apk"));adb("shell","am","start","-W","-n",pkg+"/org.brick.bookhaven.r13.MainActivity")
        report["androidRuntime"]="RUN";report["marker"]=check(4961,"A")
        upgrade(4962,"B");upgrade(4963,"A");wait_label("ROLLBACK_UI_READY")
        report["steps"]["marker_preserved_after_rollback"]="PASS"
        report["androidRuntime"]="PASS"
except Exception as e:report["failure"]=str(e) or type(e).__name__
finally:
    if validated:
        try:adb("shell","rm","-f",dump)
        except Exception:pass
    pathlib.Path(a.report).write_text(json.dumps(report,indent=2));print(json.dumps(report,indent=2))
if "failure" in report:raise SystemExit(1)
