#!/usr/bin/env python3
"""Fresh GitHub-hosted Android35 user-build only, augment historical lab31 runner.
No application changes, no stage-only raster guard, never publish APK or key.
"""
import hashlib,json,os,pathlib,re,shutil,struct,subprocess,sys,time,zlib,runpy
_picker=runpy.run_path(str(pathlib.Path(__file__).with_name("picker-oracle.py")))
ci_pick_exact=_picker["pick"]
_phase=runpy.run_path(str(pathlib.Path(__file__).with_name("phase-oracle.py")))
_commit=runpy.run_path(str(pathlib.Path(__file__).with_name("commit-oracle.py")))
ci_wait_commit=_commit["wait"]

PACKAGE="org.brick.bookhaven.nativegamelab31"
SERIAL="emulator-5554"
SIZE=73805267
def paeth(a,b,c):
    p=a+b-c; x,y,z=abs(p-a),abs(p-b),abs(p-c)
    return a if x<=y and x<=z else b if y<=z else c

def pixels(data,box,page):
    assert data[:8]==b"\x89PNG\r\n\x1a\n"
    w,h,depth,color,comp,fil,inter=struct.unpack(">IIBBBBB",data[16:29])
    assert depth==8 and color in (2,6) and (comp,fil,inter)==(0,0,0)
    assert 0<w<=2048 and 0<h<=4096
    n=3 if color==2 else 4
    x0,y0,x1,y1=box
    x0,x1=max(0,x0),min(w,x1);y0,y1=max(0,y0),min(h,y1)
    assert x1>x0 and y1>y0
    expected=tuple((page*k)%256 for k in (23,41,71))
    off=8;chunks=[]
    while off<len(data):
        size=struct.unpack_from(">I",data,off)[0]
        kind=data[off+4:off+8];body=data[off+8:off+8+size]
        assert len(body)==size and zlib.crc32(kind+body)==struct.unpack_from(">I",data,off+8+size)[0]
        off+=12+size
        if kind==b"IDAT":chunks.append(body)
    raw=zlib.decompress(b"".join(chunks));stride=w*n
    assert len(raw)==h*(stride+1)
    prev=bytearray(stride);hits=0
    for y in range(y1):
        q=y*(stride+1);f=raw[q];line=bytearray(raw[q+1:q+1+stride]);assert f<=4
        if f:
            for i in range(stride):
                a=line[i-n] if i>=n else 0;b=prev[i];c=prev[i-n] if i>=n else 0
                line[i]=(line[i]+(a if f==1 else b if f==2 else (a+b)//2 if f==3 else paeth(a,b,c)))&255
        if y>=y0:
            for x in range(x0,x1):
                i=x*n
                if all(abs(line[i+j]-expected[j])<=3 for j in range(3)):hits+=1
        prev=line
    area=(x1-x0)*(y1-y0)
    assert hits>=20000 and hits/area>=0.50, f"Wrong/missing page {page}: {hits}/{area}"
    return dict(page=page,rgb=expected,area=area,hits=hits,roi=[x0,y0,x1,y1],sha256=hashlib.sha256(data).hexdigest())

def selftest():
    def chunk(k,b):return struct.pack(">I",len(b))+k+b+struct.pack(">I",zlib.crc32(k+b))
    def img(page):
        rgb=bytes((page*k)%256 for k in (23,41,71))
        return b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">IIBBBBB",200,200,8,2,0,0,0))+chunk(b"IDAT",zlib.compress((b"\0"+rgb*200)*200))+chunk(b"IEND",b"")
    for p in (1,2,109,110):assert pixels(img(p),(0,0,200,200),p)["hits"]==40000
    for box,p in [((0,0,200,200),2),((0,0,10,10),1)]:
        try:pixels(img(1),box,p)
        except AssertionError:pass
        else:raise AssertionError("Invalid color or tiny bounds accepted")
    print("PASS pixel oracle 4 positive / 2 negative")

def screenshot(a,adb):
    active=adb("shell","dumpsys","activity","activities")
    assert any(PACKAGE+"/" in line and ("mResumedActivity" in line or "topResumedActivity" in line) for line in active.splitlines()),"Synthetic app not resumed"
    return subprocess.run([a.adb,"-P",str(a.adb_port),"-s",a.serial,"exec-out","screencap","-p"],check=True,capture_output=True,timeout=30).stdout

