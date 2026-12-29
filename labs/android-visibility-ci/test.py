#!/usr/bin/env python3
"""Disposable API35 only. Real visibility lifecycle, no production or personal data."""
import os, pathlib, re, subprocess, time, json, hashlib
r=pathlib.Path(os.environ['RUNNER_TEMP'])/'bh-ui-ci';e=pathlib.Path(os.environ['RUNNER_TEMP'])/'bh-ui-evidence'
serial=os.environ['ANDROID_SERIAL'];pkg='org.brick.bookhaven.nativegamelab57';component=pkg+'/org.brick.bookhaven.r13.NativeGameLabActivity'
report={'scope':'LAB57 synthetic real WebView staged visibility predicate, no product or physical causal claim','revision':subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),'preflight':'NOT_RUN','install':'NOT_RUN','visible_negative':'NOT_RUN','hidden_resume':'NOT_RUN'}
def adb(*args,check=True):return subprocess.run(['adb','-s',serial,*args],check=check,capture_output=True,text=True,timeout=45).stdout.strip()
def save(): (e/'visibility-runtime.json').write_text(json.dumps(report,indent=2)+'\n')
def pid():
    out=adb('shell','pidof',pkg,check=False);assert out.isdecimal(),'LAB process not available';return out
def trace(p):
    out=adb('logcat','-d','--pid='+p,'-s','BH_UI_TRACE:I','*:S')
    return [list(m.groups()) for line in out.splitlines() if (m:=re.search(r'\bFRAME_QA (WAIT_HIDDEN|WAIT_VISIBLE|HIDDEN|VISIBLE|EXPECTED_FAIL|UNEXPECTED_FAIL|READY) (negative|hidden) ([0-9]+)$',line))]
def event(p,name,mode,timeout=60):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        assert pid()==p,'LAB process replaced'
        values=trace(p)
        if m:=next((x for x in values if x[0]==name and x[1]==mode),None):return int(m[2])
        if any(x[0]=='UNEXPECTED_FAIL' for x in values):raise RuntimeError('Unexpected visible frame failure')
        time.sleep(.25)
    raise RuntimeError('Missing exact lifecycle event '+name+' '+mode)
def start(resume=False):
    args=['shell','am','start','-W']+(['--activity-reorder-to-front'] if resume else [])+['-n',component]
    out=adb(*args);assert 'Status: ok' in out and 'Error:' not in out
    return pid()
def foreground():
    v=adb('shell','dumpsys','activity','activities')
    return any(pkg in x and re.search(r'(?i)resumedactivity|topresumedactivity',x) for x in v.splitlines())
def screen(label):
    if not foreground():return
    data=subprocess.check_output(['adb','-s',serial,'exec-out','screencap','-p'],timeout=20)
    assert data.startswith(b'\x89PNG\r\n\x1a\n')
    (e/(label+'.png')).write_bytes(data);report[label+'_sha256']=hashlib.sha256(data).hexdigest()
def label(expected,timeout=30):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        if 'dumped to' in adb('shell','uiautomator','dump','--compressed','/sdcard/bh-visible-qa.xml',check=False):
            import xml.etree.ElementTree as ET
            for n in ET.fromstring(adb('shell','cat','/sdcard/bh-visible-qa.xml')).iter('node'):
                if n.get('package')==pkg and any(expected in n.get(k,'') for k in ('text','content-desc')):return
        time.sleep(.5)
    raise RuntimeError('Expected visible UI label not observed')
try:
    assert re.fullmatch(r'emulator-\d+',serial)
    assert [l.split()[0] for l in subprocess.check_output(['adb','devices'],text=True).splitlines()[1:] if l.strip()]==[serial]
    assert adb('emu','avd','name').splitlines()[0]=='BookHavenLabCI35'
    report['device']={k:adb('shell','getprop',k) for k in ['ro.kernel.qemu','sys.boot_completed','ro.build.type','ro.debuggable','ro.build.version.sdk']}
    assert list(report['device'].values())==['1','1','user','0','35']
    assert not adb('shell','pm','path',pkg,check=False).startswith('package:')
    adb('shell','cmd','connectivity','airplane-mode','enable');adb('shell','svc','wifi','disable');adb('shell','svc','data','disable')
    assert adb('shell','settings','get','global','airplane_mode_on')=='1'
    report['preflight']='PASS';build=json.loads((r/'stage'/'build-report.json').read_text());apk=r/'stage'/'NativeGameLab.apk'
    report['apk_sha256']=hashlib.sha256(apk.read_bytes()).hexdigest();assert report['apk_sha256']==build['sha256'] and build['package']==pkg and build['permissions']==[]
    assert 'Success' in adb('install',str(apk));installed=adb('shell','pm','path',pkg).removeprefix('package:');assert adb('shell','sha256sum',installed).split()[0]==build['sha256']
    report['install']='PASS';p=start();report['negative_pid']=p
    event(p,'WAIT_VISIBLE','negative',120);ms=event(p,'EXPECTED_FAIL','negative',35)
    assert 15000<=ms<=30000 and not any(x[0] in ('HIDDEN','READY','UNEXPECTED_FAIL') for x in trace(p)),trace(p)
    label('Native game frame not ready');screen('visible-negative');report['negative_trace']=trace(p);report['visible_negative']='PASS';save()
    adb('shell','am','force-stop',pkg);assert not adb('shell','pidof',pkg,check=False);q=start();assert q!=p
    report['hidden_pid']=q;event(q,'WAIT_VISIBLE','hidden',120);assert foreground()
    adb('shell','input','keyevent','HOME');event(q,'HIDDEN','hidden',20);assert not foreground()
    before=time.monotonic();time.sleep(18);report['background_host_ms']=int((time.monotonic()-before)*1000)
    assert pid()==q and not foreground() and report['background_host_ms']>=18000 and not any(x[0] in ('READY','EXPECTED_FAIL','UNEXPECTED_FAIL') for x in trace(q))
    assert start(resume=True)==q,'WebView process restarted instead of resumed';event(q,'VISIBLE','hidden',20);event(q,'READY','hidden',35)
    assert sum(x[0]=='WAIT_VISIBLE' and x[1]=='hidden' for x in trace(q))==1,'Unexpected second WebView startup'
    label('NATIVE_GAME_READY');screen('hidden-resume');report['hidden_trace']=trace(q);report['hidden_resume']='PASS';save()
except Exception as err:
    report['error']=type(err).__name__+': '+str(err)[:180]
    try:
        if report.get('install')=='PASS':report['failure_trace']=trace(pid());screen('failure')
    except Exception:pass
    save();raise
finally:save()
