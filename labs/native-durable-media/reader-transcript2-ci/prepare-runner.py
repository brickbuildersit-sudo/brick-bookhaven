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
sub('assert a.adb and a.adb_port==5039 and a.serial=="emulator-5580" and a.avd_name=="BookHavenLab35","Private AVD only"','''assert os.environ.get("GITHUB_ACTIONS")=="true" and os.environ.get("CI")=="true" and os.environ.get("GITHUB_REPOSITORY")=="brickbuildersit-sudo/brick-bookhaven" and os.environ.get("GITHUB_REF")=="refs/heads/refactor/r50.5-engineering"
    assert a.adb and a.adb_port==5037 and a.serial=="emulator-5554" and a.avd_name=="BookHavenReaderTranscript2CI35" and PACKAGE=="org.brick.bookhaven.nativegamelab65","Exact isolated CI only"
    assert run_cmd([a.adb,"-P","5037","devices"]).stdout.strip().splitlines()==["List of devices attached",a.serial+"\\tdevice"]
    assert adb("shell","getprop","ro.build.type")=="user" and adb("shell","getprop","ro.debuggable")=="0"
    assert not re.search(r"account\\s*\\{",adb("shell","dumpsys","account"),re.I)
    adb("shell","cmd","connectivity","airplane-mode","enable");adb("shell","svc","wifi","disable");adb("shell","svc","data","disable")
    assert adb("shell","settings","get","global","airplane_mode_on")=="1"''')
sub('assert fixtures==expected, "Unexpected fixture"','''assert fixtures==expected, "Unexpected fixture"
        assert hashlib.sha256(z.read("assets/fixtures/new.pdf")).hexdigest()=="fd6be46baa4fb552d27f1578aaaae5cffb571496a4da73c97b6e031a1a188296"''')
sub('installed=False\ntry:',(lab/'runtime-flow.py').read_text()+'\ninstalled=False\ntry:')
start=s.index('        elif a.transcript:\n');end=s.index('        elif a.large_range_pdf:',start)
s=s[:start]+'        elif a.transcript:actual_transcript2_flow()\n'+s[end:]
start=s.index('elif a.transcript and not a.verify_only:\n');end=s.index('elif a.cover and not a.verify_only:',start)
s=s[:start]+'elif a.transcript and not a.verify_only:\n    required=["archive","manifest","signature","boot","digital","saf_original","headphones_demand","pause","completed","cold"]\n'+s[end:]
sub('        preflight()','''        preflight()
        report["source_checkpoint"]="324ba803a19015c5e2b627b9d7881860e3672c29 exact staged transcript2 overlay"
        report["revision"]=os.environ["GITHUB_SHA"]''')
sub('assert "Success" in adb("install",a.apk);installed=True','''assert "Success" in adb("install",a.apk);installed=True
            installed_path=adb("shell","pm","path",PACKAGE)
            assert installed_path.startswith("package:") and "\\n" not in installed_path and adb("shell","sha256sum",installed_path.removeprefix("package:")).split()[0]==a.sha256.lower()
            report["installed_sha"]=a.sha256.lower()''')
out.write_text(s)