def ci_preflight(a,report,adb):
    assert sys.platform=="linux" and os.environ.get("GITHUB_ACTIONS")=="true" and os.environ.get("CI")=="true"
    assert os.environ["GITHUB_REPOSITORY"]=="brickbuildersit-sudo/brick-bookhaven" and os.environ["GITHUB_REF"]=="refs/heads/refactor/r50.5-engineering"
    assert a.adb_port==5037 and a.serial==SERIAL and a.avd_name=="BookHavenCBZCI35" and a.package_name==PACKAGE
    devices=subprocess.check_output([a.adb,"-P","5037","devices"],text=True).strip().splitlines()
    assert devices==["List of devices attached",SERIAL+"\tdevice"],devices
    props={k:adb("shell","getprop",k) for k in ("ro.kernel.qemu","ro.build.type","ro.debuggable","ro.build.version.sdk","sys.boot_completed")}
    assert props=={"ro.kernel.qemu":"1","ro.build.type":"user","ro.debuggable":"0","ro.build.version.sdk":"35","sys.boot_completed":"1"},props
    assert not "package:" in adb("shell","pm","path",PACKAGE,check=False)
    assert len(re.findall(r"account\s*\{",adb("shell","dumpsys","account"),re.I))==0,"Nonempty emulator accounts"
    adb("shell","cmd","connectivity","airplane-mode","enable")
    adb("shell","svc","wifi","disable");adb("shell","svc","data","disable")
    assert adb("shell","settings","get","global","airplane_mode_on")=="1"
    # This is a disposable GitHub runner; retain scoped numeric diagnostics
    # without changing app timing, security state or any physical device.
    adb("logcat","-b","main","-G","4M")
    buffer=adb("logcat","-b","main","-g")
    assert re.search(r"main:\s+ring buffer is (?:4(?:\.0+)? MiB|4096 KiB|4194304 B)",buffer),"Diagnostic main buffer not verified"
    report["diagnosticLogBuffer"]="4MiB"
    report["ci_device"]=dict(props,serial=SERIAL,airplaneMode=True)
    report["exact_git_head"]=subprocess.check_output(["git","rev-parse","HEAD"],text=True).strip()
    app=pathlib.Path(os.environ["GITHUB_WORKSPACE"])/"cbz-app-source"
    report["exact_app_revision"]=subprocess.check_output(["git","-C",str(app),"rev-parse","HEAD"],text=True).strip()
    assert report["exact_app_revision"]=="ee1231c97c93a7f904b96ace986de5ffe62b0538"

def ci_verify_installed(a,report,adb):
    path=adb("shell","pm","path",PACKAGE)
    assert path.startswith("package:") and "\n" not in path
    assert adb("shell","sha256sum",path.removeprefix("package:")).split()[0]==a.sha256.lower()
    report["installed_exact_sha"]="PASS"

def ci_verify_page(a,report,box,page,adb):
    started=time.monotonic()
    for _ in range(5):
        raw=screenshot(a,adb)
        try:r=pixels(raw,box,page);break
        except AssertionError as exc:last=str(exc);time.sleep(1)
    else:raise AssertionError(last)
    r["oracle_capture_ms"]=round((time.monotonic()-started)*1000)
    r["pid"]=adb("shell","pidof",PACKAGE);assert r["pid"].isdecimal()
    items=report.setdefault("ci_pixels",[]);items.append(r)
    report_path=pathlib.Path(a.report)
    prefix=report_path.stem.removesuffix("-runtime")+"-" if report_path.stem.startswith("arm-") else ""
    report_path.with_name(f"{prefix}page-{len(items)}-{page}.png").write_bytes(raw)

def ci_trace(a,report,adb):
    pid=adb("shell","pidof",PACKAGE,check=False)
    if not pid.isdecimal():return
    # Only allowlisted synthetic phase names, known operations and elapsed timestamp.
    trace=adb("logcat","-d","-v","threadtime","--pid="+pid,"-s","BH_CBZ_SAF","BH_SAF")
    events=[]
    for row in trace.splitlines():
        match=re.fullmatch(r"(\d\d-\d\d \d\d:\d\d:\d\d\.\d+)\s+\d+\s+\d+\s+[ID] (BH_CBZ_SAF|BH_SAF)\s*:\s*([A-Za-z0-9_ -]{1,160})",row)
        if match:events.append(dict(timestamp=match[1],tag=match[2],phase=match[3]))
    report.setdefault("saf_diagnostic",[]).append(dict(pid=pid,events=events))
    phase_report=_phase["parse"](adb("logcat","-d","-v","threadtime","--pid="+pid,"-s","BH_CBZ_PHASE"))
    phase_report["summary"]=_phase["summary"](phase_report)
    report.setdefault("cbz_phase_diagnostic",[]).append(dict(pid=pid,**phase_report))

    logs=adb("logcat","-d","--pid="+pid,"-s","BH_NATIVE_RANGE")
    windows=[(int(x),int(y)) for x,y in re.findall(r"OPEN_WINDOW (\d+) (\d+)\s*$",logs,re.M)]
    assert all(0<=x<SIZE and 0<y<=4*1024*1024 and x+y<=SIZE for x,y in windows),"Out-of-bounds range trace"
    report.setdefault("ci_trace",[]).append(dict(pid=pid,window_count=len(windows),max_length=max((y for x,y in windows),default=0),windows=windows))
