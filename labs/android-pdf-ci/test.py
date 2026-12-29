#!/usr/bin/env python3
"""User-build emulator evidence only; no physical-device, production or coverage claim."""
import os, pathlib, subprocess, json, re, hashlib, time, xml.etree.ElementTree as ET, unicodedata
r=pathlib.Path(os.environ['BH_UI_RUNNER_ROOT'])
e=pathlib.Path(os.environ['BH_UI_EVIDENCE'])
serial=os.environ['ANDROID_SERIAL']
pkg='org.brick.bookhaven.nativegamelab57'
base=['adb','-s',serial]
api=os.environ['BH_UI_API']
assert api in ('26','35')
report={'scope':'synthetic isolated Android PDF SAF transcript, actual Maestro CLI; no private media, official APK, physical or gate score claim','revision':subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),'preflight':'NOT_RUN','install':'NOT_RUN','adb_healthy_boot':'NOT_RUN','boot_and_library':'NOT_RUN','pdf_import':'NOT_RUN','android_picker':'NOT_RUN','pdf_page1':'NOT_RUN','pdf_page2':'NOT_RUN','pdf_prepared_page2':'NOT_RUN','pdf_marker':'NOT_RUN','cold_reopen':'NOT_RUN','cold_prepared':'NOT_RUN','cold_marker':'NOT_RUN','cdp_after_warm':'NOT_RUN','cdp_after_cold':'NOT_RUN'}
def adb(*args,check=True):return subprocess.run([*base,*args],check=check,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=60).stdout.decode(errors='replace').strip()
def save(): (e/'runtime.json').write_text(json.dumps(report,indent=2)+'\n')
def host_stats():
    stats={}
    for line in pathlib.Path('/proc/meminfo').read_text().splitlines():
        if line.split(':')[0] in ('MemTotal','MemAvailable','SwapTotal','SwapFree'):
            stats[line.split(':')[0]]=line.split(':')[1].strip()
    for name in ('memory.events','memory.current','memory.max'):
        p=pathlib.Path('/sys/fs/cgroup')/name
        if p.is_file():stats[name]=p.read_text().strip()
    result=subprocess.run(['sudo','dmesg','--level=err,warn'],capture_output=True,text=True,timeout=15)
    # Retain counts, never arbitrary host/kernel log output.
    stats['kernel_query_exit']=result.returncode
    stats['qemu_oom_matches']=sum(1 for l in result.stdout.splitlines() if re.search('qemu|emulator',l,re.I) and re.search('out of memory|oom|killed process',l,re.I))
    stats['qemu_fault_matches']=sum(1 for l in result.stdout.splitlines() if re.search('qemu|emulator',l,re.I) and re.search('segfault|general protection|fatal',l,re.I))
    return stats
def independent_boot():
    component=pkg+'/org.brick.bookhaven.r13.NativeGameLabActivity'
    out=adb('shell','am','start','-W','-n',component)
    assert ('Status: ok' in out or 'Complete' in out) and 'Error:' not in out,'Explicit activity launch failed'
    report['direct_activity_launch']='PASS'
    start=time.monotonic();pid_seen=False
    while time.monotonic()-start<120:
        try:
            pid=adb('shell','pidof',pkg,check=False)
            if pid.isdecimal():pid_seen=True
            # Only this synthetic ephemeral device's own screen, no account or private app.
            if pid_seen and not report.get('adb_launch_png_sha256'):screen('adb_launch_png')
            if 'dumped to' in adb('shell','uiautomator','dump','--compressed','/sdcard/bookhaven-synthetic-ci.xml',check=False):
                xml=adb('shell','cat','/sdcard/bookhaven-synthetic-ci.xml')
                for n in ET.fromstring(xml).iter('node'):
                    if n.get('package')!=pkg:continue
                    candidates=(n.get('text',''),n.get('content-desc',''))
                    if 'NATIVE_GAME_READY' in candidates:
                        report['adb_healthy_boot']='PASS'
                        screen('adb_ready_png');save();return
                    if any(x.startswith('Guardado no confirmado') for x in candidates):
                        report['adb_healthy_boot']='FAIL_VISIBLE_BLOCK'
                        report['visible_boot_error']=next(x[:180] for x in candidates if x.startswith('Guardado no confirmado'))
                        screen('adb_error_png');save();raise RuntimeError('Actual native bootstrap displayed failure')
        except ET.ParseError:pass
        except subprocess.CalledProcessError:
            report['adb_healthy_boot']='DEVICE_OR_COMMAND_LOST';raise
        time.sleep(2)
    report['adb_healthy_boot']='NO_READY_LABEL';screen('adb_no_ready_png');save();raise RuntimeError('Direct launch did not expose healthy ready label')

