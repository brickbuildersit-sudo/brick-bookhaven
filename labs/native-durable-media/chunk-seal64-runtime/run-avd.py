"""Exact synthetic APK only, refuses physical devices, preexisting app and signer mismatch."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
import time
import xml.etree.ElementTree as ET

PKG='org.brick.bookhaven.chunkseal64lab'
ACTIVITY=PKG+'/org.brick.bookhaven.r13.ChunkRuntimeActivity'
PHASE='CHUNK_PHASE1'
DONE='CHUNK_PASS'
FAIL='CHUNK_FAIL'

def command(args, timeout=30):
    proc=subprocess.run(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,timeout=timeout)
    if proc.returncode:
        raise RuntimeError('Command failed: '+args[0]+' '+str(proc.returncode))
    return proc.stdout.strip()

def main():
    p=argparse.ArgumentParser()
    p.add_argument('--adb',required=True)
    p.add_argument('--adb-port',required=True,type=int)
    p.add_argument('--serial',required=True)
    p.add_argument('--avd-name',required=True)
    p.add_argument('--apk',required=True)
    p.add_argument('--sha256',required=True)
    p.add_argument('--aapt2',required=True)
    p.add_argument('--apksigner',required=True)
    p.add_argument('--signer-sha256',required=True)
    p.add_argument('--report',required=True)
    p.add_argument('--revision',required=True)
    a=p.parse_args()
    report=Path(a.report)
    if report.exists() or not report.parent.is_dir():raise RuntimeError('Fresh report path required')
    result={'status':'NOT_RUN','apkSha256':a.sha256,'package':PKG,'revision':a.revision}
    save=lambda:report.write_text(json.dumps(result,indent=2)+'\n')
    def adb(*args,**kwargs):return command([a.adb,'-P',str(a.adb_port),'-s',a.serial,*args],**kwargs)
    def prop(name):return adb('shell','getprop',name)
    def pid():
        proc=subprocess.run([a.adb,'-P',str(a.adb_port),'-s',a.serial,'shell','pidof',PKG],stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,timeout=15)
        if proc.returncode==1 and not proc.stdout.strip():return None
        if proc.returncode!=0 or not re.fullmatch(r'\d+',proc.stdout.strip()):raise RuntimeError('Ambiguous lab process')
        return proc.stdout.strip()
    def await_marker(marker,deadline=240):
        end=time.monotonic()+deadline
        while time.monotonic()<end:
            process=pid()
            if process:
                logs=adb('logcat','-d','--pid='+process,'-v','brief','-s','BH_CHUNK_SEAL:V','*:S')
                if FAIL in logs or 'FAIL native' in logs:
                    result['failureProcess']=process;result['failureLog']=logs[-10000:]
                    raise RuntimeError('Lab explicitly failed')
                if marker in logs:return process,logs[-16000:]
            time.sleep(1)
        raise RuntimeError('Marker missing: '+marker)
    def visible(marker):
        end=time.monotonic()+20
        while time.monotonic()<end:
            try:
                adb('shell','uiautomator','dump','--compressed','/sdcard/bh-chunkseal64-qa.xml',timeout=15)
                root=ET.fromstring(adb('shell','cat','/sdcard/bh-chunkseal64-qa.xml',timeout=10))
                for node in root.iter('node'):
                    if node.get('package')==PKG and marker in node.get('text',''):
                        return node.get('text')
            except (RuntimeError,ET.ParseError,subprocess.TimeoutExpired):
                pass
            time.sleep(.5)
        raise RuntimeError('Expected visible marker missing: '+marker)
    try:
        bytes_=Path(a.apk).read_bytes()
        if hashlib.sha256(bytes_).hexdigest()!=a.sha256.lower():raise RuntimeError('APK hash mismatch')
        package=command([a.aapt2,'dump','badging',a.apk])
        if not re.search(r"^package: name='"+re.escape(PKG)+r"'",package,re.M):raise RuntimeError('Unexpected APK package')
        if 'uses-permission' in command([a.aapt2,'dump','permissions',a.apk]):raise RuntimeError('Unexpected APK permissions')
        sign=command([a.apksigner,'verify','--verbose','--print-certs',a.apk])
        if 'Verified using v2 scheme (APK Signature Scheme v2): true' not in sign or 'Verified using v3 scheme (APK Signature Scheme v3): true' not in sign or 'certificate SHA-256 digest: '+a.signer_sha256.lower() not in sign:raise RuntimeError('Signer mismatch')
        if not a.serial.startswith('emulator-') or prop('sys.boot_completed')!='1' or ('1' not in (prop('ro.kernel.qemu'),prop('ro.boot.qemu'))) or prop('ro.build.version.sdk')!='35' or prop('ro.build.type')!='user' or prop('ro.debuggable')!='0' or adb('emu','avd','name').splitlines()[0]!=a.avd_name:raise RuntimeError('Not exact approved emulator')
        if PKG in adb('shell','pm','list','packages',PKG).splitlines() or 'package:'+PKG in adb('shell','pm','list','packages',PKG).splitlines():raise RuntimeError('Existing lab package protected')
        if pid() is not None:raise RuntimeError('Existing lab process protected')
        result.update(status='RUNNING',device={'api':prop('ro.build.version.sdk'),'type':prop('ro.build.type'),'qemu':True,'avd':a.avd_name});save()
        if 'Success' not in adb('install',a.apk,timeout=90):raise RuntimeError('Install not proven')
        installed=adb('shell','pm','path',PKG)
        if not installed.startswith('package:') or '\n' in installed:raise RuntimeError('Unexpected installed APK paths')
        if adb('shell','sha256sum',installed.removeprefix('package:')).split()[0]!=a.sha256:raise RuntimeError('Installed bytes mismatch')
        start=adb('shell','am','start','-W','-n',ACTIVITY)
        if 'Status: ok' not in start:raise RuntimeError('Launch failed')
        first,logs=await_marker(PHASE);result['first']={'pid':first,'log':logs,'visible':visible(PHASE)};save()
        # Only precisely the package installed by this run; no uninstall, no emulator/global state changes.
        adb('shell','am','force-stop',PKG)
        if pid() is not None:raise RuntimeError('Force-stop PID did not disappear')
        start=adb('shell','am','start','-W','-n',ACTIVITY)
        if 'Status: ok' not in start:raise RuntimeError('Relaunch failed')
        second,logs=await_marker('CHUNK_PHASE2')
        if first==second:raise RuntimeError('Cold process not witnessed')
        result['second']={'pid':second,'log':logs,'visible':visible('CHUNK_PHASE2')};save()
        adb('shell','am','force-stop',PKG)
        if pid() is not None:raise RuntimeError('Second force-stop PID did not disappear')
        start=adb('shell','am','start','-W','-n',ACTIVITY)
        if 'Status: ok' not in start:raise RuntimeError('Final relaunch failed')
        third,logs=await_marker(DONE)
        if third in (first,second):raise RuntimeError('Final cold process not witnessed')
        result['third']={'pid':third,'log':logs,'visible':visible(DONE)};save()
        for phase in ('first','second','third'):
            log=result[phase]['log']
            if log.count('FIXTURE_WORKER_PRIMARY')!=1 or 'STAGE_RECOVERY_TESTS_COMPLETE' not in log:raise RuntimeError('Worker/recovery evidence missing')
        rx=r'SEALED page=(\d+) bytes=(\d+) digest=([a-f0-9]{64}) receipt=([a-f0-9]{64})'
        original=re.findall(rx,result['second']['log']);cold=re.findall(rx,result['third']['log'])
        if [r[0] for r in original]!=['1','2','3','4'] or original!=cold:raise RuntimeError('Final cold receipt/digest mismatch')
        if [int(r[1]) for r in cold]!=[912144,62864,779,153]:raise RuntimeError('Logical page byte length mismatch')
        result['pages']=[dict(page=int(p),bytes=int(n),digest=d,receipt=r) for p,n,d,r in cold]
        result['status']='PASS';save()
    except Exception as failure:
        if result['status']=='RUNNING':result['status']='FAIL'
        result['error']=str(failure);save();raise

if __name__=='__main__':main()