def ci_assert_admission(a,report,adb):
    process=adb("shell","pidof",PACKAGE);assert process.isdecimal()
    raw=adb("logcat","-d","--pid="+process,"-s","BH_CBZ_SAF")
    assert report.get("saf_picker_oracle",{}).get("status")=="SELECTED_EXACT","No actual SAF receipt"
    assert report.get("commit_oracle",{}).get("verified")=="PASS" and _commit["classify"](raw)["status"]=="CONFIRMED","No exact reconciled COMMITTED receipt"
    phases=[len(re.findall(r"BH_CBZ_SAF:\s*"+x+r"\s*$",raw,re.M)) for x in ("PREP_BEGIN","HASH_PROOF_DONE","READY_RANGE")]
    assert phases==[1,1,1],"Exact native preparation receipt missing"
    report["saf_picker_oracle"]["nativePreparation"]="PASS"
    grants=[int(x) for x in re.findall(r"BH_CBZ_SAF wire-ack-libraryIssueSelectedRange (\d+)\s*$",raw,re.M)]
    send=re.findall(r"BH_CBZ_SAF importer-submit (\d+)\s*$",raw,re.M)
    seal=re.findall(r"BH_CBZ_SAF wire-ack-librarySealSelectedRange (\d+)\s*$",raw,re.M)
    commit=re.findall(r"BH_CBZ_SAF wire-ack-libraryStartLargeImport (\d+)\s*$",raw,re.M)
    report["admission"]={"grants":len(grants),"submitMs":int(send[0]) if len(send)==1 else None,"sealMs":int(seal[0]) if len(seal)==1 else None,"startImportAckMs":int(commit[0]) if len(commit)==1 else None}
    assert len(grants)==113 and len(send)==len(seal)==len(commit)==1,"Fresh fused admission grants/seal/start unconfirmed"
    assert int(send[0])<=grants[0]<=grants[-1]<=int(seal[0])<=int(commit[0]),"Admission phase ordering"
    report["admission"]["verified"]="PASS"

def ci_cleanup(a,report,adb):
    if report.get("installed_exact_sha")=="PASS":
        try:ci_trace(a,report,adb)
        except Exception as exc:report["ci_trace_error"]=str(exc)[:200]
        if report.get("error"):
            try:pathlib.Path(a.report).with_name("first-failure.png").write_bytes(screenshot(a,adb))
            except Exception:pass

def ci_room_library(chooser,label,tap,clock=time.monotonic):
    """The room interaction can navigate directly or display a radial action.
    Prefer the terminal chooser; never tap a redundant intermediate control.
    Preserve the historical 30-second radial wait bound.
    """
    deadline=clock()+30
    while clock()<deadline:
        if label(chooser,seconds=1):return
        action=label("Abrir biblioteca",seconds=1)
        if action:
            if not label(chooser,seconds=1):tap(action)
            return
    raise RuntimeError("Neither the library chooser nor its radial action appeared")

def test_library_transition():
    def scenario(states,expected):
        now=[0];taps=[];calls=[];ticks=iter(states);current=[set()]
        def clock():now[0]+=1;return now[0]
        def label(name,seconds):
            calls.append(name)
            if name=="Elegir archivo QA":
                try:current[0]=next(ticks)
                except StopIteration:pass
            return name if name in current[0] else None
        ci_room_library("Elegir archivo QA",label,taps.append,clock)
        assert taps==expected,(calls,taps)
    scenario([{"Elegir archivo QA"}],[]) # exact observed screenshot
    scenario([set(),{"Elegir archivo QA"}],[]) # asynchronously reached library
    scenario([{"Abrir biblioteca"},{"Abrir biblioteca"}],["Abrir biblioteca"])
    scenario([{"Abrir biblioteca"},{"Elegir archivo QA"}],[]) # destination wins race
    scenario([{"Abrir biblioteca","Elegir archivo QA"}],[]) # both visible
    now=[0]
    def clock():now[0]+=1;return now[0]
    try:ci_room_library("Elegir archivo QA",lambda *a,**k:None,lambda _:None,clock)
    except RuntimeError:pass
    else:raise AssertionError("Missing library should fail")
    print("PASS idempotent transition: direct/delayed/radial/race/both/absent (6 cases)")

