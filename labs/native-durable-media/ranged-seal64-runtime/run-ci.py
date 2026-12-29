"""CI-only API35 Play user build, exact synthetic package; no physical device."""
import hashlib,json,os,pathlib,re,subprocess,sys,time,xml.etree.ElementTree as ET
PKG='org.brick.bookhaven.rangedseal64lab';SERIAL='emulator-5554';AVD='BookHavenRangedSeal64CI35'
ROOT=pathlib.Path(os.environ['RUNNER_TEMP'])/'bh-ranged-seal64-ci'
E=ROOT/'evidence';REF=json.loads((ROOT/'staged/assets/fixtures/oracle.json').read_text())
report={'scope':'actual 64MiB local ranged source to shipped PDF.js extraction/classifier and native streamed seal; synthetic fixture, not production, physical or G15 closure','revision':os.environ['GITHUB_SHA'],'status':'NOT_RUN','events':[],'native':[]}
SAFE_CODES=set(('NATIVE_READY_TIMEOUT NATIVE_PORT NATIVE_ONE_REQUEST NATIVE_ENVELOPE NATIVE_DENIED RANGE_REQUEST_BOUND RANGE_CANCELLED RANGE_QUEUE RANGE_RESPONSE RANGE_LENGTH RANGE_NEGATIVE_ADMITTED RANGE_NEGATIVE_LEASE NO_FULL_FILE_BLOB RANGE_POSITIVE_HEADER RANGE_POSITIVE_TAIL ORACLE_FETCH NATIVE_SOURCE_PROOF NATIVE_READ_MANIFEST NATIVE_CHUNK_SIZE NATIVE_PAGE_DIGEST NATIVE_READ_PAGE NATIVE_DETECTED NATIVE_STATUS SOURCE_IDENTITY NATIVE_START NATIVE_CURSOR NATIVE_SEQUENCE LAB_LOGICAL_QUOTA LARGE_LOGICAL_PAGE_REQUIRED NATIVE_STAGE NATIVE_SEAL_ACK NATIVE_READ_EXACT NATIVE_RANGE_ACCOUNTING FLOW_CHECKPOINT FINAL_PRODUCT_CURSOR COLD_PAGE1 PAUSE_CHECKPOINT FINAL_HEAD_RECEIPT AUDIT_CURSOR ORACLE_PAGE_CONTENT ORACLE_ANNOTATION_ORDER NATIVE_META_FIELD NATIVE_INDEX_FIELD NATIVE_TIMEOUT FETCH_TYPE_ERROR TYPE_ERROR ABORT_ERROR OTHER_ERROR').split())
BOOT_STEPS=set(('ORACLE_FETCH NATIVE_READY SOURCE_PROOF RANGE_STATS_BEFORE INVALID_RANGE_1 INVALID_RANGE_2 INVALID_RANGE_3 INVALID_RANGE_4 INVALID_RANGE_5 INVALID_RANGE_6 INVALID_RANGE_7 INVALID_RANGE_8 LOCAL_RANGE_NEGATIVES CHECKPOINT POSITIVE_RANGE EXTRACTION_RANGE').split())
base=['adb','-P','5037','-s',SERIAL];seen=set()
def adb(*args,check=True,timeout=35):
    return subprocess.run([*base,*args],check=check,capture_output=True,text=True,encoding='utf-8',errors='replace',timeout=timeout).stdout.strip()
