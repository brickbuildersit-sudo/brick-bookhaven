#!/usr/bin/env python3
"""User-build emulator evidence only; no physical-device, production or coverage claim."""
import os, pathlib, subprocess, json, re, hashlib, time
r=pathlib.Path(os.environ['BH_UI_RUNNER_ROOT'])
e=pathlib.Path(os.environ['BH_UI_EVIDENCE'])
serial=os.environ['ANDROID_SERIAL']
pkg='org.brick.bookhaven.nativegamelab56'
base=['adb','-s',serial]
report={'scope':'synthetic isolated Android emulator, actual Maestro CLI; no private media, official APK, physical or gate score claim','revision':subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),'preflight':'NOT_RUN','install':'NOT_RUN','boot_and_library':'NOT_RUN','import_and_reader':'NOT_RUN','cold_reopen':'NOT_RUN','cdp_after_warm':'NOT_RUN','cdp_after_cold':'NOT_RUN'}
def adb(*args,check=True):return subprocess.run([*base,*args],check=check,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=60).stdout.decode(errors='replace').strip()
def save(): (e/'runtime.json').write_text(json.dumps(report,indent=2)+'\n')
def screen(label):
    try:
        raw=subprocess.run([*base,'exec-out','screencap','-p'],check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=15).stdout
        assert raw.startswith(b'\x89PNG\r\n\x1a\n')
        # Screen captured only when foreground is the synthetic lab.
        if pkg in adb('shell','dumpsys','activity','activities'):
            (e/(label+'.png')).write_bytes(raw)
            report[label+'_sha256']=hashlib.sha256(raw).hexdigest()
    except Exception:
        report[label+'_capture']='NOT_AVAILABLE'
def cdp(label):
    pid=adb('shell','pidof',pkg)
    assert pid.isdecimal(),'Expected single foreground app process'
    # Use exact native debug socket only, remove only the newly allocated forward.
    port=adb('forward','tcp:0','localabstract:webview_devtools_remote_'+pid)
    assert port.isdecimal()
    try:
        result=subprocess.run(['curl','--noproxy','*','--max-time','3','-sS','-o','/dev/null','-w','%{http_code}',f'http://127.0.0.1:{port}/json/list'],capture_output=True,text=True,timeout=5)
        report[label]={'status':'UNREACHABLE' if result.returncode!=0 and result.stdout=='000' else 'REACHABLE_OR_INCONCLUSIVE','returncode':result.returncode,'http':result.stdout,'note':'No diagnostic positive control; scope observation only'}
        assert report[label]['status']=='UNREACHABLE','Unexpected CDP observation'
    finally:adb('forward','--remove','tcp:'+port)
def flow(name,filename):
    maestro=pathlib.Path((r/'maestro-executable').read_text().strip())
    status=subprocess.run([str(maestro),'--device',serial,'test',filename],env=os.environ,timeout=260)
    report[name]='PASS' if status.returncode==0 else 'FAIL'
    screen(name)
    save()
    if status.returncode:raise RuntimeError('Maestro flow failed: '+name)
try:
    assert re.fullmatch(r'emulator-\d+',serial)
    devices=subprocess.check_output(['adb','devices'],text=True).splitlines()
    assert [l.split()[0] for l in devices[1:] if l.strip()]==[serial],'Ambiguous devices'
    assert adb('emu','avd','name').splitlines()[0]=='BookHavenLabCI35'
    props={key:adb('shell','getprop',key) for key in ['ro.kernel.qemu','sys.boot_completed','ro.build.type','ro.debuggable','ro.build.version.sdk','ro.build.version.release','ro.build.fingerprint']}
    report['device']=props
    assert [props[k] for k in ['ro.kernel.qemu','sys.boot_completed','ro.build.type','ro.debuggable','ro.build.version.sdk']]==['1','1','user','0','35']
    assert not adb('shell','pm','path',pkg,check=False).startswith('package:'),'Pre-existing lab prohibited'
    adb('shell','cmd','connectivity','airplane-mode','enable')
    adb('shell','svc','wifi','disable')
    adb('shell','svc','data','disable')
    assert adb('shell','settings','get','global','airplane_mode_on')=='1'
    report['display']={'size':adb('shell','wm','size'),'density':adb('shell','wm','density')}
    provider=adb('shell','dumpsys','webviewupdate')
    report['webview']=next((l.strip() for l in provider.splitlines() if 'Current WebView package' in l),'UNKNOWN')
    report['preflight']='PASS'
    build=json.loads((r/'stage'/'build-report.json').read_bytes());apk=r/'stage'/'NativeGameLab.apk'
    report['apk_sha256']=hashlib.sha256(apk.read_bytes()).hexdigest()
    assert report['apk_sha256']==build['sha256'] and build['package']==pkg and build['permissions']==[] and build['compile']=='PASS'
    assert 'Success' in adb('install',str(apk))
    installed=adb('shell','pm','path',pkg).removeprefix('package:')
    assert '\n' not in installed and installed.startswith('/data/app/')
    # Validate the installed base APK bytes with an app-specific read only query.
    assert adb('shell','sha256sum',installed).split()[0]==build['sha256']
    report['install']='PASS'
    flow('boot_and_library','labs/android-ui-ci/boot.yaml')
    cdp('cdp_after_warm')
    flow('import_and_reader','labs/android-ui-ci/import.yaml')
    adb('shell','am','force-stop',pkg)
    assert not adb('shell','pidof',pkg,check=False)
    flow('cold_reopen','labs/android-ui-ci/cold.yaml')
    cdp('cdp_after_cold')
except Exception as ex:
    report['failure']=str(ex)[:300] if not isinstance(ex,subprocess.CalledProcessError) else 'command failed exit '+str(ex.returncode)
    if report['install']=='PASS':screen('failure_screen')
    raise
finally:
    save()
