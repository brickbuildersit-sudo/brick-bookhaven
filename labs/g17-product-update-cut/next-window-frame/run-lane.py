#!/usr/bin/env python3
"""Strict disposable API35 user AVD runner; no CDP, UI input, real accounts, or installation on other devices."""
import argparse,hashlib,json,os,pathlib,re,subprocess,time,zipfile
CONFIG={
 "binary":("org.brick.bookhaven.g17drivewindow","org.brick.bookhaven.r13.WindowProbeActivity","binaryMode",("positive","cancel","expiry","negative","unsupported"),{"index.html","frame.html","frame.mjs","fixture.mjs","drive-window-port.mjs"}),
 "frame":("org.brick.bookhaven.g17frameprincipal","org.brick.bookhaven.r13.WindowPrincipalProbeActivity","principalMode",("shared","opaque","blocked"),{"principal.html","principal.mjs","principal-child.html","principal-child.mjs"}),
}
# Exact finite synthetic native/UI witness set; prefix with G17 contains digits.
# Never retain arbitrary console text or unknown suffixes.
WITNESS_CODES=frozenset({
 "DENY_INACTIVE","DENY_FRAME","DENY_ORIGIN","DENY_PROTOCOL","DENY_GRANT","DENY_WINDOW",
 "ALLOW_OPEN","ALLOW_WINDOW","ALLOW_CLOSE","ALLOW_CANCEL",
 "FIXTURE_SECOND_READ_STARTED","FIXTURE_LEASE_EXPIRED",
 "G17_WINDOW_LEAKED_HANDLE_FRAME_BEFORE_DENIED","G17_WINDOW_LEAKED_HANDLE_FRAME_AFTER_DENIED",
 "G17_WINDOW_FORCED_UNSUPPORTED_PASS","G17_WINDOW_FEATURE_UNAVAILABLE","G17_WINDOW_NEGATIVE_PASS",
 "G17_WINDOW_CANCEL_PASS","G17_WINDOW_EXPIRY_PASS","G17_WINDOW_EXACT_BYTES_PASS",
 "G17_WINDOW_REOPEN_DENIED","G17_WINDOW_PROBE_PASS","G17_WINDOW_PROBE_FAIL",
 "G17_PRINCIPAL_FEATURE_UNAVAILABLE","G17_PRINCIPAL_CHILD_REQUEST",
 "G17_PRINCIPAL_CHILD_DIRECT_ATTEMPT","G17_PRINCIPAL_CHILD_BORROW_ATTEMPT",
 "G17_PRINCIPAL_CSP_BLOCKED","G17_PRINCIPAL_OPAQUE_DENIED","G17_PRINCIPAL_SHARED_BORROW_ACCEPTED",
 "G17_PRINCIPAL_SHARED_BORROW_REJECTED","G17_PRINCIPAL_SHARED_BORROW_UNOBSERVED",
 "G17_PRINCIPAL_PARENT_OPEN","G17_PRINCIPAL_PARENT_CANCEL","G17_PRINCIPAL_PROBE_DONE","G17_PRINCIPAL_PROBE_FAIL",
})
def parse_codes(raw):
 result=[]
 for line in raw.splitlines():
  m=re.fullmatch(r"\d{2}-\d{2} \d{2}:\d{2}:\d{2}\.\d{3}\s+\d+\s+\d+\s+I\s+BH_G17_WINDOW: ([A-Z0-9_]+)",line)
  if m and m.group(1) in WITNESS_CODES:result.append(m.group(1))
 return result
def check(value,msg):
 if not value:raise RuntimeError(msg)
def require(codes,*tags):
 for tag in tags:check(tag in codes,"Missing "+tag)
def count(codes,tag,n):
 check(codes.count(tag)==n,"Unexpected count "+tag)
def before(codes,a,b):
 require(codes,a,b);check(codes.index(a)<codes.index(b),"Unexpected ordering "+a+" / "+b)
