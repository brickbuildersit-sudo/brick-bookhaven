#!/usr/bin/env python3
"""Strict causal diagnostic on disposable API35 user AVD; not a product gate."""
import argparse,hashlib,json,os,pathlib,re,signal,subprocess,zipfile
PKG='org.brick.bookhaven.g13axcausal';COMPONENT=PKG+'/.CausalProbe'
NAMES={'native':'QA Native checkbox','plain':'QA Web plain checkbox','styled':'QA Web styled checkbox','hidden-ref':'QA Web hidden label checkbox','full':'QA Web full theme checkbox','negative':None}
ROLES={'android.widget.CheckBox','android.widget.Button','android.widget.Switch','android.widget.ToggleButton','android.widget.TextView','android.view.View','OTHER'}
STATE_KEYS={'role','checkable','checkedRaw','stateDescription','visible','enabled','clickable','focusAction','clickAction','axFocused','bounds'}
def need(v,msg):
 if not v:raise RuntimeError(msg)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def state(s):
 need(isinstance(s,dict) and set(s)==STATE_KEYS,'Unexpected AX sample fields')
 need(s['role'] in ROLES and s['stateDescription'] in {'ABSENT','OTHER','UNAVAILABLE','ON','OFF','CHECKED','NOT_CHECKED'},'Unexpected AX role/state token')
 need(all(isinstance(s[k],bool) for k in STATE_KEYS-{'role','stateDescription','bounds'}),'Invalid boolean state')
 b=s['bounds'];need(isinstance(b,list) and len(b)==4 and all(type(n) is int and -10000<=n<=10000 for n in b),'Invalid AX bounds')
def sample(s):
 need(isinstance(s,dict) and set(s)=={'direct','copy','copyMatches'},'Invalid AX direct/copy sample')
 state(s['direct']);state(s['copy'])
 need(type(s['copyMatches']) is bool and s['copyMatches']==(s['direct']==s['copy']),'AX copy witness mismatch')
def mapped(s,expected):
 return s['copyMatches'] and all(s[m]['role']=='android.widget.CheckBox' and s[m]['checkable'] and s[m]['checkedRaw']==expected for m in ('direct','copy'))
