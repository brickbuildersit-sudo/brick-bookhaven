#!/usr/bin/env python3
"""Read-only scoped Android CI app+all attributed WebView renderers PSS snapshot.
Unknown service dump syntax, process identity or attribution fails closed. Never log raw dumps.
"""
import argparse,json,os,re,subprocess,time
PKGS={'org.brick.bookhaven.g14perfbase','org.brick.bookhaven.g14perfcandidate'}
class Invalid(ValueError):pass
def require(ok,msg):
 if not ok:raise Invalid(msg)
PROCESS=re.compile(r'ProcessRecord\{[^{}]*?\s(\d+):([^/\s}]+)/[^{}]+\}')
def process_rows(line):return [(int(p),name) for p,name in PROCESS.findall(line)]
def parse_bindings(raw,pkg,app_pid,provider):
 require('Permission Denial' not in raw and 'DUMP TIMEOUT' not in raw,'Service dump unavailable')
 require(re.fullmatch(r'[A-Za-z0-9_.]+',provider) is not None,'Provider identity')
 sections=[];cur=None
 for line in raw.splitlines():
  if re.match(r'^\s*\* ServiceRecord\{',line):
   if cur is not None:sections.append(cur)
   cur=[line]
  elif cur is not None:cur.append(line)
 if cur is not None:sections.append(cur)
 renderer_pids=set();seen=set()
 for block in sections:
  head=block[0]
  if provider+'/' not in head or not re.search(r'(SandboxedProcessService|PrivilegedProcessService)',head):continue
  approws=[];clients=[]
  for l in block[1:]:
   if re.match(r'^\s*app=ProcessRecord\{',l):approws.extend(process_rows(l))
   if 'Client AppBindRecord{' in l:clients.extend(process_rows(l))
  # No ambiguous attribution. Ignore proven inactive service only; if a client exists without app or vice versa fail.
  if not approws and not clients and any(re.match(r'^\s*app=null\s*$',x) for x in block):continue
  require(len(approws)==1 and bool(clients),'Unrecognized active renderer binding')
  pid,name=approws[0];require(pid>0 and name.startswith(provider+':') and pid!=app_pid,'Renderer process identity invalid')
  require(pid not in seen,'Duplicate renderer service PID');seen.add(pid)
  unique=set(clients);own=(app_pid,pkg) in unique
  # Refuse any mixed/shared client binding or same package with stale/wrong process.
  if own:
   require(unique=={(app_pid,pkg)},'Shared renderer with unrelated client');renderer_pids.add(pid)
  else:require(not any(name==pkg for _,name in unique),'Stale app renderer client')
 require(bool(renderer_pids),'No uniquely attributed WebView renderer');return sorted(renderer_pids)

# Android 26+ WebView external isolated service is registered under its
# *embedding* application's component by ActiveServices. The actual process
# still carries the verified WebView provider's sandbox name. API35 only here.
PROCESS_UID=re.compile(r'ProcessRecord\{[a-f0-9]+\s(\d+):([^/\s}]+)/([^{}\s]+)\}')
def uid_value(token):
 if re.fullmatch(r'[0-9]+',token):return int(token)
 m=re.fullmatch(r'u0(a|ai|i)(\d+)',token)
 require(m is not None,'Unknown ProcessRecord UID')
 base,limit={'a':(10000,9999),'ai':(90000,8999),'i':(99000,999)}[m[1]]
 n=int(m[2]);require(n<=limit,'UID suffix out of range')
 return base+n
def package_uid(raw,pkg):
 m=re.fullmatch(r'package:'+re.escape(pkg)+r' uid:(\d+)',raw.strip())
 require(m is not None and 10000<=int(m[1])<=19999,'Exact own package UID unavailable')
 return int(m[1])
def ps_identity(raw,pid,name,uid):
 lines=raw.strip().splitlines();require(len(lines)==2 and lines[0].split()==['PID','UID','NAME'],'Unknown scoped ps format')
 fields=lines[1].split();require(len(fields)==3 and fields[0].isdigit() and fields[1].isdigit(),'Malformed scoped ps identity')
 require((int(fields[0]),int(fields[1]),fields[2])==(pid,uid,name),'Runtime PID/UID/name mismatch')
 return True
