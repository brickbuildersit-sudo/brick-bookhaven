#!/usr/bin/env python3
import hashlib,pathlib,sys
source=pathlib.Path(sys.argv[1]);lab=pathlib.Path(__file__).resolve().parent;out=pathlib.Path(sys.argv[2])
assert hashlib.sha256(source.read_bytes()).hexdigest()=='5873b15f701402f72c45a2723a8f128f5adce2aed08f9e1e02e3cf3e7c15a9f0'
s=source.read_text()
def sub(a,b):
    global s
    assert s.count(a)==1,a[:100]
    s=s.replace(a,b)
sub('import argparse, hashlib, json, pathlib, re, struct, subprocess, time, zipfile, xml.etree.ElementTree as ET','import argparse, hashlib, json, os, pathlib, re, struct, subprocess, time, zipfile, xml.etree.ElementTree as ET')
sub('"org.brick.bookhaven.nativegamelab33"],default=PACKAGE)','"org.brick.bookhaven.nativegamelab33","org.brick.bookhaven.nativegamelab65"],default=PACKAGE)')
preflight_start=s.index('def preflight():\n');preflight_end=s.index('def find(',preflight_start)
s=s[:preflight_start]+'''def preflight():
    common_begin("DEVICE_PREFLIGHT")
    assert os.environ.get("GITHUB_ACTIONS")=="true" and os.environ.get("CI")=="true" and os.environ.get("GITHUB_REPOSITORY")=="brickbuildersit-sudo/brick-bookhaven" and os.environ.get("GITHUB_REF")=="refs/heads/refactor/r50.5-engineering"
    assert a.adb and a.adb_port==5037 and a.serial=="emulator-5554" and a.avd_name=="BookHavenReaderTranscript2CI35" and PACKAGE=="org.brick.bookhaven.nativegamelab65" and a.transcript and a.saf and not a.resume_transcript and not a.transcript_kill,"Exact isolated CI only"
    common_setup() # exact provider/device/account/absence/forward witness before radio mutation
    existing=dh.offline.settings_rows(adb("shell","settings","list","global"))
    adb("shell","cmd","connectivity","airplane-mode","enable");adb("shell","cmd","wifi","set-wifi-enabled","disabled");adb("shell","cmd","phone","data","disable")
    for key in sorted(set(existing)|{"mobile_data","mobile_data_always_on","device_provisioning_mobile_data"}):adb("shell","settings","put","global",key,"0")
    adb("shell","cmd","phone","data","disable")
'''+s[preflight_end:]
sub('assert fixtures==expected, "Unexpected fixture"','''assert fixtures==expected, "Unexpected fixture"
        assert hashlib.sha256(z.read("assets/fixtures/new.pdf")).hexdigest()=="fd6be46baa4fb552d27f1578aaaae5cffb571496a4da73c97b6e031a1a188296"''')
sub('installed=False\ntry:',(lab/'runtime-flow.py').read_text()+'\n'+(lab/'common-flow.py').read_text()+'\ninstalled=False\ntry:')
start=s.index('        elif a.transcript:\n');end=s.index('        elif a.large_range_pdf:',start)
s=s[:start]+'        elif a.transcript:actual_transcript2_flow()\n'+s[end:]
start=s.index('elif a.transcript and not a.verify_only:\n');end=s.index('elif a.cover and not a.verify_only:',start)
s=s[:start]+'elif a.transcript and not a.verify_only:\n    required=["archive","manifest","signature","boot","digital","saf_original","headphones_demand","pause","completed","cold"]\n'+s[end:]
sub('        preflight()','''        preflight();common_prepare()
        report["source_checkpoint"]="324ba803a19015c5e2b627b9d7881860e3672c29 exact staged transcript2 overlay"
        report["revision"]=os.environ["GITHUB_SHA"]''')
sub('assert "Success" in adb("install",a.apk);installed=True','''common_begin("INSTALL");assert "Success" in adb("install",a.apk);installed=True
            installed_witness=common_device.witness_installed(PACKAGE);report["installed_sha"]=installed_witness["apkSha256"]
            common_pass("INSTALL",installed_witness);common_begin("BOOT_UI")''')
sub('    verify_apk()','    common_begin("APK_ARCHIVE");verify_apk();common_pass("APK_ARCHIVE",{"archive":report["archive"],"manifest":report["manifest"],"signature":report["signature"],"apkSha256":a.sha256.lower()})')
sub('except Exception as e:report["error"]=type(e).__name__+": "+str(e)[:200]','except Exception as e:\n    report["error"]=type(e).__name__+": "+str(e)[:200];common_failure(e)')
sub('finally:\n    if installed:', 'finally:\n    common.write(pathlib.Path(a.report).parent/"common-outcome.json")\n    if installed:')
sub('if any(report.get(k)!="PASS" for k in required):raise SystemExit(1)','if any(report.get(k)!="PASS" for k in required) or common.exit_code()!=0:raise SystemExit(1)')
out.write_text(s)
