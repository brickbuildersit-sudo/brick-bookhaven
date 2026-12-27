#!/usr/bin/env python3
"""Run synthetic lab ONLY on an explicitly named emulator; never a physical phone."""
import argparse, json, pathlib, subprocess, time
p=argparse.ArgumentParser();p.add_argument('--adb',default='adb');p.add_argument('--adb-port',type=int,required=True);p.add_argument('--avd-name',required=True);p.add_argument('--serial',required=True);p.add_argument('--apk',required=True);p.add_argument('--report',required=True)
a=p.parse_args();pkg='org.brick.bookhaven.labbridge';act=pkg+'/.BridgeLabActivity'
if not a.serial.startswith('emulator-'): raise SystemExit('Refuse non-emulator serial')
def adb(*args,check=True):return subprocess.run([a.adb,'-P',str(a.adb_port),'-s',a.serial,*args],check=check,capture_output=True,text=True).stdout.strip()
if adb('shell','getprop','ro.kernel.qemu')!='1' and adb('shell','getprop','ro.boot.qemu')!='1':raise SystemExit('Refuse non-AVD device')
if adb('emu','avd','name').splitlines()[0].strip()!=a.avd_name:raise SystemExit('Refuse unexpected AVD profile')
if adb('shell','getprop','sys.boot_completed')!='1':raise SystemExit('AVD not booted')
if adb('shell','pm','path',pkg,check=False).startswith('package:'):raise SystemExit('Existing laboratory package; do not overwrite/remove')
report={'package':pkg,'serial':a.serial,'api':adb('shell','getprop','ro.build.version.sdk'),'runtime':'NOT_RUN'}
def logs(pid):return adb('logcat','-d','--pid='+pid,'-s','BH_G17:I','AndroidRuntime:E','*:S',check=False)
def wait_log(markers,seconds=25):
    stop=time.monotonic()+seconds;out=''
    while time.monotonic()<stop:
        pid=adb('shell','pidof',pkg,check=False).split()
        if pid:
            out=logs(pid[0])
            if 'FATAL EXCEPTION' in out:return out
            if all(m in out for m in markers):return out
            if 'FEATURE_DENIED' in out and 'FEATURE_DENIED' not in markers:return out
        time.sleep(.35)
    return out
installed=False
try:
    install=adb('install',str(pathlib.Path(a.apk).resolve()));installed='Success' in install
    if not installed:raise RuntimeError('Lab install failed')
    adb('shell','am','start','-W','-n',act)
    expected=['ALLOW_SNAPSHOT','DENY_FRAME','DENY_TOKEN','DENY_OPERATION','DENY_SIZE','WRONG_ORIGIN_ABSENT','OPAQUE_ORIGIN_ABSENT','FRAME_ATTEMPTED','DROP_STALE','PASS_PHASE2']
    out=wait_log(expected)
    missing=[x for x in expected if x not in out]
    bad=[x for x in ['WRONG_ORIGIN_EXPOSED','OPAQUE_ORIGIN_EXPOSED','FATAL EXCEPTION','FEATURE_DENIED'] if x in out]
    report['normal']={'missing':missing,'forbidden':bad,'logs':out,'pass':not missing and not bad and out.count('DENY_TOKEN')>=2}
    adb('shell','am','force-stop',pkg);adb('shell','am','start','-W','-n',act,'--ez','forceUnsupported','true')
    unsupported=wait_log(['FEATURE_DENIED'],8)
    report['forced_unsupported']={'logs':unsupported,'pass':'FEATURE_DENIED' in unsupported and 'ALLOW_SNAPSHOT' not in unsupported and 'FATAL EXCEPTION' not in unsupported}
    report['runtime']='PASS' if report['normal']['pass'] and report['forced_unsupported']['pass'] else 'FAIL'
finally:
    if installed:report['cleanup']='retained lab package and evidence; no uninstall'
    pathlib.Path(a.report).write_text(json.dumps(report,indent=2,ensure_ascii=False)+'\n')
print(report['runtime'])
if report['runtime']!='PASS':raise SystemExit(1)