def patch(src):
    edits=[
        ('assert a.adb and a.adb_port==5039 and a.serial=="emulator-5580" and a.avd_name=="BookHavenLab35","Private AVD only"','ci_preflight(a,report,adb)'),
        ('assert "Success" in adb("install",a.apk);installed=True','assert "Success" in adb("install",a.apk);installed=True;ci_verify_installed(a,report,adb)'),
        ('    wait_label("Página "+str(n),exact=True)','    box=wait_label("Página "+str(n),exact=True);ci_verify_page(a,report,box,n,adb)'),
        ('        assert item,"Synthetic CBZ provider document not visible";tap(item)','        assert item,"Synthetic CBZ provider document not visible";ci_pick_exact(a,report,adb)'),
        ('        if a.large_range_cbz:wait_label("Abrir ficha de "+large_profile["title"],seconds=240)','        if a.large_range_cbz:ci_wait_commit(a,report,adb,label);ci_assert_admission(a,report,adb)'),
        ('    if not label(chooser,seconds=2):\n        room=label("Interactuar con Librero",seconds=3)\n        if room:tap(room);tap(wait_label("Abrir biblioteca"))\n        else:tap(wait_label("Biblioteca"))\n    wait_label(chooser)', '    if not label(chooser,seconds=2):\n        room=label("Interactuar con Librero",seconds=3)\n        if room:tap(room);ci_room_library(chooser,label,tap)\n        else:tap(wait_label("Biblioteca"))\n    wait_label(chooser)'),
        ('def cold():\n    adb("shell","am","force-stop",PACKAGE)','def cold():\n    ci_trace(a,report,adb);report["ci_pre_cold_pid"]=adb("shell","pidof",PACKAGE)\n    adb("shell","am","force-stop",PACKAGE)'),
        ('    if installed:report["cleanup"]=', '    ci_cleanup(a,report,adb)\n    if installed:report["cleanup"]=')
    ]
    for old,new in edits:
        assert src.count(old)==1,"Historical runner preimage mismatch: "+old
        src=src.replace(old,new)
    return src

def main():
    r=pathlib.Path(os.environ["RUNNER_TEMP"])/"bh-cbz-ci"
    ev=r.parent/"bh-cbz-evidence"
    report=json.loads((r/"stage/build-report.json").read_text())
    assert report["package"]==PACKAGE and report["permissions"]==[] and report["compile"]=="PASS"
    bt=r/"sdk/build-tools/35.0.1"
    # Portable builder searches the actual build-tools subdir; require one match.
    aapt=list((r/"sdk").rglob("aapt2"));sign=list((r/"sdk").rglob("apksigner"))
    assert len(aapt)==len(sign)==1
    original=pathlib.Path(os.environ["GITHUB_WORKSPACE"])/"cbz-app-source/labs/native-durable-media/game-vertical/run-native-game-avd.py"
    selftest();_phase["selftest"]();_commit["selftest"]()
    sys.argv=[str(original),"--apk",str(r/"stage/NativeGameLab.apk"),"--sha256",report["sha256"],"--aapt2",str(aapt[0]),"--apksigner",str(sign[0]),"--signer-sha256",report["signerSha256"],"--report",str(ev/"native-report.json"),"--adb",shutil.which("adb"),"--adb-port","5037","--serial",SERIAL,"--avd-name","BookHavenCBZCI35","--package-name",PACKAGE,"--cbz","--range-cbz","--large-range-cbz","--large-range-hundred","--saf"]
    scope=dict(globals(),__file__=str(original),__name__="__main__")
    exec(compile(patch(original.read_text()),str(original),"exec"),scope)
    result=json.loads((ev/"native-report.json").read_text())
    assert not result.get("error") and not result.get("ci_trace_error")
    assert [x["page"] for x in result["ci_pixels"]]==[1,2,110,109,110,110]
    assert result["ci_pixels"][-1]["pid"]!=result["ci_pre_cold_pid"]
    assert sum(x["window_count"] for x in result["ci_trace"])>0
    print("PASS exact runtime, independent page pixels, cold PID and bounded trace; NOT a latency benchmark")

if __name__=="__main__":
    if sys.argv[1:]==["--selftest"]:
        selftest();test_library_transition(); original=pathlib.Path(__file__).resolve().parents[1]/"native-durable-media/game-vertical/run-native-game-avd.py"
        compile(patch(original.read_text()),str(original),"exec")
        print("PASS exact historical runner patch preimage")
    else:main()
