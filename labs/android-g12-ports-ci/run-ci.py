#!/usr/bin/env python3
"""Disposable CI AVD only. Direct native ports, no personal or system logs."""
import os, sys, subprocess, time, pathlib, re, json, hashlib, xml.etree.ElementTree as ET
if os.environ.get("GITHUB_ACTIONS")!="true":raise SystemExit("CI isolated only")
serial=os.environ.get("ANDROID_SERIAL","")
if not re.fullmatch(r"emulator-[0-9]+",serial):raise SystemExit("Explicit emulator required")
root=pathlib.Path(os.environ["RUNNER_TEMP"])/"bh-g12-port"
evidence=pathlib.Path(os.environ["RUNNER_TEMP"])/"bh-g12-port-evidence"
apk=root/"build/G12-PortProbe.apk";bt=root/"sdk/android-15"
pkg="org.brick.bookhaven.g12portprobe";comp=pkg+"/org.brick.bookhaven.r13.G12ProbeActivity"
report={"scope":"Android native diagnostic ports only; no WebView/real user/real network/audio acoustic/installer or G12 gate", "checks":{}, "runtime":"NOT_RUN"}
def adb(*args,timeout=30):
 return subprocess.check_output(["adb","-s",serial,*args],text=True,stderr=subprocess.STDOUT,timeout=timeout).strip()
def require(condition,msg):
 if not condition:raise RuntimeError(msg)
def step(name,fn):
 try:fn();report["checks"][name]="PASS"
 except Exception as ex:report["checks"][name]="FAIL: "+str(ex)[:160]
def find(text=None,kind=None,seconds=12):
 deadline=time.monotonic()+seconds
 while time.monotonic()<deadline:
  try:
   adb("shell","uiautomator","dump","/sdcard/g12-portprobe-ui.xml")
   xml=adb("shell","cat","/sdcard/g12-portprobe-ui.xml")
   for node in ET.fromstring(xml).iter("node"):
    if node.get("package")!=pkg:continue
    if kind and not node.get("class","").endswith(kind):continue
    if text is not None and node.get("text","")!=text and node.get("content-desc","")!=text:continue
    if node.get("enabled","true")!="true":continue
    b=[int(x) for x in re.findall(r"\d+",node.get("bounds",""))]
    if len(b)==4 and b[2]>b[0] and b[3]>b[1]:return b
  except (subprocess.CalledProcessError,subprocess.TimeoutExpired,ET.ParseError):pass
  # Only swipe within the isolated package's visible scroll area, only after UI dump showed package nodes.
  if 'package="'+pkg+'"' in locals().get("xml",""):
   adb("shell","input","swipe","390","1430","390","430","500")
  time.sleep(.3)
 raise RuntimeError("Control absent: "+str(text or kind))