def screen(label):
    try:
        raw=subprocess.run([*base,'exec-out','screencap','-p'],check=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=15).stdout
        assert raw.startswith(b'\x89PNG\r\n\x1a\n')
        # Screen captured only when foreground is the synthetic lab.
        if any(pkg in line and re.search(r'(?i)resumedactivity|topresumedactivity',line) for line in adb('shell','dumpsys','activity','activities').splitlines()):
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
def collect_trace(name):
    try:
        pid=adb('shell','pidof',pkg,check=False)
        if not pid.isdecimal():return
        raw=adb('logcat','-d','--pid='+pid,'-s','BH_UI_TRACE:I','*:S',check=False)
        trace=[]
        for line in raw.splitlines():
            if 'BH_UI_TRACE' not in line:continue
            m=re.search(r'BH_UI_TRACE\s*:\s*((?:JS_SEND|JS_SETTLE|JS_LATE|NATIVE_REQUEST|NATIVE_DONE|NATIVE_POST|RASTER)\b.*)$',line)
            if m and re.fullmatch(r'[a-zA-Z0-9_. :+-]{1,140}',m.group(1)):trace.append(m.group(1))
        report[name+'_trace']=trace[-180:]
    except Exception:report[name+'_trace']='NOT_AVAILABLE'
def verify_pdf_pixels(label,page):
    normalized=lambda value: ''.join(c for c in unicodedata.normalize('NFKD',value.lower()) if not unicodedata.combining(c))
    matches=('new synthetic page '+str(page),)
    disallowed='new synthetic page '+str(3-page)
    deadline=time.monotonic()+60
    report['visual_ocr_version']=subprocess.check_output(['tesseract','--version'],text=True).splitlines()[0]
    while time.monotonic()<deadline:
        p=e/(label+'.png');p.unlink(missing_ok=True);screen(label)
        if p.is_file():
            try:
                decoded=subprocess.run(['tesseract',str(p),'stdout','--psm','11','-l','eng'],env={**os.environ,'OMP_THREAD_LIMIT':'1'},capture_output=True,text=True,timeout=max(1,min(10,deadline-time.monotonic())),check=True)
            except subprocess.TimeoutExpired:
                report[label+'_ocr_infra_timeouts']=report.get(label+'_ocr_infra_timeouts',0)+1;save();continue
            words=re.sub(r'[^a-z0-9.]+',' ',normalized(decoded.stdout))
            if all(expected in words for expected in matches) and disallowed not in words:
                report[label+'_visual_oracle']='PASS';report[label+'_matched_fixture']=list(matches);save();return
        time.sleep(2)
    report[label+'_visual_oracle']='FAIL';save();raise RuntimeError('PDF page '+str(page)+' visual oracle failed')
def flow(name,filename):
    maestro=pathlib.Path((r/'maestro-executable').read_text().strip())
    status=subprocess.run([str(maestro),'--device',serial,'test',filename],env=os.environ,timeout=260)
    report[name]='PASS' if status.returncode==0 else 'FAIL'
    screen(name)
    collect_trace(name)
    save()
    if status.returncode:raise RuntimeError('Maestro flow failed: '+name)