def validate_binary(mode,c):
 if mode=="unsupported":
  require(c,"G17_WINDOW_FORCED_UNSUPPORTED_PASS");check(not any(x.startswith(("ALLOW_","DENY_","FIXTURE_")) for x in c),"Unsupported native command");return "UNSUPPORTED_EXPLICIT"
 require(c,"G17_WINDOW_PROBE_PASS","G17_WINDOW_LEAKED_HANDLE_FRAME_BEFORE_DENIED","G17_WINDOW_LEAKED_HANDLE_FRAME_AFTER_DENIED","G17_WINDOW_REOPEN_DENIED")
 count(c,"DENY_FRAME",2);count(c,"ALLOW_OPEN",1)
 check(c.count("DENY_PROTOCOL")>=3 and c.count("DENY_GRANT")>=1,"Protocol/revoked grant denial missing")
 if mode=="positive":
  require(c,"G17_WINDOW_EXACT_BYTES_PASS");count(c,"ALLOW_WINDOW",3);count(c,"ALLOW_CLOSE",1);count(c,"ALLOW_CANCEL",0);count(c,"DENY_WINDOW",0)
 elif mode=="cancel":
  require(c,"G17_WINDOW_CANCEL_PASS","DENY_WINDOW");count(c,"ALLOW_WINDOW",1);count(c,"ALLOW_CANCEL",1);count(c,"ALLOW_CLOSE",0)
  before(c,"FIXTURE_SECOND_READ_STARTED","ALLOW_CANCEL");before(c,"ALLOW_WINDOW","ALLOW_CANCEL");before(c,"ALLOW_CANCEL","DENY_WINDOW")
 elif mode=="expiry":
  require(c,"G17_WINDOW_EXPIRY_PASS","DENY_WINDOW");count(c,"ALLOW_WINDOW",1);count(c,"ALLOW_CANCEL",0);count(c,"ALLOW_CLOSE",0)
  before(c,"FIXTURE_SECOND_READ_STARTED","FIXTURE_LEASE_EXPIRED");before(c,"FIXTURE_LEASE_EXPIRED","DENY_WINDOW")
 elif mode=="negative":
  require(c,"G17_WINDOW_NEGATIVE_PASS");count(c,"ALLOW_WINDOW",1);count(c,"ALLOW_CANCEL",1);count(c,"ALLOW_CLOSE",0)
  # In dedicated negative mode there is no replay-open from the positive port.
  check(c.count("DENY_PROTOCOL")>=4 and c.count("DENY_GRANT")>=7,"Owner/generation/replay/offset/size/revocation negatives missing")
 else:raise RuntimeError("Unknown binary mode")
 return "PASS"