def parse_own_bindings(raw,pkg,app_pid,provider,app_uid):
 require(pkg in PKGS and provider in ('com.google.android.webview','com.android.webview') and 10000<=app_uid<=19999,'Exact own scope required')
 require('Permission Denial' not in raw and 'DUMP TIMEOUT' not in raw,'Service dump unavailable')
 sections=[];cur=None
 for line in raw.splitlines():
  if re.match(r'^\s*\* ServiceRecord\{',line):
   if cur is not None:sections.append(cur)
   cur=[line]
  elif cur is not None:cur.append(line)
 if cur is not None:sections.append(cur)
 owners={}
 for block in sections:
  head=block[0]
  if not re.search(r'(SandboxedProcessService|PrivilegedProcessService)',head):continue
  # Exact known Chromium sandbox service in own app, not generic process
  # names or an un-attributed provider-wide renderer.
  m=re.fullmatch(r'\s*\* ServiceRecord\{[a-f0-9]+ u0 '+re.escape(pkg)+r'/(org\.chromium\.content\.app\.SandboxedProcessService\d+)(?::\d+)?(?: c:'+re.escape(pkg)+r')?\}\s*',head)
  require(m is not None,'Unrecognized/nonowned renderer service component')
  approws=[];clients=[]
  for line in block[1:]:
   if re.match(r'^\s*app=ProcessRecord\{',line):
    found=PROCESS_UID.findall(line);require(len(found)==1,'Malformed renderer ProcessRecord');approws.extend(found)
   if 'Client AppBindRecord{' in line:
    found=PROCESS_UID.findall(line);require(len(found)==1,'Malformed renderer client ProcessRecord');clients.extend(found)
  if not approws and not clients and any(re.match(r'^\s*app=null\s*$',x) for x in block):continue
  require(len(approws)==1 and bool(clients),'Unrecognized active renderer binding')
  p,name,uid=approws[0];p=int(p);uid=uid_value(uid)
  require(p>0 and p!=app_pid and 90000<=uid<=99999,'Renderer PID or isolated UID invalid')
  # Known Chromium provider process, optionally Android's instance suffix.
  require(re.fullmatch(re.escape(provider)+r':sandboxed_process\d+(?::'+re.escape(m[1])+r'(?::\d+)?)?',name) is not None,'Renderer provider/name/class mismatch')
  require({(int(cp),cn,uid_value(cu)) for cp,cn,cu in clients}=={(app_pid,pkg,app_uid)},'Shared/stale/nonowned renderer client')
  require(p not in owners and uid not in [v[1] for v in owners.values()],'Duplicate renderer identity')
  owners[p]=(name,uid)
 require(bool(owners),'No uniquely attributed own WebView renderer')
 return dict(sorted(owners.items()))

def parse_pss(text):
 vals=re.findall(r'\bTOTAL PSS:\s*(\d+)\b',text);require(len(vals)==1,'Unknown TOTAL PSS format')
 v=int(vals[0]);require(v>0,'Invalid PSS');return v

def parse_start_ticks(raw,pid):
 # /proc/PID/stat contains parenthesized comm that can contain spaces and parentheses.
 m=re.match(r'^(\d+) \(.*\) ([A-Za-z]) (.+)$',raw.strip());require(m and int(m[1])==pid,'Process start identity unavailable')
 fields=m[3].split();require(len(fields)>=19 and fields[18].isdigit(),'Invalid proc stat fields');ticks=int(fields[18]);require(ticks>0,'Invalid process start ticks');return ticks