def validate_row(row,ident):
 need(isinstance(row,dict) and row.get('id')==ident,'Unexpected control ID')
 allowed={'id','name','result','reason','fixtureInitial','initial','focusVerified','firstActionAccepted','fixtureAfterFirst','fixtureFirstTransition','afterFirst','secondActionAccepted','fixtureAfterSecond','fixtureSecondTransition','afterSecond','nativeStateRoundTrip','fixtureRoundTrip'}
 keys={'initial','focusTarget','focused','firstTarget','afterFirst','secondTarget','afterSecond'}
 allowed|={k+suffix for k in keys for suffix in ('NamedCount','ObservedRoles')}
 allowed|={k+suffix for k in ('initial','afterFirst','afterSecond') for suffix in ('Immediate','Polls','Settled')}
 need(set(row)<=allowed,'Unexpected control evidence field')
 if ident!='negative':need(row.get('name')==NAMES[ident],'Unexpected control name')
 else:need('name' not in row,'Unexpected negative control name')
 for key,value in row.items():
  if key.endswith('NamedCount'):need(type(value) is int and 0<=value<=4096,'Invalid named-node count')
  elif key.endswith('ObservedRoles'):need(isinstance(value,list) and len(value)<=len(ROLES) and len(set(value))==len(value) and all(v in ROLES for v in value),'Invalid role inventory')
  elif key in ('initial','afterFirst','afterSecond') or key.endswith('Immediate'):sample(value)
  elif key.endswith('Polls'):need(type(value) is int and 1<=value<=100,'Invalid AX settlement polls')
  elif key=='reason':need(isinstance(value,str) and re.fullmatch('[A-Z][A-Za-z0-9_]{1,80}',value),'Unexpected diagnostic reason')
  elif key not in ('id','name','result'):need(type(value) is bool,'Invalid actionable evidence boolean')
 if ident=='negative':
  if row.get('result') in ('FAIL','FAIL_EXPECTED_NEGATIVE'):return
  need(row.get('result')=='PASS_EXPECTED_NEGATIVE','Invalid negative result')
  s=row['initial'];need(s['copyMatches'] and all(s[m]['role']=='android.widget.Button' and not s[m]['checkable'] for m in ('direct','copy')),'Noncheckable negative not witnessed')
  return
 if row.get('result')=='FAIL_DIAGNOSTIC':return
 need(row.get('result') in {'PASS_AX','DIAGNOSTIC_STATE_OR_ACTION_FAIL'},'Unknown control result')
 need(all(k in row for k in ('initial','afterFirst','afterSecond','focusVerified','fixtureInitial','fixtureAfterFirst','fixtureAfterSecond','firstActionAccepted','fixtureFirstTransition','secondActionAccepted','fixtureSecondTransition','nativeStateRoundTrip','fixtureRoundTrip')),'Incomplete control evidence')
 for key,expected in [('initial',False),('afterFirst',True),('afterSecond',False)]:
  need(all(key+suffix in row for suffix in ('Immediate','Polls','Settled')),'Missing bounded AX settlement evidence')
  need(row[key+'Settled']==mapped(row[key],expected),'AX settlement witness mismatch')
 states=mapped(row['initial'],False) and mapped(row['afterFirst'],True) and mapped(row['afterSecond'],False)
 dom=(not row['fixtureInitial'] and row['firstActionAccepted'] and row['fixtureFirstTransition'] and row['fixtureAfterFirst']
      and row['secondActionAccepted'] and row['fixtureSecondTransition'] and not row['fixtureAfterSecond'])
 need(row['nativeStateRoundTrip']==states and row['fixtureRoundTrip']==dom,'State/action witness disagreement')
 need((row['result']=='PASS_AX')==(states and dom and row['focusVerified']),'False AX pass')
def validate_report(report,scale):
 keys={'scope','api','provider','providerVersion','fontScale','density','rows','providerStable','diagnosticComplete','gate','error'}
 need(isinstance(report,dict) and set(report)<=keys and report.get('gate')=='NOT_RUN','Unexpected causal report scope')
 if 'error' in report:need(re.fullmatch('[A-Z][A-Za-z0-9_]{1,80}',report['error']) is not None,'Unsafe diagnostic error')
 if 'rows' not in report:
  need(report.get('diagnosticComplete') is False,'False incomplete diagnostic');return
 need(report.get('scope')=='isolated synthetic causal diagnostic only' and report.get('api')==35 and type(report.get('fontScale')) in (int,float) and report.get('fontScale')==scale,'Incorrect profile')
 need(report.get('provider') in {'com.google.android.webview','com.android.webview'} and isinstance(report.get('providerVersion'),str) and re.fullmatch('[0-9.]{3,40}',report['providerVersion']),'Invalid provider')
 need(type(report.get('density')) is int and 100<=report['density']<=1000,'Invalid density')
 rows=report['rows'];need(isinstance(rows,list) and len(rows)<=6,'Invalid control count')
 for row,ident in zip(rows,NAMES):validate_row(row,ident)
 complete=len(rows)==6 and report.get('providerStable') is True and rows[0]['result']=='PASS_AX' and rows[5]['result']=='PASS_EXPECTED_NEGATIVE' and all(r['result']!='FAIL_DIAGNOSTIC' for r in rows[1:5])
 need(report.get('diagnosticComplete')==complete,'False diagnostic completion')