def validate_frame(mode,c):
 require(c,"G17_PRINCIPAL_PROBE_DONE","G17_PRINCIPAL_PARENT_CANCEL");count(c,"ALLOW_OPEN",1);count(c,"ALLOW_CANCEL",1)
 check("G17_PRINCIPAL_FEATURE_UNAVAILABLE" not in c,"Feature unavailable")
 if mode=="shared":
  require(c,"G17_PRINCIPAL_CHILD_REQUEST","G17_PRINCIPAL_CHILD_DIRECT_ATTEMPT","G17_PRINCIPAL_CHILD_BORROW_ATTEMPT","DENY_FRAME")
  outcomes=[x for x in c if x in {"G17_PRINCIPAL_SHARED_BORROW_ACCEPTED","G17_PRINCIPAL_SHARED_BORROW_REJECTED","G17_PRINCIPAL_SHARED_BORROW_UNOBSERVED"}]
  check(len(outcomes)==1,"Borrowed endpoint outcome ambiguous")
  if outcomes[0].endswith("ACCEPTED"):
   count(c,"DENY_FRAME",1);count(c,"G17_PRINCIPAL_PARENT_OPEN",0);return "SHARED_PRINCIPAL_BORROW_ACCEPTED_LIMITATION"
  require(c,"G17_PRINCIPAL_PARENT_OPEN")
  if outcomes[0].endswith("UNOBSERVED"):
   count(c,"DENY_FRAME",2);return "DIRECT_AND_BORROWED_ENDPOINT_FRAME_DENIED_OBSERVED"
  require(c,"DENY_GRANT");return "BORROWED_ENDPOINT_EXPLICITLY_REJECTED"
 if mode=="opaque":
  require(c,"G17_PRINCIPAL_CHILD_REQUEST","G17_PRINCIPAL_OPAQUE_DENIED","G17_PRINCIPAL_PARENT_OPEN");count(c,"G17_PRINCIPAL_CHILD_DIRECT_ATTEMPT",0);count(c,"G17_PRINCIPAL_CHILD_BORROW_ATTEMPT",0);return "OPAQUE_PARENT_DENIED"
 if mode=="blocked":
  require(c,"G17_PRINCIPAL_CSP_BLOCKED","G17_PRINCIPAL_PARENT_OPEN");count(c,"G17_PRINCIPAL_CHILD_REQUEST",0);count(c,"G17_PRINCIPAL_CHILD_DIRECT_ATTEMPT",0);count(c,"G17_PRINCIPAL_CHILD_BORROW_ATTEMPT",0);return "CSP_FRAME_BLOCKED"
 raise RuntimeError("Unknown frame mode")
def validate_target(serial,avd,cmd):
 check(re.fullmatch(r"emulator-[0-9]+",serial),"Physical target refused");check(avd=="BookHavenLabCI35","AVD name refused")
 check(cmd("emu","avd","name").splitlines()[0].strip()==avd,"AVD mismatch")
 prop=lambda name:cmd("shell","getprop",name).strip()
 check(prop("ro.kernel.qemu")=="1" and prop("ro.debuggable")=="0" and prop("ro.build.type")=="user" and prop("ro.build.version.sdk")=="35","Not disposable API35 user AVD")
 setting=lambda name:cmd("shell","settings","get","global",name).strip()
 check(setting("airplane_mode_on")=="1" and setting("wifi_on")=="0" and setting("mobile_data")=="0","AVD not offline")