def tap(text,kind=None):
 x,y,z,w=find(text,kind);adb("shell","input","tap",str((x+z)//2),str((y+w)//2))
def top():
 # Only current verified app; reset scroll without mutating app data.
 for _ in range(4):adb("shell","input","swipe","390","450","390","1430","300")
def logs():
 pid=adb("shell","pidof",pkg);require(re.fullmatch(r"\d+",pid),"Own PID missing")
 return adb("logcat","-d","--pid="+pid,"-s","BH_G12_PORT:I","*:S")
def wait_log(pattern,start,seconds=30):
 limit=time.monotonic()+seconds
 while time.monotonic()<limit:
  v=logs()[start:];m=re.search(pattern,v)
  if m:return m.group(0)
  time.sleep(.25)
 raise RuntimeError("Missing sanitized marker "+pattern)
def click_wait(label,pattern,seconds=30):
 before=len(logs());top();tap(label);return wait_log(pattern,before,seconds)
def select(mode):
 click_wait("Fixture "+mode,"fixture_mode="+mode)
def checkstate(state):
 click_wait("Check","update_state="+state+" ");time.sleep(.7)
def link():
 before=len(logs());top();tap("Link fixture (G12-fixture-only)")
 tap(None,"EditText");adb("shell","input","text","G12-fixture-only");tap("Vincular")
 wait_log("update_state=available linked=true installed=7001",before,30);time.sleep(.7)
def download(state,cancel=False):
 before=len(logs());top();tap("Download fixture")
 # App native confirmation expected when radio is offline, never type into another package.
 tap("Continuar")
 wait_log("update_state=downloading",before,20)
 if cancel:
  top();tap("Cancel")
 wait_log("update_state="+state+" ",before,35);time.sleep(.6)
 if state=="ready":require("update_verified_ready=true" in logs()[before:],"Archive not verified")
try:
 require(adb("emu","avd","name").splitlines()[0].strip()=="BookHavenLabCI35","Named AVD mismatch")
 props={k:adb("shell","getprop",k) for k in ["ro.build.type","ro.debuggable","ro.build.version.sdk","ro.kernel.qemu","sys.boot_completed"]}
 require(props=={"ro.build.type":"user","ro.debuggable":"0","ro.build.version.sdk":"35","ro.kernel.qemu":"1","sys.boot_completed":"1"},"Device properties mismatch")
 report["properties"]=props
 require(("package:"+pkg) not in adb("shell","pm","list","packages",pkg).splitlines(),"Refusing existing package")
 perms=subprocess.check_output([str(bt/"aapt2"),"dump","permissions",str(apk)],text=True).strip().splitlines()
 require(perms==["package: "+pkg,"uses-permission: name='android.permission.ACCESS_NETWORK_STATE'"],"Unexpected manifest permission")
 report["apk_sha256"]=hashlib.sha256(apk.read_bytes()).hexdigest()
 sig=subprocess.check_output([str(bt/"apksigner"),"verify","--verbose","--print-certs",str(apk)],text=True)
 require("Verified using v2 scheme (APK Signature Scheme v2): true" in sig and "Verified using v3 scheme (APK Signature Scheme v3): true" in sig,"Signer schemes")
 report["signer"]=re.search(r"Signer #1 certificate SHA-256 digest: ([a-f0-9]{64})",sig).group(1)
 adb("shell","cmd","connectivity","airplane-mode","enable");adb("shell","svc","wifi","disable");adb("shell","svc","data","disable")
 report["radio_settings"]={k:adb("shell","settings","get","global",k) for k in ["airplane_mode_on","wifi_on","mobile_data"]}
 # TTS system service may have its own permission: skip voice unless radio state exact. The probe itself has no INTERNET.
 offline=report["radio_settings"]=={"airplane_mode_on":"1","wifi_on":"0","mobile_data":"0"}
 adb("install",str(apk),timeout=90);report["runtime"]="RUN"
 adb("shell","am","start","-W","-n",comp)
 wait_log("G12_PORT_PROBE_READY",0,30)
 step("music_media_player_applied_gain",lambda:click_wait("Music sequence (synthetic tone)","music_track_change PASS",40))
 for label,lang in [("Speak offline Spanish","es"),("Speak offline English","en")]:
  if not offline:report["checks"]["tts_"+lang]="NOT_RUN: radio isolation unconfirmed";continue
  try:
   state=click_wait(label,"tts_"+lang+" NOT_RUN [a-zA-Z_]+|tts_requested language=[a-zA-Z0-9-]+",18)
   if "NOT_RUN" in state:report["checks"]["tts_"+lang]=state
   else:
    # Explicit callback from new request, not a prior utterance.
    v=logs();k=v.rfind("tts_requested language=")
    wait_log("tts_start observed",k,25);wait_log("tts_end observed",k,25);report["checks"]["tts_"+lang]="PASS: native start/end callbacks only"
  except Exception as ex:report["checks"]["tts_"+lang]="FAIL: "+str(ex)[:140]
 step("initial_unlinked",lambda:require("update_state=unlinked" in logs(),"Initial unlinked absent"))
 step("link_fixture",link)
 for mode,state in [("BAD_METADATA","error"),("STALE","current"),("BAD_HASH","available")]:
  step("metadata_"+mode,lambda mode=mode,state=state:(select(mode),checkstate(state)))
 step("wrong_hash_no_ready",lambda:download("error"))
 step("auth_denied_unlinked",lambda:(select("AUTH_DENIED"),checkstate("unlinked")))
 step("relink_fixture",lambda:(select("GOOD"),link()))
 # Slow cancellation is bounded but UI driver can be slower than archive; do not relabel a race.
 step("slow_cancel",lambda:(select("SLOW"),checkstate("available"),download("available",True)))
 step("good_verified_download",lambda:(select("GOOD"),checkstate("available"),download("ready")))
except Exception as ex:report["fatal"]=type(ex).__name__+": "+str(ex)[:160]
finally:
 report["acoustic"]="NOT_RUN";report["actual_install"]="NOT_RUN";report["gate"]="PARTIAL"
 try:
  # Store only fixed own app log markers with no credentials, IDs or arbitrary log text.
  markers=[]
  for line in logs().splitlines():
   if "BH_G12_PORT" not in line:continue
   text=line.split("BH_G12_PORT:",1)[-1].strip()
   if re.fullmatch(r"[A-Za-z0-9_ .:=()/-]{1,200}",text):markers.append(text)
  report["markers"]=markers
 except Exception: pass
 evidence.mkdir(exist_ok=True);(evidence/"port-runtime.json").write_text(json.dumps(report,indent=2))
 print(json.dumps(report,indent=2))
if report.get("fatal") or any(v.startswith("FAIL") for v in report["checks"].values()):sys.exit(1)