def classify(r):
 rows={x['id']:x for x in r.get('rows',[])}
 if rows.get('native',{}).get('result')!='PASS_AX':return 'NATIVE_CONTROL_FAIL'
 if rows.get('negative',{}).get('result')!='PASS_EXPECTED_NEGATIVE':return 'NEGATIVE_ORACLE_FAIL'
 if not r.get('diagnosticComplete'):return 'INCOMPLETE'
 if rows['plain']['result']!='PASS_AX':
  if not rows['plain']['nativeStateRoundTrip'] and rows['plain']['fixtureRoundTrip']:return 'WEBVIEW_STATE_MISSING_WITHOUT_CSS'
  return 'WEBVIEW_BARE_ACTION_OR_STATE_FAIL'
 for k,code in [('styled','STYLED_VARIANT_DIFFERENCE'),('hidden-ref','HIDDEN_LABEL_VARIANT_DIFFERENCE'),('full','FOCUS_ONLY_THEME_VARIANT_DIFFERENCE')]:
  if rows[k]['result']!='PASS_AX':return code
 return 'ALL_CONTROL_AX_PASS_PRODUCT_HOST_DIFFERENCE'
def parse_result(raw,scale):
 need(len(raw)<=65536,'Causal output cap')
 matches=re.findall(r'^INSTRUMENTATION_RESULT: reportJson=(.+)$',raw,re.M)
 codes=re.findall(r'^INSTRUMENTATION_CODE: (-?\d+)$',raw,re.M)
 need(len(matches)==len(codes)==1,'Missing or ambiguous instrumentation output')
 # No arbitrary device logs/unknown fields emitted; only verified report.
 r=json.loads(matches[0]);validate_report(r,scale)
 need((codes[0]=='-1')==r['diagnosticComplete'],'Instrumentation result disagreement')
 r['classification']=classify(r);return r
