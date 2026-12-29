#!/usr/bin/env python3
"""CI-only actual BASE-PUBLIC LAB58 TLS/bridge/CDP exercise; leaves all other devices intact."""
import argparse, collections, hashlib, json, os, pathlib, re, signal, socket, subprocess, time, urllib.request, urllib.error, xml.etree.ElementTree as ET, zipfile
P=argparse.ArgumentParser()
for key in ('repo','stage','release-apk','control-apk','cert-dir','report','adb','aapt2','apksigner','avd','serial','signer-sha256'):
 P.add_argument('--'+key,required=True)
P.add_argument('--adb-port',type=int,default=5037);P.add_argument('--ci-isolated',action='store_true')
a=P.parse_args()
assert a.ci_isolated and os.environ.get('GITHUB_ACTIONS')=='true', 'Fresh GitHub CI AVD only'
assert re.fullmatch(r'emulator-\d+',a.serial) and a.avd.startswith('BookHavenLabCI'), 'Explicit synthetic emulator only'
pkg='org.brick.bookhaven.nativegamelab58'; component=pkg+'/org.brick.bookhaven.r13.NativeGameLabActivity'
repo,stage,release,control,certs,report_file=(pathlib.Path(x).resolve() for x in (a.repo,a.stage,a.release_apk,a.control_apk,a.cert_dir,a.report))
assert not report_file.exists()
results={'scope':'Synthetic BASE-PUBLIC LAB58 on Android API35 Google Play user-build emulator; not physical/MASVS/production', 'source':subprocess.check_output(['git','-C',str(repo),'rev-parse','HEAD'],text=True).strip(),'cases':{},'artifacts':{}}
server=None; reverse=False; forwards=[]; installed=False; wronglog=None; wrong_pid=None
def command(args,check=True,timeout=40):
 return subprocess.run([str(x) for x in args],check=check,capture_output=True,text=True,encoding='utf-8',errors='replace',timeout=timeout)
def adb(*args,check=True,timeout=40):
 return command([a.adb,'-P',a.adb_port,'-s',a.serial,*args],check=check,timeout=timeout).stdout.strip()
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def mark(label,value='PASS'):results['cases'][label]=value
def pkg_pid():
 pid=adb('shell','pidof',pkg,check=False);assert pid.isdecimal(),'package PID missing/ambiguous';return pid
def logs(pid,tag):
 return adb('logcat','-d','--pid='+pid,'-s',tag,timeout=30)
def logawait(pid,tag,needle,seconds=90):
 deadline=time.monotonic()+seconds
 while time.monotonic()<deadline:
  if needle in logs(pid,tag):return True
  time.sleep(1)
 raise AssertionError('Missing scoped log: '+needle)
def find_label(labels,seconds=25):
 deadline=time.monotonic()+seconds
 while time.monotonic()<deadline:
  try:
   remote='/sdcard/bh-base58-ci.xml'
   adb('shell','uiautomator','dump',remote)
   data=adb('shell','cat',remote)
   for n in ET.fromstring(data).iter('node'):
    if n.get('package')!=pkg or n.get('enabled','true')!='true':continue
    if n.get('text') not in labels and n.get('content-desc') not in labels:continue
    bounds=tuple(map(int,re.findall(r'\d+',n.get('bounds',''))))
    if len(bounds)==4 and bounds[0]<bounds[2] and bounds[1]<bounds[3]:return bounds
  except (subprocess.SubprocessError,ET.ParseError):pass
  time.sleep(.5)
 raise AssertionError('No visible label '+str(labels))