def main():
 p=argparse.ArgumentParser()
 for n in ("adb","serial","avd-name","aapt2","apk-dir","binary-sha256","frame-sha256","report-dir","source-root"):p.add_argument("--"+n,required=True)
 a=p.parse_args();dest=pathlib.Path(a.report_dir);dest.mkdir(parents=True,exist_ok=False);base=[a.adb,"-s",a.serial]
 report={"result":"FAIL","scope":"synthetic permissionless frame principal and Drive binary fixtures, no persistence/provider/production","observations":[],"packages":[]}
 def cmd(*args,binary=False,timeout=30):return subprocess.check_output([*base,*args],timeout=timeout,text=not binary,stderr=subprocess.STDOUT)
 def foreground(pkg):
  top=[x for x in cmd("shell","dumpsys","activity","activities").splitlines() if "topResumedActivity" in x or "mResumedActivity" in x]
  return any(pkg in x for x in top)
 def pidof(pkg):
  try:return cmd("shell","pidof",pkg).strip()
  except subprocess.CalledProcessError:return ""
 def codes(pid):
  return parse_codes(cmd("logcat","--pid="+pid,"-d","-v","threadtime","-s","BH_G17_WINDOW:I","*:S"))
 def offline_check(label,setup=False):
  path=dest/("offline-"+label+".json")
  argv=[os.sys.executable,str(pathlib.Path(__file__).with_name("offline-lane.py")),"--source-root",a.source_root,"--adb",a.adb,"--serial",a.serial,"--avd",a.avd_name,"--report",str(path)]
  if setup:argv.append("--setup")
  try:result=subprocess.run(argv,capture_output=True,text=True,timeout=100)
  except subprocess.TimeoutExpired:raise RuntimeError("STRICT_OFFLINE_"+label.upper()+"_TIMEOUT") from None
  check(result.returncode==0,"STRICT_OFFLINE_"+label.upper()+"_FAILED")
  check(json.loads(path.read_text()).get("status")=="PASS","STRICT_OFFLINE_RECEIPT_MISSING")
 def until(pid,terminal):
  for _ in range(180):
   c=codes(pid)
   if terminal in c or any("PROBE_FAIL" in x or "FEATURE_UNAVAILABLE" in x for x in c):return c
   time.sleep(.5)
  return codes(pid)
 try:
  check(os.environ.get("GITHUB_ACTIONS")=="true" and os.environ.get("RUNNER_ENVIRONMENT")=="github-hosted","Disposable hosted CI required")
  offline_check("setup",setup=True)
  validate_target(a.serial,a.avd_name,cmd)
  for arm,(pkg,activity,extra,modes,assets) in CONFIG.items():
   offline_check("preinstall-"+arm)
   check(pkg not in cmd("shell","pm","list","packages",pkg),"Existing package refused")
   apk=pathlib.Path(a.apk_dir)/arm/"probe.apk";digest=getattr(a,arm+"_sha256")
   check(re.fullmatch("[a-f0-9]{64}",digest) and hashlib.sha256(apk.read_bytes()).hexdigest()==digest,"APK digest mismatch")
   check(subprocess.check_output([a.aapt2,"dump","permissions",str(apk)],text=True).strip()=="package: "+pkg,"Unexpected permissions/package")
   with zipfile.ZipFile(apk) as z:
    names=z.namelist();check(len(names)==len(set(names)) and z.testzip() is None,"Invalid APK ZIP")
    check({n for n in names if n.startswith("assets/")}=={"assets/prototype/"+n for n in assets},"Unexpected bundled assets")
   check("Success" in cmd("install",str(apk),timeout=90),"Install failed")
   installed=cmd("shell","pm","path",pkg).strip().removeprefix("package:")
   check(installed.startswith("/data/app/") and "\n" not in installed,"Installed package path mismatch")
   check(cmd("shell","sha256sum",installed).split()[0]==digest,"Installed APK mismatch")
   report["packages"].append({"package":pkg,"sha256":digest})
   previous=""
   for mode in modes:
    validate_target(a.serial,a.avd_name,cmd);cmd("shell","am","force-stop",pkg)
    for _ in range(20):
     if not pidof(pkg):break
     time.sleep(.25)
    check(not pidof(pkg),"Previous process not stopped")
    start=cmd("shell","am","start","-W","-n",pkg+"/"+activity,"--es",extra,mode);check("Status: ok" in start,"Activity launch failed")
    pid=pidof(pkg);check(re.fullmatch("[0-9]+",pid) and pid!=previous,"Fresh exact package PID missing");previous=pid
    terminal="G17_PRINCIPAL_PROBE_DONE" if arm=="frame" else "G17_WINDOW_FORCED_UNSUPPORTED_PASS" if mode=="unsupported" else "G17_WINDOW_PROBE_PASS"
    c=until(pid,terminal);entry={"arm":arm,"mode":mode,"pid":pid,"codes":c};report["observations"].append(entry)
    check(foreground(pkg),"Fixture not foreground at terminal")
    (dest/(arm+"-"+mode+".png")).write_bytes(cmd("exec-out","screencap","-p",binary=True))
    check(not any("PROBE_FAIL" in x or "FEATURE_UNAVAILABLE" in x for x in c),"Fixture terminal failure")
    entry["outcome"]=validate_binary(mode,c) if arm=="binary" else validate_frame(mode,c)
   offline_check("after-"+arm)
  report["result"]="PASS"
 except Exception as e:report["failure"]=str(e)[:250]
 finally:(dest/"report.json").write_text(json.dumps(report,indent=2)+"\n")
 print(json.dumps(report,indent=2));return 0 if report["result"]=="PASS" else 1
if __name__=="__main__":raise SystemExit(main())
