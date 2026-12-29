#!/usr/bin/env python3
"""CI-only API35 Play user build, no physical data/account, APK never uploaded."""
import hashlib,json,os,pathlib,re,subprocess,sys,time,xml.etree.ElementTree as ET
from analyze import analyze,percentile
PACKAGE='org.brick.bookhaven.nativegamelab60'
SERIAL='emulator-5554'
AVD='BookHavenOCRCI35'
R=pathlib.Path(os.environ['RUNNER_TEMP'])/'bh-ocr-ci'
E=R.parent/'bh-ocr-evidence'
REF=json.loads(pathlib.Path(__file__).with_name('fixtures').joinpath('ocr-reference.json').read_text())
report={'scope':'isolated exact local OCR engine and browser IndexedDB, API35 Play user-build; NOT native authority, release, physical, main or score','source':'ee1231c97c93a7f904b96ace986de5ffe62b0538','head':subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),'stages':{},'pss':[],'events':[]}
base=['adb','-P','5037','-s',SERIAL]
seen=set()
def adb(*args,check=True,timeout=35):return subprocess.run([*base,*args],check=check,capture_output=True,text=True,encoding='utf-8',errors='replace',timeout=timeout).stdout.strip()
def save():
    (E/'runtime.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
def pid():
    v=adb('shell','pidof',PACKAGE,check=False);assert v.isdecimal(),'Lab PID missing or multiple';return v
def preflight():
    assert sys.platform=='linux' and os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('CI')=='true'
    assert os.environ['GITHUB_REPOSITORY']=='brickbuildersit-sudo/brick-bookhaven' and os.environ['GITHUB_REF']=='refs/heads/refactor/r50.5-engineering'
    assert subprocess.check_output(['adb','-P','5037','devices'],text=True).strip().splitlines()==['List of devices attached',SERIAL+'\tdevice']
    assert adb('emu','avd','name').splitlines()[0]==AVD
    props={k:adb('shell','getprop',k) for k in ('ro.kernel.qemu','ro.build.type','ro.debuggable','ro.build.version.sdk','sys.boot_completed')}
    assert props=={'ro.kernel.qemu':'1','ro.build.type':'user','ro.debuggable':'0','ro.build.version.sdk':'35','sys.boot_completed':'1'}
    assert not re.search(r'account\s*\{',adb('shell','dumpsys','account'),re.I)
    assert 'package:' not in adb('shell','pm','path',PACKAGE,check=False)
    adb('shell','cmd','connectivity','airplane-mode','enable');adb('shell','svc','wifi','disable');adb('shell','svc','data','disable')
    assert adb('shell','settings','get','global','airplane_mode_on')=='1'
    report['device']=dict(props,airplane=True)
def foreground():
    return any(PACKAGE+'/' in l and ('mResumedActivity' in l or 'topResumedActivity' in l) for l in adb('shell','dumpsys','activity','activities').splitlines())
def screen(name):
    if not foreground():return False
    b=subprocess.run([*base,'exec-out','screencap','-p'],capture_output=True,check=True,timeout=20).stdout
    assert b.startswith(b'\x89PNG\r\n\x1a\n');(E/(name+'.png')).write_bytes(b)
    report.setdefault('screens',{})[name]=hashlib.sha256(b).hexdigest();return True
def button(label,timeout=40):
    deadline=time.monotonic()+timeout
    while time.monotonic()<deadline:
        if 'dumped to' in adb('shell','uiautomator','dump','--compressed','/sdcard/bh-ocr60.xml',check=False):
            try:
                root=ET.fromstring(adb('shell','cat','/sdcard/bh-ocr60.xml'))
                for n in root.iter('node'):
                    if n.get('package')!=PACKAGE or n.get('enabled')!='true':continue
                    if label not in (n.get('text'),n.get('content-desc')):continue
                    x,y,z,w=map(int,re.findall(r'\d+',n.get('bounds','')))
                    assert x<z and y<w;return ((x+z)//2,(y+w)//2)
            except (ET.ParseError,ValueError):pass
        time.sleep(1)
    raise RuntimeError('Missing enabled lab button '+label)
def tap(label):
    assert foreground(),'Lab not foreground';x,y=button(label);adb('shell','input','tap',str(x),str(y))
def collect(process):
    text=adb('logcat','-d','-v','threadtime','--pid='+process,'-s','BH_OCR_SYNTH:I','*:S')
    for line in text.splitlines():
        if line in seen:continue
        m=re.search(r'^(\d\d-\d\d \d\d:\d\d:\d\d\.\d+)\s+\d+\s+\d+\s+I\s+BH_OCR_SYNTH\s*:\s*BH_OCR_SYNTH (READY|CHECKPOINT|PAGE|CONTROL|SUMMARY|CANCEL|COMMIT|PAUSED|PERSIST_PAGE|PERSISTENCE|FAIL) (\{.*\})$',line)
        if not m:continue
        try:d=json.loads(m[3])
        except json.JSONDecodeError:continue
        # Only intentionally synthetic output is retained. Error strings are
        # redacted to fixed action/error category, not raw paths or metadata.
        if m[2]=='FAIL':
            code=str(d.get('code','FAILED'))
            safe=code if code in ('CANCELLED','FIXTURE_HASH','FIXTURE_FETCH','REFERENCE_MISMATCH','IDB_SOURCE_MISMATCH','CURSOR_MISMATCH','DUPLICATE_PAGE','PAGE_COUNT','SCAN_HAS_TEXT_LAYER','BLANK_CONTROL','DIGITAL_CONTROL','CANCEL_REJECT_MISMATCH','PAUSE_CHECKPOINT','FINAL_CURSOR','PAGE1_CHANGED') else 'OTHER_FAILURE'
            d={'action':str(d.get('action','UNKNOWN'))[:60],'category':safe}
        report['events'].append({'time':m[1],'pid':process,'kind':m[2],'data':d});seen.add(line)
def pss_one(process):
    raw=adb('shell','dumpsys','meminfo',process)
    m=re.search(r'TOTAL PSS:\s*(\d+)',raw)
    if m:return int(m[1])
    m=re.search(r'^\s*TOTAL\s+(\d+)\s+',raw,re.M)
    return int(m[1]) if m else None
def pss_sample(process,phase):
    app=pss_one(process)
    services=adb('shell','dumpsys','activity','services','com.google.android.webview',check=False)
    candidates=set()
    for block in re.split(r'(?=\* ServiceRecord\{)',services):
        if PACKAGE not in block:continue
        candidates.update(re.findall(r'app=ProcessRecord\{[^\n]*?\s(\d+):com\.google\.android\.webview:sandboxed_process[^\n]*',block))
    renderer=next(iter(candidates)) if len(candidates)==1 else None
    rendering=pss_one(renderer) if renderer else None
    report['pss'].append(dict(phase=phase,elapsed=round(time.monotonic()-started,3),appKiB=app,rendererKiB=rendering,combinedKiB=app+rendering if app is not None and rendering is not None else None,rendererBinding='EXACT_ONE' if renderer else 'UNKNOWN'))
def wait_kind(kind,process,timeout,phase,since):
    deadline=min(time.monotonic()+timeout,started+25*60);next_sample=0
    while time.monotonic()<deadline:
        assert pid()==process,'Lab process changed unexpectedly'
        collect(process)
        new=report['events'][since:]
        failed=next((e for e in new if e['pid']==process and e['kind']=='FAIL'),None)
        if failed:raise RuntimeError(phase+' '+failed['data']['category'])
        got=next((e for e in new if e['pid']==process and e['kind']==kind),None)
        if time.monotonic()>=next_sample:
            pss_sample(process,phase);next_sample=time.monotonic()+5
        if got:save();return got['data']
        save();time.sleep(2)
    raise RuntimeError(phase+' deadline')
def run_phase(label,kind,timeout,phase,process):
    before=len(report['events']);tap(label)
    data=wait_kind(kind,process,timeout,phase,before);report['stages'][phase]='PASS';screen(phase);save();return data
started=time.monotonic();process=None
try:
    preflight();report['stages']['preflight']='PASS'
    build=json.loads((R/'stage/build-report.json').read_text());apk=R/'stage/NativeGameLab.apk'
    assert build['package']==PACKAGE and build['permissions']==[] and hashlib.sha256(apk.read_bytes()).hexdigest()==build['sha256']
    assert 'Success' in adb('install',str(apk),timeout=90)
    path=adb('shell','pm','path',PACKAGE);assert path.startswith('package:') and '\n' not in path
    assert adb('shell','sha256sum',path.removeprefix('package:')).split()[0]==build['sha256']
    report['installedSha']=build['sha256'];report['stages']['install']='PASS';save()
    adb('shell','am','start','-W','-n',PACKAGE+'/org.brick.bookhaven.r13.NativeGameLabActivity');process=pid()
    wait_kind('READY',process,100,'boot',0);report['stages']['boot']='PASS';screen('ready')
    assert next(x for x in report['events'] if x['kind']=='CHECKPOINT')['data']['done']==0
    run_phase('Medir OCR 16 páginas','SUMMARY',600,'measure',process)
    report['accuracy']=analyze(REF,report['events'])
    controls={x['data']['type'] for x in report['events'] if x['kind']=='CONTROL' and x['data']['ok']}
    assert controls=={'native','blank'}
    cancel=run_phase('Probar cancelación OCR','CANCEL',120,'cancel',process);assert cancel['passed'] and cancel['code']=='CANCELLED'
    pause=run_phase('Preparar y pausar pág. 1','PAUSED',180,'pause',process);assert pause['done']==1
    adb('shell','am','force-stop',PACKAGE);assert not adb('shell','pidof',PACKAGE,check=False);old=process
    adb('shell','am','start','-W','-n',PACKAGE+'/org.brick.bookhaven.r13.NativeGameLabActivity');process=pid();assert process!=old
    since=len(report['events']);wait_kind('READY',process,100,'cold',since)
    cold=next(x['data'] for x in report['events'][since:] if x['kind']=='CHECKPOINT' and x['pid']==process)
    assert cold['status']=='paused' and cold['done']==1 and cold['p1']==pause['p1'];report['stages']['cold']='PASS'
    persist=run_phase('Continuar preparación','PERSISTENCE',600,'resume',process)
    assert persist['done']==18 and persist['p1Unchanged']
    assert [x['data']['page'] for x in report['events'] if x['kind']=='PERSIST_PAGE']==list(range(1,19))
    expected={x['page']:x['extraction'] for x in REF['pages']}
    actual={x['data']['page']:x['data']['extraction'] for x in report['events'] if x['kind']=='PERSIST_PAGE'}
    assert actual==expected,(actual,expected)
    report['stages']['persistedPageMapping']='PASS'
except Exception as exc:
    # Preserve our own bounded phase errors, but never serialize subprocess
    # arguments, local filesystem paths, account data or arbitrary exceptions.
    raw=str(exc)
    if isinstance(exc,RuntimeError) and re.fullmatch(r"[A-Za-z0-9 _.:+/-]{1,180}",raw) and "/" not in raw:code=raw
    elif isinstance(exc,subprocess.CalledProcessError):code="COMMAND_FAILED_"+str(exc.returncode)
    elif isinstance(exc,subprocess.TimeoutExpired):code="COMMAND_TIMEOUT"
    elif isinstance(exc,AssertionError):code="ASSERTION_FAILED"
    else:code="FAIL_"+type(exc).__name__
    report['error']=code
    if process:
        try:collect(process);screen('first-failure')
        except Exception:pass
finally:
    for phase in sorted({r['phase'] for r in report['pss']}):
        group=[r for r in report['pss'] if r['phase']==phase]
        report.setdefault('pssSummary',{})[phase]={k:dict(n=len(v),median=percentile(v,.5),max=max(v) if v else None) for k in ('appKiB','rendererKiB','combinedKiB') if (v:=[r[k] for r in group if r[k] is not None])}
    save();print(json.dumps({'stages':report['stages'],'error':report.get('error'),'pssSummary':report.get('pssSummary'),'accuracy':report.get('accuracy',{}).get('overall')},ensure_ascii=False))
if 'error' in report:raise SystemExit(1)
