import importlib.util,sys
from pathlib import Path
spec=importlib.util.spec_from_file_location("wrapper",Path(__file__).with_name("offline-lane.py"));w=importlib.util.module_from_spec(spec);spec.loader.exec_module(w)
o=w.load_oracle(sys.argv[1]);o.self_test()
env={"GITHUB_ACTIONS":"true","RUNNER_ENVIRONMENT":"github-hosted","GITHUB_REPOSITORY":"brickbuildersit-sudo/brick-bookhaven","GITHUB_REF":"refs/heads/refactor/r50.5-engineering"}
assert w.permission(env,"emulator-5554",w.AVD)
assert not w.permission(env,"physical-123",w.AVD)
assert not w.permission(env,"emulator-5554","OtherAVD")
for key in env:assert not w.permission({**env,key:"wrong"},"emulator-5554",w.AVD)
assert w.finite("private-unexpected-value")=="other" and w.finite("null")=="null"
base={
 ("devices",):"List of devices attached\nemulator-5554 device",
 ("emu","avd","name"):w.AVD+"\nOK",
 ("shell","dumpsys","account"):"User 0:\n  Accounts: 0",
 ("forward","--list"):"",
 ("reverse","--list"):"",
 ("shell","dumpsys","connectivity"):"Active default network: none\nCurrent Networks:\nStatus for known UIDs:",
}
for k,v in zip(o.PROPS,o.IDENTITY):base[("shell","getprop",k)]=v
for pkg in w.PACKAGES:base[("shell","pm","list","packages",pkg)]=""
for k,v in zip(("airplane_mode_on","wifi_on","mobile_data","mobile_data_always_on","device_provisioning_mobile_data"),("1","0","null","unknown","0")):base[("shell","settings","get","global",k)]=v
def run(overrides=None,setup=True):
 d={**base,**(overrides or {})};receipt={};calls=[]
 def fake(label,*args,scoped=True):calls.append((label,args,scoped));return d[args]
 w.preflight("emulator-5554",setup,fake,o,receipt);return receipt,calls
r,calls=run();assert r["initial_radio"]["mobile_data"]=="null" and r["initial_radio"]["mobile_data_always_on"]=="other" and r["account_count"]==0 and r["forward_count"]==r["reverse_count"]==0
assert "unknown" not in str(r) and "Accounts:" not in str(r)
def deny(changed,setup=True):
 try:run(changed,setup)
 except RuntimeError:return
 raise AssertionError("Unexpected preflight acceptance")
for bad in [
 {("devices",):"List of devices attached\nemulator-5554 device\nother device"},
 {("emu","avd","name"):"Other"},
 {("shell","getprop","ro.debuggable"):"1"},
 {("shell","getprop","sys.boot_completed"):"0"},
 {("shell","dumpsys","account"):"User 0:\n Accounts: 1"},
 {("shell","dumpsys","account"):"Unknown account service"},
 {("forward","--list"):"existing"},
 {("reverse","--list"):"existing"},
 *[{("shell","pm","list","packages",pkg):"package:"+pkg} for pkg in w.PACKAGES],
]:deny(bad)
r,c=run({("shell","pm","list","packages",w.PACKAGES[0]):"package:"+w.PACKAGES[0]},setup=False);assert not any(label=="PACKAGE_LIST" for label,_,_ in c)
print("PASS strict exact oracle SHA/parser, finite initial radio, hosted identity, physical/wrong AVD/repo/ref, multiple device/account/forward/reverse/preexisting fixture negatives")