def save():
    (E/'runtime.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
def pid():
    p=adb('shell','pidof',PKG,check=False);assert p.isdecimal(),'lab PID';return p
def screen(name):
    assert foreground(),'Lab not foreground'
    b=subprocess.run([*base,'exec-out','screencap','-p'],capture_output=True,check=True,timeout=20).stdout
    assert b.startswith(b'\x89PNG\r\n\x1a\n');(E/(name+'.png')).write_bytes(b)
def foreground():
    return any(PKG+'/' in line and ('mResumedActivity' in line or 'topResumedActivity' in line) for line in adb('shell','dumpsys','activity','activities').splitlines())
def tap(label):
    deadline=time.monotonic()+40
    while time.monotonic()<deadline:
        assert foreground(),'Lab not foreground'
        adb('shell','uiautomator','dump','--compressed','/sdcard/bh-ranged-seal64.xml',check=False)
        try:
            root=ET.fromstring(adb('shell','cat','/sdcard/bh-ranged-seal64.xml'))
            for n in root.iter('node'):
                if n.get('package')!=PKG or n.get('enabled')!='true' or label not in (n.get('text'),n.get('content-desc')):continue
                x,y,z,w=map(int,re.findall(r'\d+',n.get('bounds','')));assert x<z and y<w
                adb('shell','input','tap',str((x+z)//2),str((y+w)//2));return
        except (ET.ParseError,ValueError):pass
        time.sleep(1)
    raise RuntimeError('Missing enabled button')
def collect(p):
    text=adb('logcat','-d','-v','threadtime','--pid='+p,'-s','BH_RANGE_SYNTH:I','BH_RANGE_SEAL:I','*:S')
    for line in text.splitlines():
        if line in seen:continue
        m=re.search(r'^(\d\d-\d\d \d\d:\d\d:\d\d\.\d+)\s+\d+\s+\d+\s+I\s+BH_RANGE_SYNTH\s*:\s*BH_RANGE_SYNTH (READY|CHECKPOINT|COMMIT|PAUSED|PERSIST_PAGE|PERSISTENCE|FAIL|RANGE_STATS|RANGE_NEGATIVES|RANGE_POSITIVE|RANGE_FETCH) (\{.*\})$',line)
        if m:
            try:d=json.loads(m[3])
            except json.JSONDecodeError:continue
            if m[2]=='FAIL':
                code=d.get('code');step=d.get('step');action=d.get('action')
                d={'action':action if action in ('BOOT','RANGE','Preparación con pausa','Reanudación','Auditoría nativa') else 'UNKNOWN','category':code if code in SAFE_CODES else 'OTHER_ERROR'}
                if step in BOOT_STEPS:d['step']=step
            report['events'].append({'time':m[1],'pid':p,'kind':m[2],'data':d});seen.add(line);continue
        n=re.search(r'BH_RANGE_SEAL\s*:\s*(NATIVE_SOURCE [a-f0-9]{64} pages=4 bytes=67108864|NATIVE_SEAL page=\d+ bytes=\d+ digest=[a-f0-9]{64} receipt=[a-f0-9]{64}|RANGE_SERVED seq=\d+ offset=\d+ requested=\d+ bytes=\d+|RANGE_OPEN seq=\d+ offset=\d+ requested=\d+|RANGE_READ seq=\d+|RANGE_SKIP_DENIED seq=\d+ requested=-?\d+|RANGE_CLOSE seq=\d+ bytes=\d+)$',line)
        if n:report['native'].append({'pid':p,'marker':n[1]});seen.add(line)
def wait(kind,p,timeout=180):
    end=time.monotonic()+timeout
    while time.monotonic()<end:
        assert pid()==p,'Unexpected process change'
        collect(p);events=[x for x in report['events'] if x['pid']==p]
        failure=next((x for x in events if x['kind']=='FAIL'),None)
        if failure:raise RuntimeError('WebView reported '+failure['data'].get('step','ACTION')+' '+failure['data']['category'])
        hit=next((x for x in events if x['kind']==kind),None)
        if hit:save();return hit['data']
        save();time.sleep(1)
    raise RuntimeError('Missing '+kind)
def launch():
    assert 'Status: ok' in adb('shell','am','start','-W','-n',PKG+'/org.brick.bookhaven.r13.RangeSealActivity')
    return pid()
def stop(old):
    adb('shell','am','force-stop',PKG);assert not adb('shell','pidof',PKG,check=False);p=launch();assert p!=old;return p
def checkpoint(p):return next(x['data'] for x in report['events'] if x['kind']=='CHECKPOINT' and x['pid']==p)
def events(p,k):return [x['data'] for x in report['events'] if x['pid']==p and x['kind']==k]
def verify_source(p):
    assert any(x['pid']==p and x['marker']=='NATIVE_SOURCE '+REF['sha256']+' pages=4 bytes=67108864' for x in report['native'])
p=None
try:
    assert sys.platform=='linux' and os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('CI')=='true'
    assert os.environ['GITHUB_REPOSITORY']=='brickbuildersit-sudo/brick-bookhaven' and os.environ['GITHUB_REF']=='refs/heads/refactor/r50.5-engineering'
    assert subprocess.check_output(['adb','-P','5037','devices'],text=True).strip().splitlines()==['List of devices attached',SERIAL+'\tdevice']
    assert adb('emu','avd','name').splitlines()[0]==AVD
    props={k:adb('shell','getprop',k) for k in ('ro.kernel.qemu','ro.build.type','ro.debuggable','ro.build.version.sdk','sys.boot_completed')}
    assert props=={'ro.kernel.qemu':'1','ro.build.type':'user','ro.debuggable':'0','ro.build.version.sdk':'35','sys.boot_completed':'1'}
    assert not re.search(r'account\s*\{',adb('shell','dumpsys','account'),re.I)
    assert 'package:' not in adb('shell','pm','path',PKG,check=False)
    adb('shell','cmd','connectivity','airplane-mode','enable');adb('shell','svc','wifi','disable');adb('shell','svc','data','disable')
    assert adb('shell','settings','get','global','airplane_mode_on')=='1'
    report['device']=dict(props,airplane=True);report['status']='RUNNING';save()
    build=json.loads((ROOT/'out/build-report.json').read_text());apk=ROOT/'out/BookHaven-RangedSeal64Lab.apk'
    assert build['package']==PKG and hashlib.sha256(apk.read_bytes()).hexdigest()==build['sha256']
    assert 'Success' in adb('install',str(apk),timeout=90)
    path=adb('shell','pm','path',PKG);assert path.startswith('package:') and '\n' not in path
    assert adb('shell','sha256sum',path.removeprefix('package:')).split()[0]==build['sha256']
    report['installedSha']=build['sha256'];report['signerSha']=build['signerSha256']
    frozen=json.loads((ROOT/'evidence/frozen-source-report.json').read_text())
    assert frozen=={'frozenSourceRevision':'c09f477caf79128a6bc7a016253e34cd41496574','frozenSourceTree':'fbe982cdb0c743964fcaa2caf2b5c587b30469c0','inputManifestSha256':'2b4f1db5858689189485b3647bced92045fb0e0a78a81ce2f74e3ac5dfbfcedc','verifiedBlobs':27,'scope':'historical reviewed input blobs, current isolated lab logic'}
    report['frozenSource']=frozen
    p=launch();first=p;wait('READY',p,120);verify_source(p);assert checkpoint(p)['done']==0;screen('ready')
    tap('Preparar y pausar pág. 1');pause=wait('PAUSED',p,240);assert pause['done']==1;screen('paused')
    p=stop(p);second=p;wait('READY',p,120);verify_source(p);cold=checkpoint(p);assert cold['done']==1 and cold['status']=='paused' and cold['first']==pause['first'] and cold['receipt']==pause['receipt'];screen('cold')
    tap('Continuar preparación');persist=wait('PERSISTENCE',p,600);assert persist['done']==4
    expected={r['page']:r for r in REF['pages']}
    def expected_proof(row):
        oracle=expected[row['page']]
        ann=hashlib.sha256(json.dumps(oracle['annotationSha256'],separators=(',',':')).encode()).hexdigest()
        return row['extraction']==oracle['extraction'] and row['bodySha']==oracle['bodySha256'] and row['annotationOrderSha']==ann and row['markers']==oracle['markers'] and row['annotations']==len(oracle['annotationSha256'])
    rows=events(p,'PERSIST_PAGE')
    assert [r['page'] for r in rows]==[1,2,3,4] and all(expected_proof(r) for r in rows)
    commits=events(first,'COMMIT')+events(second,'COMMIT')
    assert [r['page'] for r in commits]==[1,2,3,4] and all(expected_proof(r) for r in commits)
    assert commits[0]['bytes']>16384 and commits[0]['annotations']==100 and persist['receipt']==commits[-1]['receipt']
    native=[x['marker'] for x in report['native'] if x['marker'].startswith('NATIVE_SEAL')]
    assert native==['NATIVE_SEAL page='+str(x['page'])+' bytes='+str(x['bytes'])+' digest='+x['digest']+' receipt='+x['receipt'] for x in commits]
    bypage={x['page']:x for x in commits};screen('complete')
    p=stop(p);third=p;wait('READY',p,120);verify_source(p);assert checkpoint(p)['done']==4 and checkpoint(p)['first']==pause['first'] and checkpoint(p)['receipt']==persist['receipt']
    tap('Auditar páginas guardadas');audit=wait('PERSISTENCE',p,180);assert audit['done']==4 and audit['receipt']==persist['receipt']
    rows=events(p,'PERSIST_PAGE');assert [r['page'] for r in rows]==[1,2,3,4] and all(expected_proof(r) for r in rows)
    assert all(r['digest']==bypage[r['page']]['digest'] and r['receipt']==bypage[r['page']]['receipt'] and r['bytes']==bypage[r['page']]['bytes'] for r in rows)
    stats={}
    for process in (first,second,third):
        negatives=events(process,'RANGE_NEGATIVES');assert len(negatives)==1 and negatives[0]['denied']==11 and negatives[0]['noBytes'] is True
        neg=negatives[0];assert type(neg['native404']) is int and type(neg['browserRejected']) is int and 0<=neg['native404']<=8 and 0<=neg['browserRejected']<=8 and neg['native404']+neg['browserRejected']==8
        assert events(process,'RANGE_POSITIVE')==([{'bytes':32768,'tailBytes':262144,'tailSha':'89f932313c2a6e781e372ceb991bb539f0a91601f88845e06800ace25baa143a'}] if process==first else [])
        data=events(process,'RANGE_STATS');assert len(data)==1;value=data[0]
        ranges=[re.fullmatch(r'RANGE_SERVED seq=(\d+) offset=(\d+) requested=(\d+) bytes=(\d+)',r['marker']) for r in report['native'] if r['pid']==process and r['marker'].startswith('RANGE_SERVED')]
        assert all(r is not None for r in ranges)
        opened=[re.fullmatch(r'RANGE_OPEN seq=(\d+) offset=(\d+) requested=(\d+)',x['marker']) for x in report['native'] if x['pid']==process and x['marker'].startswith('RANGE_OPEN')]
        read=[re.fullmatch(r'RANGE_READ seq=(\d+)',x['marker']) for x in report['native'] if x['pid']==process and x['marker'].startswith('RANGE_READ')]
        assert all(r is not None for r in opened+read)
        assert [tuple(r.groups()) for r in opened]==[tuple(r.groups()[:3]) for r in ranges]
        assert set(r[1] for r in read)>=set(r[1] for r in ranges if int(r[4])>0)
        received=sum(int(r[4]) for r in ranges)
        if process==first:
            assert any(int(r[2])==0 and int(r[3])==32768 and int(r[4])==32768 for r in ranges)
            assert any(int(r[2])==66846720 and int(r[3])==262144 and int(r[4])==262144 for r in ranges)
        assert not any(x['pid']==process and x['marker'].startswith('RANGE_SKIP_DENIED') for x in report['native']),'Unexpected WebView second seek'
        assert value['jsRequests']==len([x for x in events(process,'RANGE_FETCH') if x['phase']=='body'])
        assert value['jsBytes']==sum(x['bytes'] for x in events(process,'RANGE_FETCH') if x['phase']=='body')
        assert len({int(r[1]) for r in ranges})==len(ranges) and all(0<int(r[3])<=4*1024*1024 and 0<=int(r[4])<=int(r[3]) and int(r[2])+int(r[3])<=67108864 for r in ranges)
        assert value['jsBytes']<=value['nativeBytes']<=received and value['maxWindow']<=4*1024*1024 and value['maxRequest']<=16*1024*1024 and value['maxWire']<=16384
        stats[process]={'reported':value,'nativeLoggedBytes':received,'nativeLoggedRequests':len(ranges)}
    assert stats[first]['nativeLoggedBytes']>0 and stats[second]['nativeLoggedBytes']>0 and sum(stats[x]['nativeLoggedBytes'] for x in (first,second))<67108864
    assert stats[third]['nativeLoggedBytes']==0,'Cold audit unexpectedly read source ranges'
    report['rangeStats']=stats
    screen('audited');report['status']='PASS'
except Exception as error:
    report['status']='FAIL';raw=str(error)
    report['failure']=raw if isinstance(error,RuntimeError) and re.fullmatch(r'[A-Za-z0-9_ :+-]{1,180}',raw) else type(error).__name__
    if p:
        try:collect(p);screen('failure')
        except Exception:pass
finally:
    save();print(json.dumps({'status':report['status'],'failure':report.get('failure'),'installedSha':report.get('installedSha'),'nativeMarkers':len(report['native'])}))
if report['status']!='PASS':raise SystemExit(1)