def main():
 need(os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('RUNNER_OS')=='Linux','Disposable CI only')
 p=argparse.ArgumentParser()
 for f in ('adb','serial','avd-name','aapt2','apksigner','revision'):p.add_argument('--'+f,required=True)
 for f in ('apk','build-report','out'):p.add_argument('--'+f,required=True,type=pathlib.Path)
 a=p.parse_args();need(re.fullmatch('emulator-[0-9]+',a.serial) and re.fullmatch('[a-f0-9]{40}',a.revision),'Physical device or unknown revision refused')
 receipt=json.loads(a.build_report.read_text())
 need(receipt['package']==PKG and receipt['revision']==a.revision and receipt['compile']=='PASS' and receipt['runtime']=='NOT_RUN' and receipt['permissions']==[],'Build receipt mismatch')
 need(sha(a.apk)==receipt['sha256'],'APK digest mismatch')
 need(receipt['cssBlob']=='d16a2728c4a4aed6b84e93daba791c11ba52648f' and receipt['moduleBlob']=='ec0622e22b1656966ba4a378370230f29256e433','Product CSS mismatch')
 sig=subprocess.check_output([a.apksigner,'verify','--verbose','--print-certs',str(a.apk)],text=True,timeout=30)
 need('Number of signers: 1' in sig and 'Verified using v2 scheme (APK Signature Scheme v2): true' in sig and 'Verified using v3 scheme (APK Signature Scheme v3): true' in sig,'Signature scheme mismatch')
 need(re.findall('certificate SHA-256 digest: ([a-f0-9]{64})',sig)==[receipt['signerSha256']],'Signer mismatch')
 need(subprocess.check_output([a.aapt2,'dump','permissions',str(a.apk)],text=True,timeout=30).strip().splitlines()==['package: '+PKG],'Wrong APK package/permissions')
 with zipfile.ZipFile(a.apk) as z:
  names=z.namelist();need(z.testzip() is None and len(names)==len(set(names)) and 'classes.dex'in names,'Invalid APK')
  assets={n:hashlib.sha256(z.read(n)).hexdigest() for n in names if n.startswith('assets/')}
  need(set(assets)=={'assets/bare.html','assets/causal.html','assets/exact-theme.css'} and assets==receipt['assetSha256'],'Unexpected asset payload')
 base=[a.adb,'-s',a.serial]
 def adb(*args,timeout=40,check=True):return subprocess.run([*base,*args],text=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,timeout=timeout,check=check).stdout.strip()
 devices=subprocess.check_output([a.adb,'devices'],text=True,timeout=30)
 need([l.split() for l in devices.splitlines()[1:] if l.strip()]==[[a.serial,'device']],'Expected exactly one disposable emulator')
 need(adb('emu','avd','name').splitlines()[0]==a.avd_name=='BookHavenLabCI35','Unexpected AVD')
 props={k:adb('shell','getprop',k) for k in ('ro.kernel.qemu','sys.boot_completed','ro.build.type','ro.debuggable','ro.build.version.sdk')}
 need(list(props.values())==['1','1','user','0','35'],'Unexpected device profile')
 def offline():
  return adb('shell','settings','get','global','airplane_mode_on')=='1' and adb('shell','settings','get','global','wifi_on')=='0'
 need(offline(),'Offline radio not verified')
 counts=re.findall(r'^ *Accounts: (\d+)$',adb('shell',"dumpsys account | grep -E '^ *Accounts: [0-9]+$'"),re.M)
 need(counts and all(x=='0' for x in counts),'Account-free emulator unverified')
 need(not adb('shell','pm','path',PKG,check=False).startswith('package:'),'Pre-existing lab refused')
 original=adb('shell','settings','get','system','font_scale');need(re.fullmatch('null|[0-9]+(?:\\.[0-9]+)?',original),'Unexpected font setting')
 a.out.mkdir(parents=True,exist_ok=False);report={'revision':a.revision,'receipt':receipt,'device':props,'accountControl':'PASS','originalFontScale':original,'profiles':[],'gate':'NOT_RUN','restoration':'NOT_RUN','cleanup':'NOT_RUN'}
 installed=False
 def verify_installed():
  path=adb('shell','pm','path',PKG).removeprefix('package:')
  need(path.startswith('/data/app/') and '\n' not in path,'Unexpected installed path')
  need(adb('shell','sha256sum',path).split()[0]==receipt['sha256'],'Installed SHA mismatch')
 def stop(sig,_):raise KeyboardInterrupt('Termination')
 signal.signal(signal.SIGTERM,stop)
 try:
  need('Success' in adb('install',str(a.apk),timeout=90),'Install failed');installed=True;verify_installed()
  for scale in (1.0,2.0):
   adb('shell','am','force-stop',PKG);adb('shell','settings','put','system','font_scale',str(scale))
   need(float(adb('shell','settings','get','system','font_scale'))==scale,'Font scale not applied')
   need(offline(),'Offline radio before profile unverified')
   raw=adb('shell','am','instrument','-w',COMPONENT,timeout=180)
   profile=parse_result(raw,scale);profile['offlineBefore']=True;profile['offlineAfter']=offline();report['profiles'].append(profile)
   need(profile['offlineAfter'],'Offline radio after profile unverified')
   (a.out/'report.json').write_text(json.dumps(report,indent=2)+'\n')
 except Exception as e:report['error']=str(e) if isinstance(e,RuntimeError) else type(e).__name__
 finally:
  try:
   if original=='null':adb('shell','settings','delete','system','font_scale')
   else:adb('shell','settings','put','system','font_scale',original)
   after=adb('shell','settings','get','system','font_scale')
   report['restoration']='PASS' if after==original or after!='null' and original!='null' and float(after)==float(original) else 'FAIL'
  except Exception:report['restoration']='FAIL'
  if installed:
   try:verify_installed();need('Success' in adb('uninstall',PKG),'Uninstall failed');report['cleanup']='PASS' if not adb('shell','pm','path',PKG,check=False).startswith('package:') else 'FAIL'
   except Exception:report['cleanup']='FAIL'
  profiles=report['profiles'];same=len(profiles)==2 and all(p.get('providerStable') is True for p in profiles) and len({(p.get('provider'),p.get('providerVersion')) for p in profiles})==1
  report['providerSameAcrossProfiles']=same
  report['diagnosticComplete']=same and report['restoration']==report['cleanup']=='PASS' and all(p['diagnosticComplete'] and p.get('offlineBefore') is True and p.get('offlineAfter') is True for p in profiles) and 'error' not in report
  (a.out/'report.json').write_text(json.dumps(report,indent=2)+'\n')
 print(json.dumps(report));raise SystemExit(0 if report['diagnosticComplete'] else 1)
if __name__=='__main__':main()