def tap(box):
 x,y,z,w=box;adb('shell','input','tap',(x+z)//2,(y+w)//2)
def check_boot():
 # The two proof scripts run before releasing inert main. Do not accept an arbitrary process or icon.
 pid=pkg_pid()
 logawait(pid,'BH_G17_PHASE','BH_NATIVE_DRIVE_PROOF PASS 11 SHA 799e45afabd1656d81a11d2e780d776f5452ba9e1c0b02fa90847f44222e9e46',seconds=140)
 find_label({'NATIVE_GAME_READY'},seconds=60)
 find_label({'COMPOSED_HOST_NEGATIVE_PASS'},seconds=30)
 raw=logs(pid,'BH_G17_REAL')
 counts={x:len(re.findall(r'\b'+x+r'\b',raw)) for x in ('DENY_SCHEMA_OR_DISPATCH','DENY_SCHEMA','DENY_GENERATION_OR_REPLAY','DENY_SIZE')}
 assert counts['DENY_SCHEMA_OR_DISPATCH']>=2 and counts['DENY_SCHEMA']>=1 and counts['DENY_GENERATION_OR_REPLAY']>=2 and counts['DENY_SIZE']>=1, 'Native DAST proof not observed'
 return pid,counts
def stop_app():
 adb('shell','am','force-stop',pkg)
 assert not adb('shell','pidof',pkg,check=False),'target process remains'
def start_app():
 out=adb('shell','am','start','-W','-n',component,timeout=60)
 assert 'Status: ok' in out and pkg in out,'target activity failed'
 return pkg_pid()
def verify_installed(apk):
 installed=adb('shell','pm','path',pkg).removeprefix('package:')
 assert '\n' not in installed and installed.startswith('/data/app/')
 assert adb('shell','sha256sum',installed).split()[0]==digest(apk),'Installed APK differs'
def verify_apks():
 assert release.is_file() and control.is_file() and digest(release)!=digest(control)
 assert (stage/'synthetic-loopback-tls-enabled').read_text().strip()==digest(certs/'trusted.der')
 assert digest(certs/'trusted.der')!=digest(certs/'wrong.der')
 for desc,apk in [('release',release),('diagnostic',control)]:
  command(['python',repo/'labs/g17-base-ci/verify-base-assets.py',stage,'--apk',apk],timeout=90)
  perms=command([a.aapt2,'dump','permissions',apk]).stdout.strip().splitlines()
  assert perms==['package: '+pkg,"uses-permission: name='android.permission.INTERNET'"],'Unexpected permission'
  badging=command([a.aapt2,'dump','badging',apk]).stdout
  assert "minSdkVersion:'26'" in badging and "targetSdkVersion:'35'" in badging and 'application-debuggable' not in badging
  sig=command([a.apksigner,'verify','--verbose','--print-certs',apk]).stdout
  assert 'Verified using v2 scheme (APK Signature Scheme v2): true' in sig and 'Verified using v3 scheme (APK Signature Scheme v3): true' in sig
  assert 'Number of signers: 1' in sig and a.signer_sha256.lower() in sig.lower()
  results['artifacts'][desc]={'sha256':digest(apk),'size':apk.stat().st_size,'signerSHA256':a.signer_sha256.lower()}
 with zipfile.ZipFile(release) as z,zipfile.ZipFile(control) as q:
  def noncode(x):return {n:hashlib.sha256(x.read(n)).hexdigest() for n in x.namelist() if not n.startswith('META-INF/') and not re.fullmatch(r'classes\d*\.dex',n)}
  assert noncode(z)==noncode(q),'Noncode APK drift'
  assert hashlib.sha256(z.read('classes.dex')).digest()!=hashlib.sha256(q.read('classes.dex')).digest(),'Debug control is not a distinct code build'
 mark('apk_signature_permissions_assets')
def offline_check(label):
 path=report_file.parent/('offline-'+label+'.json')
 command(['python',repo/'labs/g17-base-ci/offline-oracle.py','--adb',a.adb,'--port',str(a.adb_port),'--serial',a.serial,'--report',path],timeout=90)
 state=json.loads(path.read_text())
 assert state['status']=='PASS' and len(state['observations'])>=2 and state['observations'][-1]==state['observations'][-2],'Stable offline oracle not confirmed'
 results['cases']['offline_'+label]='PASS'
def preflight():
 devices=command([a.adb,'-P',a.adb_port,'devices']).stdout.splitlines()
 ready=[line.split()[0] for line in devices[1:] if line.strip() and len(line.split())>=2 and line.split()[1]=='device']
 assert ready==[a.serial], 'Expected exactly one expressly selected CI emulator'
 assert adb('emu','avd','name').splitlines()[0].strip()==a.avd
 props={k:adb('shell','getprop',k) for k in ('ro.build.type','ro.debuggable','ro.kernel.qemu','ro.build.version.sdk','sys.boot_completed')}
 assert list(props.values())==['user','0','1','35','1'], 'wrong API/user build'
 assert 'package:' not in adb('shell','pm','path',pkg,check=False),'pre-existing package, refusing to reset'
 assert not adb('reverse','--list'),'pre-existing reverse rules, refusing'
 assert adb('shell','settings','get','global','airplane_mode_on')=='1','airplane mode required'
 assert adb('shell','settings','get','global','wifi_on')=='0','Wi-Fi disabled required'
 assert adb('shell','settings','get','global','mobile_data')=='0','Mobile data disabled required'
 offline_check('preinstall')
 # CI orchestrator confirms actual no default routes/network agents in two consecutive observations.
 results['device']={'avd':a.avd,'serial':a.serial,'properties':props,'wmSize':adb('shell','wm','size'),'wmDensity':adb('shell','wm','density')}
 mark('device_identity')
def cdp(pid,label,expect):
 # Port OS/ADB dynamically allocated, no fixed network port, exact localabstract of package PID.
 raw=adb('forward','tcp:0','localabstract:webview_devtools_remote_'+pid)
 assert raw.isdecimal(),'adb forward port missing'
 local='tcp:'+raw; forwards.append(local)
 try:
  target='http://127.0.0.1:'+raw+'/json/list'
  proxyless=urllib.request.build_opener(urllib.request.ProxyHandler({}))
  try:
   with proxyless.open(target,timeout=3) as res:
    status=res.status;data=res.read(1<<20)
    decoded=json.loads(data)
    assert isinstance(decoded,list)
    exact=[x for x in decoded if x.get('type')=='page' and str(x.get('url','')).startswith('https://appassets.androidplatform.net/prototype/index.html?')]
    # Never store nav nonce or debugger websocket URL.
    obs={'status':status,'target_count':len(decoded),'exact_appassets_targets':len(exact)}
    if not expect:
     raise AssertionError('Nondebug WebView unexpectedly reachable')
    assert status==200 and len(exact)==1,'Diagnostic control expected target not found'
  except urllib.error.HTTPError as error:
   raise AssertionError('Unexpected reachable HTTP endpoint '+str(error.code))
  except (urllib.error.URLError,ConnectionError,TimeoutError,OSError):
   assert not expect,'Diagnostic control could not connect'
   obs={'status':'CONNECTION_REFUSED_OR_CLOSED','exact_appassets_targets':0}
  results['cases']['cdp_'+label]=obs
 finally:
  adb('forward','--remove',local,check=False);forwards.remove(local)
def prep_server():
 # Add strictly synthetic request ledger to exact existing server source; omit authentication cookie/token values.
 src=(repo/'labs/g17-loopback-tls/android-fixture-server.mjs').read_text(encoding='utf-8')
 for old,new in [
 ('requests++;assert.equal(q.socket.remoteAddress', "requests++;console.log('LAB_REQUEST '+q.method+' '+q.url);assert.equal(q.socket.remoteAddress"),
 ("server.listen(18443,'127.0.0.1'", "server.on('tlsClientError',()=>console.log('LAB_TLS_REJECT'));server.listen(18443,'127.0.0.1'")]:
  assert src.count(old)==1
  src=src.replace(old,new)
 server_file=certs/'fixture-ledger.mjs';assert not server_file.exists()
 server_file.write_text(src,encoding='utf-8')
 return server_file
def run_server(which,src):
 global server
 fp=certs/(which+'.server.log')
 assert not fp.exists()
 out=fp.open('x')
 server=subprocess.Popen(['node',str(src),str(certs/(which+'.pem')),str(certs/(which+'.key')),str(stage/'assets/fixtures/new.txt')],stdout=out,stderr=subprocess.STDOUT,text=True)
 out.close()
 deadline=time.monotonic()+15
 while time.monotonic()<deadline:
  if server.poll() is not None:raise AssertionError('Fixture server died')
  if 'LOOPBACK_READY 799e45afabd1656d81a11d2e780d776f5452ba9e1c0b02fa90847f44222e9e46' in fp.read_text():return fp
  time.sleep(.3)
 raise AssertionError('No fixture readiness')
def stop_server():
 global server
 if server:
  if server.poll() is None:
   server.send_signal(signal.SIGINT)
   try:server.wait(timeout=8)
   except subprocess.TimeoutExpired:server.terminate();server.wait(timeout=5)
  server=None
try:
 verify_apks();preflight()
 src=prep_server()
 adb('reverse','tcp:18443','tcp:18443')
 reverse=True
 assert re.search(r'^\S*\s*tcp:18443 tcp:18443$',adb('reverse','--list'),re.M),'scoped reverse missing'
 assert 'Success' in adb('install',release,timeout=120),'lab install failed';installed=True; verify_installed(release)
 # Wrong trust anchor must reach actual native bridge and produce a TLS handshake error,
 # while no HTTP route is admitted. Native proof intentionally blocks inert startup on denial.
 wronglog=run_server('wrong',src)
 pid=start_app();wrong_pid=pid;logawait(pid,'BH_G17_PHASE','BH_G17_CONNECT_DENIED',seconds=140)
 deadline=time.monotonic()+10
 while time.monotonic()<deadline and 'LAB_TLS_REJECT' not in wronglog.read_text():time.sleep(.5)
 data=wronglog.read_text();assert 'LAB_TLS_REJECT' in data and 'LAB_REQUEST' not in data,'wrong CA HTTP admission or missing TLS denial witness'
 mark('wrong_CA_real_TLS_no_HTTP');stop_app();stop_server()
 goodlog=run_server('trusted',src)
 pid=start_app();pid,counts=check_boot();results['cases']['native_bridge_and_drive_before_cold']=counts
 # Verify an actual UI entrypoint can be operated on healthy nondebug runtime.
 tap(find_label({'Biblioteca'}))
 find_label({'Luna del librero','Importar desde Drive','Buscar en la biblioteca'})
 mark('actual_library_entrypoint')
 cdp(pid,'release_before_cold',False)
 stop_app();pid=start_app();pid,counts=check_boot();results['cases']['native_bridge_and_drive_after_cold']=counts
 cdp(pid,'release_after_cold',False)
 offline_check('after-cold')
 data=goodlog.read_text();assert 'LAB_DENIED' not in data
 requests=collections.Counter(re.findall(r'^LAB_REQUEST (\S+ \S+)$',data,re.M))
 required=('POST /__bookhaven/login','GET /__bookhaven/v2/catalog','GET /__bookhaven/v2/catalog?folder=fixture-child','GET /__bookhaven/v2/file/fixture-new-txt?version=fixture-v1','GET /__bookhaven/v2/file/fixture-range-invalid?version=fixture-v1','GET /__bookhaven/v2/file/fixture-cancel?version=fixture-v1','POST /__bookhaven/logout')
 allowed=set(required)|{'GET /__bookhaven/v2/catalog?cursor=fixture-next','GET /__bookhaven/v2/catalog?folder=fixture-parent'}
 assert not (set(requests)-allowed),'unexpected synthetic fixture route'
 for k in required:assert requests[k]>0,'missing TLS request witness: '+k
 results['cases']['tls_request_ledger']=dict(sorted(requests.items()))
 # Same package/signer, exact assets, only independent debug-control Activity flag differs.
 # The CI-created synthetic installation is the only package updated.
 stop_app();assert 'Success' in adb('install','-r',control,timeout=120);verify_installed(control)
 pid=start_app();pid,_=check_boot();cdp(pid,'diagnostic_positive',True)
 stop_app();assert 'Success' in adb('install','-r',release,timeout=120);verify_installed(release)
 pid=start_app();pid,_=check_boot();cdp(pid,'release_restored',False)
 offline_check('release-restored')
 results['overall']='PASS_SUBTEST_ONLY'
except BaseException as e:
 results['overall']='FAIL_OR_NOT_RUN';results['failure']=type(e).__name__+': '+str(e)[:200]
 raise
finally:
 # Count only a fixed allowlist and fixture ledger prefixes. Never persist raw log lines,
 # URL, header, token, nonce or arbitrary exception detail. These diagnostics are not PASS.
 if wrong_pid:
  try:
   raw=logs(wrong_pid,'BH_G17_PHASE')
   names=('START','SECURE_HOST_READY','ACTIVATED','AUTHORITY_READY','GAME_IMPORTED','FRAME_READY','COMPOSED_START','COMPOSED_PASS','DRIVE_START','SIX_FIXTURE_PASS','CONNECT_START','CONNECT_ACCEPTED','DRIVE_PASS','BOOTSTRAP_FAILED','BOOTSTRAP_BRIDGE_TIMEOUT','BOOTSTRAP_FRAME_TIMEOUT')
   results['wrong_CA_phase_counts']={n:len(re.findall(r'BH_G17_PHASE '+n+r'$',raw,re.M)) for n in names}
   results['wrong_CA_denial_marker_count']=len(re.findall(r'BH_G17_CONNECT_DENIED$',raw,re.M))
  except Exception:results['wrong_CA_phase_counts']='UNAVAILABLE'
 if wronglog and wronglog.is_file():
  t=wronglog.read_text();results['wrong_CA_fixture_receipts']={'ready':t.count('LOOPBACK_READY '),'tls_error':t.count('LAB_TLS_REJECT'),'http_requests':len(re.findall(r'^LAB_REQUEST ',t,re.M))}
 if installed:
  try:stop_app()
  except Exception:results['cleanup_app_stop']='FAILED'
 for f in forwards:
  adb('forward','--remove',f,check=False)
 if reverse:
  adb('reverse','--remove','tcp:18443',check=False)
 stop_server()
 try:results['cleanup_reverse_remaining']=bool(adb('reverse','--list',check=False)) if reverse else False
 except Exception:results['cleanup_reverse_remaining']='UNKNOWN'
 # Only public-safe sanitized JSON; never emit cert keys, session cookies, tokens, raw app data.
 report_file.parent.mkdir(parents=True,exist_ok=True)
 report_file.write_text(json.dumps(results,indent=2)+'\n',encoding='utf-8')
 print('G17 CI report',results['overall'])
