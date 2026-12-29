#!/usr/bin/env python3
"""Adapt the exact previously successful strict offline oracle to the two UID-isolated fixtures.
Only the disposable AVD/package identities differ; all radio/network/route predicates remain exact.
No raw account, routes, settings, identifiers or device dumps retained.
"""
import argparse,hashlib,importlib.util,json,os,pathlib,re,subprocess,sys
ORACLE_SHA="d42ef9b1fd9c03e7a232a8cec2377f5085863cc5327b69335345e071ed49afee"
AVD="BookHavenLabCI35"
PACKAGES=("org.brick.bookhaven.g17drivewindow","org.brick.bookhaven.g17frameprincipal")
def check(v,tag):
 if not v:raise RuntimeError(tag)
def permission(env,serial,avd):
 return (env.get("GITHUB_ACTIONS")=="true" and env.get("RUNNER_ENVIRONMENT")=="github-hosted" and env.get("GITHUB_REPOSITORY")=="brickbuildersit-sudo/brick-bookhaven" and env.get("GITHUB_REF")=="refs/heads/refactor/r50.5-engineering" and re.fullmatch(r"emulator-[0-9]+",serial) is not None and avd==AVD)
def finite(value):
 return value if value in ("0","1","null") else "other"
def load_oracle(root):
 p=pathlib.Path(root)/"labs/g17-base-ci/offline-oracle.py"
 check(hashlib.sha256(p.read_bytes()).hexdigest()==ORACLE_SHA,"OFFLINE_ORACLE_SOURCE_DRIFT")
 spec=importlib.util.spec_from_file_location("exact_offline_oracle",p);module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module
def preflight(serial,setup,call,oracle,receipt):
 devices=call("ADB_DEVICES","devices",scoped=False)
 check([line.split() for line in devices.splitlines()[1:] if line.strip()]==[[serial,"device"]],"ONE_CI_DEVICE_REQUIRED")
 name=call("AVD_IDENTITY","emu","avd","name").splitlines();check(bool(name) and name[0].strip()==AVD,"WRONG_AVD")
 props=tuple(call("DEVICE_PROP","shell","getprop",k) for k in oracle.PROPS);check(props==oracle.IDENTITY,"WRONG_ANDROID_IDENTITY")
 count=oracle.account_count(call("ACCOUNT_COUNT","shell","dumpsys","account"));receipt["account_count"]=count;check(count==0,"ACCOUNT_PRESENT")
 check(not call("FORWARD_LIST","forward","--list",scoped=False),"PREEXISTING_FORWARD")
 check(not call("REVERSE_LIST","reverse","--list"),"PREEXISTING_REVERSE")
 receipt["forward_count"]=0;receipt["reverse_count"]=0
 if setup:
  for pkg in PACKAGES:check(("package:"+pkg) not in call("PACKAGE_LIST","shell","pm","list","packages",pkg).splitlines(),"PREEXISTING_FIXTURE_PACKAGE")
 receipt["device"]={"avd":AVD,"api":35,"user_build":True,"emulator":True}
 receipt["initial_radio"]={k:finite(call("RADIO_SETTING","shell","settings","get","global",k)) for k in ("airplane_mode_on","wifi_on","mobile_data","mobile_data_always_on","device_provisioning_mobile_data")}
 try:receipt["initial_connectivity"]=oracle.connectivity(call("CONNECTIVITY_STATE","shell","dumpsys","connectivity"))
 except oracle.OracleError:receipt["initial_connectivity"]="UNKNOWN"
def main():
 p=argparse.ArgumentParser()
 for k in ("source-root","adb","serial","avd","report"):p.add_argument("--"+k,required=True)
 p.add_argument("--setup",action="store_true");a=p.parse_args();dest=pathlib.Path(a.report);check(not dest.exists(),"NEW_REPORT_REQUIRED")
 receipt={"scope":"isolated two-package G17 disposable API35 smoke; shared exact offline predicates; no real data/network","mode":"setup" if a.setup else "read_only","status":"FAIL","oracle_source_sha256":ORACLE_SHA}
 legacy=dest.with_name(dest.stem+"-exact-oracle.json");check(not legacy.exists(),"NEW_ORACLE_REPORT_REQUIRED")
 def call(label,*args,scoped=True):
  argv=[a.adb]+(["-s",a.serial] if scoped else [])+list(args)
  try:r=subprocess.run(argv,capture_output=True,text=True,timeout=10)
  except subprocess.TimeoutExpired:raise RuntimeError(label+"_TIMEOUT") from None
  check(r.returncode==0,label+"_EXIT_"+str(r.returncode));check(not r.stderr.strip(),label+"_STDERR");return r.stdout.strip()
 try:
  check(permission(os.environ,a.serial,a.avd),"EXACT_EPHEMERAL_CI_ONLY")
  oracle=load_oracle(a.source_root);preflight(a.serial,a.setup,call,oracle,receipt)
  # Reuse exact successful parser, setup commands and qualification. Only package/AVD identities are adapted.
  oracle.AVD=AVD;oracle.PKG=PACKAGES[0]
  old=sys.argv
  try:
   sys.argv=[str(pathlib.Path(a.source_root)/"labs/g17-base-ci/offline-oracle.py"),"--adb",a.adb,"--serial",a.serial,"--report",str(legacy)]+(["--setup"] if a.setup else [])
   oracle.main()
  finally:sys.argv=old
  observed=json.loads(legacy.read_text());check(observed["status"]=="PASS" and len(observed["observations"])>=2 and observed["observations"][-1]==observed["observations"][-2] and oracle.qualifies(observed["observations"][-1]),"TWO_STABLE_OFFLINE_REQUIRED")
  # Exact parser module has a legacy static scope label; actual adapted AVD identity in its device record is authoritative.
  check(observed["device"]["avd"]==AVD and observed["device"]["account_count"]==0,"EXACT_ORACLE_IDENTITY_MISMATCH")
  receipt["status"]="PASS"
 except Exception as e:
  tag=str(e)
  receipt["failure"]=tag if isinstance(e,RuntimeError) and re.fullmatch(r"[A-Za-z0-9_]{1,100}",tag) else "UNEXPECTED_"+type(e).__name__
 finally:
  receipt["exact_oracle_report"]=legacy.name if legacy.exists() else None
  dest.parent.mkdir(parents=True,exist_ok=True);dest.write_text(json.dumps(receipt,indent=2)+"\n")
 print(json.dumps(receipt,indent=2));return 0 if receipt["status"]=="PASS" else 1
if __name__=="__main__":raise SystemExit(main())