try:
    assert re.fullmatch(r'emulator-\d+',serial)
    devices=subprocess.check_output(['adb','devices'],text=True).splitlines()
    assert [l.split()[0] for l in devices[1:] if l.strip()]==[serial],'Ambiguous devices'
    assert adb('emu','avd','name').splitlines()[0]=='BookHavenPDFCI'+api
    props={key:adb('shell','getprop',key) for key in ['ro.kernel.qemu','sys.boot_completed','ro.build.type','ro.debuggable','ro.build.version.sdk','ro.build.version.release','ro.build.fingerprint']}
    report['device']=props
    assert [props[k] for k in ['ro.kernel.qemu','sys.boot_completed','ro.build.type','ro.debuggable','ro.build.version.sdk']]==['1','1','user','0',api]
    assert not adb('shell','pm','path',pkg,check=False).startswith('package:'),'Pre-existing lab prohibited'
    if api=='35':adb('shell','cmd','connectivity','airplane-mode','enable')
    else:
        adb('shell','settings','put','global','airplane_mode_on','1')
        adb('shell','am','broadcast','-a','android.intent.action.AIRPLANE_MODE','--ez','state','true',check=False)
    adb('shell','svc','wifi','disable')
    adb('shell','svc','data','disable')
    assert adb('shell','settings','get','global','airplane_mode_on')=='1'
    report['display']={'size':adb('shell','wm','size'),'density':adb('shell','wm','density')}
    provider=adb('shell','dumpsys','webviewupdate')
    report['webview']=next((l.strip() for l in provider.splitlines() if 'Current WebView package' in l),'UNKNOWN')
    report['host_before_app']=host_stats()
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
    control=adb('shell','am','start','-W','-a','android.settings.SETTINGS')
    assert ('Status: ok' in control or 'Complete' in control) and 'Error:' not in control,'Stock Settings did not launch'
    time.sleep(10)
    assert adb('get-state')=='device' and adb('shell','pidof','com.android.settings').isdecimal(),'Stock control device or process lost'
    report['stock_settings_control']='PASS';adb('shell','input','keyevent','HOME')
    independent_boot()
    flow('boot_and_library','labs/android-pdf-ci/boot.yaml')
    cdp('cdp_after_warm')
    flow('pdf_import','labs/android-pdf-ci/import.yaml')
    assert 'SELECTED_SYNTHETIC_new.pdf' in adb('logcat','-d','-s','BH_SAF:I','*:S'), 'Exact synthetic Android picker selection not observed'
    report['android_picker']='PASS';save()
    flow('pdf_page1','labs/android-pdf-ci/open.yaml')
    verify_pdf_pixels('pdf_page1_pixels',1)
    flow('pdf_page2','labs/android-pdf-ci/next.yaml')
    verify_pdf_pixels('pdf_page2_pixels',2)
    flow('pdf_prepared_page2','labs/android-pdf-ci/prepare.yaml')
    verify_pdf_pixels('pdf_prepared_page2_pixels',2)
    flow('pdf_marker','labs/android-pdf-ci/marker.yaml')
    adb('shell','am','force-stop',pkg)
    assert not adb('shell','pidof',pkg,check=False)
    flow('cold_reopen','labs/android-pdf-ci/cold.yaml')
    verify_pdf_pixels('cold_pdf_page2_pixels',2)
    flow('cold_prepared','labs/android-pdf-ci/cold-prepared.yaml')
    verify_pdf_pixels('cold_pdf_prepared_pixels',2)
    flow('cold_marker','labs/android-pdf-ci/cold-marker.yaml')
    cdp('cdp_after_cold')
except Exception as ex:
    report['failure']=str(ex)[:300] if not isinstance(ex,subprocess.CalledProcessError) else 'command failed exit '+str(ex.returncode)
    if report['install']=='PASS':screen('failure_screen');collect_trace('failure')
    raise
finally:
    try:report['host_after']=host_stats()
    except Exception:report['host_after']='UNAVAILABLE'
    save()