def sample(adb,serial,pkg,provider,avd):
 require(os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('GITHUB_REPOSITORY')=='brickbuildersit-sudo/brick-bookhaven' and os.environ.get('GITHUB_REF')=='refs/heads/refactor/r50.5-engineering','Ephemeral CI exact repo/ref only')
 require(re.fullmatch(r'emulator-\d+',serial) and pkg in PKGS and avd in ('BookHavenG14PDFCI','BookHavenG14TXTCI'),'Dedicated G14 only')
 def run(*a,scoped=True):
  q=subprocess.run([adb,*(['-s',serial] if scoped else []),*a],capture_output=True,text=True,timeout=15);require(q.returncode==0 and not q.stderr.strip(),'ADB command failed');return q.stdout.strip()
 require([x.split() for x in run('devices',scoped=False).splitlines()[1:] if x.strip()]==[[serial,'device']],'One exact AVD only')
 require(run('emu','avd','name').splitlines()[0]==avd,'Wrong AVD')
 require([run('shell','getprop',k) for k in ('ro.kernel.qemu','ro.build.type','ro.debuggable','ro.build.version.sdk','sys.boot_completed')]==['1','user','0','35','1'],'Wrong Android image')
 require([run('shell','settings','get','global',k) for k in ('airplane_mode_on','wifi_on','mobile_data')]==['1','0','0'],'Offline radio state changed')
 provider_state=run('shell','dumpsys','webviewupdate');require(re.search(r'Current WebView package[^\n]*'+re.escape(provider)+r'(?=[ ,)])',provider_state) is not None,'WebView provider changed')
 pidraw=run('shell','pidof',pkg);require(pidraw.isdigit(),'Expected own single app PID');pid=int(pidraw)
 app_uid=package_uid(run('shell','pm','list','packages','-U','--user','0',pkg),pkg)
 def binding():
  return parse_own_bindings(run('shell','dumpsys','activity','services',pkg),pkg,pid,provider,app_uid)
 def live(p,name,uid):
  ps_identity(run('shell','ps','-w','-p',str(p),'-o','PID,UID,NAME'),p,name,uid)
  return parse_start_ticks(run('shell','cat',f'/proc/{p}/stat'),p)
 before=binding()
 def process(p,name,uid):
  first=live(p,name,uid);v=parse_pss(run('shell','dumpsys','meminfo',str(p)));last=live(p,name,uid)
  require(first==last,'PID reuse during PSS');return {'pid':p,'uid':uid,'processStartTicks':first,'pssKiB':v}
 start=time.monotonic_ns()/1e6;app=process(pid,pkg,app_uid);renderers=[]
 for p,(name,uid) in before.items():renderers.append({**process(p,name,uid),'boundToAppPid':pid,'bindingVerified':True})
 after=binding()
 require(before==after and run('shell','pidof',pkg)==str(pid),'Renderer/app changed during observation')
 require(package_uid(run('shell','pm','list','packages','-U','--user','0',pkg),pkg)==app_uid,'App UID changed')
 require(live(pid,pkg,app_uid)==app['processStartTicks'],'App identity changed')
 for r in renderers:
  name,uid=after[r['pid']]
  require(live(r['pid'],name,uid)==r['processStartTicks'],'Renderer identity changed')
 end=time.monotonic_ns()/1e6
 return {'tMs':(start+end)/2,'samplingDurationMs':end-start,'app':app,'renderers':renderers,'expectedRendererCount':len(before),'combinedKiB':app['pssKiB']+sum(r['pssKiB'] for r in renderers),'bindingScope':'OWN_APP_SERVICE_EXACT_CLIENT_PID_UID_PS_TICKS'}
def main():
 p=argparse.ArgumentParser();p.add_argument('--adb',required=True);p.add_argument('--serial',required=True);p.add_argument('--package',required=True);p.add_argument('--provider',required=True);p.add_argument('--avd',required=True);a=p.parse_args()
 try:print(json.dumps(sample(a.adb,a.serial,a.package,a.provider,a.avd)))
 except (Invalid,subprocess.TimeoutExpired) as e:print(json.dumps({'status':'NOT_AVAILABLE','reason':str(e)[:120]}));raise SystemExit(1)
if __name__=='__main__':main()
