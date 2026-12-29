import importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location("runner",Path(__file__).with_name("run-lane.py"));r=importlib.util.module_from_spec(spec);spec.loader.exec_module(r)
def deny(fn):
 try:fn()
 except RuntimeError:return
 raise AssertionError("Unexpected acceptance")
base=["G17_WINDOW_LEAKED_HANDLE_FRAME_BEFORE_DENIED","DENY_FRAME","DENY_PROTOCOL","DENY_PROTOCOL","ALLOW_OPEN","DENY_PROTOCOL"]
tail=["G17_WINDOW_LEAKED_HANDLE_FRAME_AFTER_DENIED","DENY_FRAME","DENY_GRANT","G17_WINDOW_REOPEN_DENIED","G17_WINDOW_PROBE_PASS"]
positive=base+["ALLOW_WINDOW"]*3+["ALLOW_CLOSE","G17_WINDOW_EXACT_BYTES_PASS"]+tail
cancel=base+["ALLOW_WINDOW","FIXTURE_SECOND_READ_STARTED","ALLOW_CANCEL","DENY_WINDOW","G17_WINDOW_CANCEL_PASS"]+tail
expiry=base+["ALLOW_WINDOW","FIXTURE_SECOND_READ_STARTED","FIXTURE_LEASE_EXPIRED","DENY_WINDOW","G17_WINDOW_EXPIRY_PASS"]+tail
negative=base+["DENY_PROTOCOL"]+["DENY_GRANT"]*6+["ALLOW_WINDOW","ALLOW_CANCEL","G17_WINDOW_NEGATIVE_PASS"]+tail
for mode,c in [("positive",positive),("cancel",cancel),("expiry",expiry),("negative",negative)]:
 assert r.validate_binary(mode,c)=="PASS"
 deny(lambda:c and r.validate_binary(mode,[x for x in c if x!="DENY_FRAME"]))
 deny(lambda:c and r.validate_binary(mode,c+["ALLOW_OPEN"]))
 deny(lambda:c and r.validate_binary(mode,c+["ALLOW_WINDOW"]))
 denial=[x for x in cancel if x!="FIXTURE_SECOND_READ_STARTED"];deny(lambda:r.validate_binary("cancel",denial))
deny(lambda:r.validate_binary("expiry",[x for x in expiry if x!="FIXTURE_LEASE_EXPIRED"]))
assert r.validate_binary("unsupported",["G17_WINDOW_FORCED_UNSUPPORTED_PASS"])=="UNSUPPORTED_EXPLICIT"
deny(lambda:r.validate_binary("unsupported",["ALLOW_OPEN","G17_WINDOW_FORCED_UNSUPPORTED_PASS"]))
fbase=["G17_PRINCIPAL_CHILD_REQUEST","ALLOW_OPEN","ALLOW_CANCEL","G17_PRINCIPAL_PARENT_CANCEL","G17_PRINCIPAL_PROBE_DONE"]
shared=fbase+["G17_PRINCIPAL_CHILD_DIRECT_ATTEMPT","G17_PRINCIPAL_CHILD_BORROW_ATTEMPT","DENY_FRAME","G17_PRINCIPAL_SHARED_BORROW_ACCEPTED"]
assert r.validate_frame("shared",shared)=="SHARED_PRINCIPAL_BORROW_ACCEPTED_LIMITATION"
deny(lambda:r.validate_frame("shared",shared+["G17_PRINCIPAL_PARENT_OPEN"]))
unobserved=[x for x in shared if x!="G17_PRINCIPAL_SHARED_BORROW_ACCEPTED"]+["G17_PRINCIPAL_SHARED_BORROW_UNOBSERVED","G17_PRINCIPAL_PARENT_OPEN"]
deny(lambda:r.validate_frame("shared",unobserved))
assert r.validate_frame("shared",unobserved+["DENY_FRAME"])=="DIRECT_AND_BORROWED_ENDPOINT_FRAME_DENIED_OBSERVED"
opaque=fbase+["G17_PRINCIPAL_OPAQUE_DENIED","G17_PRINCIPAL_PARENT_OPEN"]
assert r.validate_frame("opaque",opaque)=="OPAQUE_PARENT_DENIED"
deny(lambda:r.validate_frame("opaque",opaque+["G17_PRINCIPAL_CHILD_BORROW_ATTEMPT"]))
blocked=[x for x in fbase if x!="G17_PRINCIPAL_CHILD_REQUEST"]+["G17_PRINCIPAL_CSP_BLOCKED","G17_PRINCIPAL_PARENT_OPEN"]
assert r.validate_frame("blocked",blocked)=="CSP_FRAME_BLOCKED"
deny(lambda:r.validate_frame("blocked",blocked+["G17_PRINCIPAL_CHILD_REQUEST"]))
calls=[]
def fake(*args):
 calls.append(args)
 return {("emu","avd","name"):"BookHavenLabCI35\nOK",("shell","getprop","ro.kernel.qemu"):"1",("shell","getprop","ro.debuggable"):"0",("shell","getprop","ro.build.type"):"user",("shell","getprop","ro.build.version.sdk"):"35",("shell","settings","get","global","airplane_mode_on"):"1",("shell","settings","get","global","wifi_on"):"0",("shell","settings","get","global","mobile_data"):"0"}[args]
deny(lambda:r.validate_target("physical123","BookHavenLabCI35",fake));assert not calls
deny(lambda:r.validate_target("emulator-5554","WrongAVD",fake));assert not calls
r.validate_target("emulator-5554","BookHavenLabCI35",fake)
deny(lambda:r.validate_target("emulator-5554","BookHavenLabCI35",lambda *a:"1" if a[-1]=="mobile_data" else fake(*a)))
def log(tag,text):return "12-29 19:32:16.001  3499  3501 I "+tag+": "+text
lines=[log("BH_G17_WINDOW",x) for x in ("DENY_FRAME","G17_WINDOW_EXACT_BYTES_PASS","ALLOW_WINDOW","G17_WINDOW_PROBE_PASS","G17_PRINCIPAL_PROBE_DONE")]
assert r.parse_codes("\n".join(lines))==["DENY_FRAME","G17_WINDOW_EXACT_BYTES_PASS","ALLOW_WINDOW","G17_WINDOW_PROBE_PASS","G17_PRINCIPAL_PROBE_DONE"]
malformed=[log("OTHER_TAG","G17_WINDOW_PROBE_PASS"),log("BH_G17_WINDOW","G17_WINDOW_PROBE_PASS extra"),log("BH_G17_WINDOW","G17_WINDOW_PRIVATE_TOKEN"),log("BH_G17_WINDOW","G18_WINDOW_PROBE_PASS"),log("BH_G17_WINDOW","G17_WINDOW_PROBE_PASS_123"),log("BH_G17_WINDOW","ALLOW_WINDOW_99"),"BH_G17_WINDOW: G17_WINDOW_PROBE_PASS","12-29 19:32:16.001  3499  3501 W BH_G17_WINDOW: G17_WINDOW_PROBE_PASS"]
assert r.parse_codes("\n".join(malformed))==[]
print("PASS exact threadtime G17 digit witnesses and native enums; foreign tag, malformed/digit suffix and unknown witness rejected")
print("PASS native oracle positives and negatives, missing/duplicate/reordered evidence rejected, physical/wrong AVD refused before adb, offline guard")
