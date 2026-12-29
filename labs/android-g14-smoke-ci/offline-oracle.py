#!/usr/bin/env python3
"""Fail-closed offline oracle for one expressly disposable API35 GitHub AVD. No raw dumps retained."""
import argparse,json,os,pathlib,re,subprocess,time,ipaddress
PKGS=('org.brick.bookhaven.g14perfbase','org.brick.bookhaven.g14perfcandidate')
AVD='BookHavenG14PDFCI'
IDENTITY=('1','user','0','35','1')
PROPS=('ro.kernel.qemu','ro.build.type','ro.debuggable','ro.build.version.sdk','sys.boot_completed')
KEY=re.compile(r'^(?:mobile_data(?:[0-9]+|_always_on)?|device_provisioning_mobile_data)$')
SIM={'ABSENT','READY','NOT_READY','PIN_REQUIRED','PUK_REQUIRED','NETWORK_LOCKED','PERM_DISABLED','CARD_IO_ERROR','CARD_RESTRICTED','LOADED','PRESENT'}
class OracleError(RuntimeError):pass
def require(condition,label):
 if not condition:raise OracleError(label)
def settings_rows(raw):
 result={}
 for line in raw.splitlines():
  k,sep,v=line.partition('=')
  if not KEY.fullmatch(k):continue
  require(sep=='=' and v in ('0','1') and k not in result,'UNKNOWN_OR_DUPLICATE_DATA_SETTING')
  result[k]=v
 return result
def connectivity(raw):
 require('Permission Denial' not in raw and 'DUMP TIMEOUT' not in raw,'CONNECTIVITY_DUMP_UNAVAILABLE')
 lines=raw.splitlines()
 defaults=[l.strip().removeprefix('Active default network: ') for l in lines if l.strip().startswith('Active default network: ')]
 require(len(defaults)==1 and bool(defaults[0]),'UNKNOWN_DEFAULT_NETWORK')
 start=[i for i,l in enumerate(lines) if l.strip()=='Current Networks:']
 require(len(start)==1,'UNKNOWN_CURRENT_NETWORKS_SECTION')
 i=start[0];indent=len(lines[i])-len(lines[i].lstrip())
 block=[];ended=False
 for l in lines[i+1:]:
  if not l.strip():continue
  d=len(l)-len(l.lstrip())
  if d<=indent:ended=True;break
  block.append((d,l.strip()))
 require(ended,'TRUNCATED_CURRENT_NETWORKS_SECTION')
 agents=[]
 if block:
  nominal=min(d for d,_ in block)
  for d,l in block:
   if d!=nominal:continue
   require(l.startswith('NetworkAgentInfo') and 'Capabilities:' in l,'UNKNOWN_NETWORK_AGENT_CAPABILITIES')
   agents.append(l)
 return {'default_network':'none' if defaults[0]=='none' else 'present','current_network_agents':len(agents),
         'internet_capable_agents':sum(bool(re.search(r'\bINTERNET\b',l)) for l in agents)}
def routes(raw):
 # AOSP DummyNetwork.cpp creates dummy0 as a blackhole: apps cannot bind it.
 # Admit only the exact static default shapes actually observed, no via/gateway,
 # and only when independent radio/network predicates also pass twice.
 blocked={'unreachable','prohibit','blackhole','throw'}
 usable=0;dummy=0;other=0
 for l in raw.splitlines():
  p=l.split()
  if not p:continue
  require(not any(x in l.lower() for x in ('permission denied','operation not permitted','rtnetlink answers','cannot bind','unknown command','usage:')),'ROUTE_DUMP_UNAVAILABLE')
  kind=p[0] if p[0] in blocked|{'unicast','local','broadcast','multicast','anycast'} else 'unicast'
  pos=1 if p[0] in blocked|{'unicast','local','broadcast','multicast','anycast'} else 0
  require(len(p)>pos,'UNKNOWN_ROUTE_SYNTAX')
  dest=p[pos]
  if dest=='default':is_default=True
  else:
   try:is_default=ipaddress.ip_network(dest,strict=False).prefixlen==0
   except ValueError:raise OracleError('UNKNOWN_ROUTE_SYNTAX') from None
  if kind in blocked:continue
  if is_default:
   if p in (['default','dev','dummy0','table','1002','proto','static','scope','link'],['default','dev','dummy0','table','1002','proto','static','metric','1024','pref','medium']):
    dummy+=1;continue
   if 'via' not in p and 'dev' in p and p.index('dev')+1<len(p) and p[p.index('dev')+1]=='lo':continue
   usable+=1;continue
  # All non-default routes must be local/loopback or dummy0 with no next hop;
  # reject unknown devices and any routed via path regardless of default state.
  if 'via' not in p and 'dev' in p and p.index('dev')+1<len(p):
   dev=p[p.index('dev')+1];net=ipaddress.ip_network(dest,strict=False)
   if dev=='lo' and (net.subnet_of(ipaddress.ip_network('127.0.0.0/8')) if net.version==4 else net.subnet_of(ipaddress.ip_network('::1/128'))):continue
   if dev=='dummy0' and net.version==6 and (net.subnet_of(ipaddress.ip_network('fe80::/64')) or (kind=='multicast' and net.subnet_of(ipaddress.ip_network('ff00::/8')))):
    if 'table' in p and p[p.index('table')+1] in ('1002','local'):continue
  other+=1
 return usable,dummy,other
def qualifies(o):
 return (o['airplane_mode']=='1' and o['airplane_command']=='enabled' and o['wifi_on']=='0'
  and o['base_mobile_data']=='0' and o['mobile_data_enabled_key_count']==0
  and o['always_on_key']=='0' and o['provisioning_key'] in ('0','not_present')
  and (o['device_provisioned']=='1' or o['provisioning_key']=='0') and o['default_network']=='none'
  and o['current_network_agents']==0 and o['internet_capable_agents']==0
  and o['usable_ipv4_default_routes']==0 and o['usable_ipv6_default_routes']==0
  and o['other_ipv4_routes']==0 and o['other_ipv6_routes']==0)
def account_count(raw):
 require('Permission Denial' not in raw and 'DUMP TIMEOUT' not in raw,'ACCOUNT_COUNT_UNAVAILABLE')
 counts=[int(x) for x in re.findall(r'^\s*Accounts:\s*(\d+)\s*$',raw,re.M)]
 require(bool(counts),'UNKNOWN_ACCOUNT_COUNT')
 return sum(counts)
def self_test():
 assert account_count('User 0:\n  Accounts: 0\n')==0
 assert account_count('User 0:\n  Accounts: 1\nUser 10:\n  Accounts: 0\n')==1
 try:account_count('unrecognized account service output')
 except OracleError:pass
 else:raise AssertionError('unknown account count accepted')
 raw='Active default network: none\n\nCurrent Networks:\n\nStatus for known UIDs:\n'
 assert connectivity(raw)=={'default_network':'none','current_network_agents':0,'internet_capable_agents':0}
 noninternet=raw.replace('Current Networks:\n\n','Current Networks:\n  NetworkAgentInfo{network{100} nc{[ Transports: CELLULAR Capabilities: MMS&NOT_RESTRICTED ]}}\n    Requests: INTERNET\n')
 assert connectivity(noninternet)['internet_capable_agents']==0
 assert connectivity(noninternet.replace('MMS&NOT_RESTRICTED','INTERNET&NOT_RESTRICTED'))['internet_capable_agents']==1
 assert connectivity(raw.replace('network: none','network: 100'))['default_network']=='present'
 for bad in (raw.replace('Status for known UIDs:\n',''),raw.replace('Current Networks:\n','Current Networks:\n  ambiguous row\n'),raw.replace('Active default network: none\n','')):
  try:connectivity(bad)
  except OracleError:pass
  else:raise AssertionError('unknown network fixture accepted')
 assert routes('unreachable default dev lo table 100\nlocal 127.0.0.1 dev lo\n')==(0,0,0)
 assert routes('default dev dummy0 table 1002 proto static scope link\nlocal ::1 dev lo table local proto kernel metric 0 pref medium\n')==(0,1,0)
 assert routes('default dev dummy0 table 1002 proto static metric 1024 pref medium\nfe80::/64 dev dummy0 table 1002 proto kernel metric 256 pref medium\n')==(0,1,0)
 assert routes('default via 10.0.2.2 dev dummy0 table 1002 proto static scope link')==(1,0,0)
 assert routes('default dev dummy0 table 1003 proto static scope link')==(1,0,0)
 assert routes('default dev dummy1 table 1002 proto static scope link')==(1,0,0)
 assert routes('192.0.2.0/24 dev eth0 table 100')==(0,0,1)
 assert routes('192.0.2.0/24 via 192.0.2.1 dev dummy0 table 1002')==(0,0,1)
 assert routes('192.0.2.0/24 dev dummy0 table 1002')==(0,0,1)
 assert routes('local fe80::b0cb:1fff:fe2a:540 dev dummy0 table local proto kernel metric 0 pref medium\nmulticast ff00::/8 dev dummy0 table 1002 proto kernel metric 256 pref medium')==(0,0,0)
 assert routes('local 127.0.0.1 dev lo table local proto kernel scope host src 127.0.0.1\nbroadcast 127.255.255.255 dev lo table local proto kernel scope link src 127.0.0.1')==(0,0,0)
 assert routes('default via 10.0.2.2 dev eth0 table 100\n')==(1,0,0)
 assert routes('unicast ::/0 dev wlan0\n')==(1,0,0)
 for bad in ('RTNETLINK answers: Operation not permitted','bad output'):
  try:routes(bad)
  except OracleError:pass
  else:raise AssertionError('unknown routes accepted')
 assert settings_rows('mobile_data=0\nmobile_data1=1\nmobile_data_always_on=0\nprivate_key=not-collected')=={'mobile_data':'0','mobile_data1':'1','mobile_data_always_on':'0'}
 for bad in ('mobile_data=null','mobile_data=0\nmobile_data=1'):
  try:settings_rows(bad)
  except OracleError:pass
  else:raise AssertionError('unknown setting accepted')
 print('PASS synthetic offline-oracle parser positives/negatives; no runtime claim')
def main():
 p=argparse.ArgumentParser();p.add_argument('--adb',required=True);p.add_argument('--port',type=int,default=5037);p.add_argument('--serial',required=True);p.add_argument('--setup',action='store_true');p.add_argument('--report',type=pathlib.Path,required=True);a=p.parse_args()
 require(os.environ.get('GITHUB_ACTIONS')=='true' and os.environ.get('GITHUB_REPOSITORY')=='brickbuildersit-sudo/brick-bookhaven' and os.environ.get('GITHUB_REF')=='refs/heads/refactor/r50.5-engineering' and re.fullmatch(r'emulator-\d+',a.serial),'EXACT_EPHEMERAL_CI_ONLY')
 require(not a.report.exists(),'NEW_REPORT_REQUIRED')
 r={'scope':'isolated G14 PDF smoke emulator only; no actual phone or SIM identifiers','mode':'setup' if a.setup else 'read_only_check','status':'NOT_RUN','observations':[]}
 root=[a.adb,'-P',str(a.port)]
 def call(label,*args,scoped=True):
  argv=root+(['-s',a.serial] if scoped else [])+list(args)
  try:rs=subprocess.run(argv,capture_output=True,text=True,timeout=10)
  except subprocess.TimeoutExpired:raise OracleError(label+'_TIMEOUT') from None
  require(rs.returncode==0,label+'_EXIT_'+str(rs.returncode))
  require(not rs.stderr.strip(),label+'_STDERR')
  return rs.stdout.strip()
 def shell(label,*args):return call(label,'shell',*args)
 def global_setting(key):return shell('GET_'+key,'settings','get','global',key)
 def sim_states():
  values=[x.strip() for x in shell('SIM_STATE','getprop','gsm.sim.state').split(',')]
  require(values and all(x in SIM for x in values),'SIM_STATE_UNKNOWN')
  return sorted(values)
 def identity():
  dev=call('ADB_DEVICES','devices',scoped=False)
  lines=[x.split() for x in dev.splitlines()[1:] if x.strip()]
  require(lines==[[a.serial,'device']],'ONE_CI_DEVICE_REQUIRED')
  name=call('AVD_IDENTITY','emu','avd','name').splitlines()
  require(name and name[0].strip()==AVD,'WRONG_AVD')
  props=tuple(shell('DEVICE_PROP','getprop',k) for k in PROPS)
  require(props==IDENTITY,'WRONG_ANDROID_IDENTITY')
  accounts=account_count(shell('DUMP_ACCOUNT_COUNT','dumpsys','account'))
  require(accounts==0,'ACCOUNT_PRESENT')
  r['device']={'avd':AVD,'api':35,'user_build':True,'emulator':True,'account_count':accounts}
 def observe():
  data=settings_rows(shell('READ_DATA_SETTINGS','settings','list','global'))
  # Do not retain per-subscription identifiers or raw device dumps.
  provisioning=global_setting('device_provisioned')
  require(provisioning in ('0','1'),'PROVISIONING_STATE_UNKNOWN')
  base=global_setting('mobile_data');air=global_setting('airplane_mode_on');wifi=global_setting('wifi_on')
  require(base in ('0','1') and air in ('0','1') and wifi in ('0','1'),'RADIO_SETTING_UNKNOWN')
  require(data.get('mobile_data')==base,'DATA_SETTINGS_INCONSISTENT')
  cmd= shell('AIRPLANE_COMMAND_STATE','cmd','connectivity','airplane-mode')
  require(cmd in ('enabled','disabled'),'AIRPLANE_COMMAND_UNKNOWN')
  row={'sim_states':sim_states(),'airplane_mode':air,'airplane_command':cmd,'wifi_on':wifi,
       'base_mobile_data':base,'mobile_data_key_count':len(data),'mobile_data_enabled_key_count':sum(v=='1' for v in data.values()),
       'always_on_key':data.get('mobile_data_always_on','not_present'),'provisioning_key':data.get('device_provisioning_mobile_data','not_present'),
       'device_provisioned':provisioning}
  row.update(connectivity(shell('DUMP_CONNECTIVITY','dumpsys','connectivity')))
  for ver in ('4','6'):
   usable,dummy,other=routes(shell('IPV'+ver+'_ROUTES','ip','-'+ver,'route','show','table','all'))
   row['usable_ipv'+ver+'_default_routes']=usable
   row['aosp_dummy0_ipv'+ver+'_blackhole_defaults']=dummy
   row['other_ipv'+ver+'_routes']=other
  return row
 try:
  identity()
  if a.setup:
   require(not call('PREEXISTING_REVERSE','reverse','--list'),'PREEXISTING_REVERSE')
   # pm list packages succeeds on no match; no data reset or package update.
   for pkg in PKGS:require(('package:'+pkg) not in shell('PREEXISTING_PACKAGE','pm','list','packages',pkg).splitlines(),'PREEXISTING_PACKAGE')
   existing=settings_rows(shell('INITIAL_DATA_SETTINGS','settings','list','global'))
   r['initial_data_enabled_count']=sum(v=='1' for v in existing.values())
   r['initial_sim_states']=sim_states()
   shell('AIRPLANE_ON','cmd','connectivity','airplane-mode','enable')
   shell('WIFI_OFF','cmd','wifi','set-wifi-enabled','disabled')
   shell('PHONE_DATA_OFF','cmd','phone','data','disable')
   # Only exact approved enablement keys, on this disposable AVD.
   for k in sorted(set(existing)|{'mobile_data','mobile_data_always_on','device_provisioning_mobile_data'}):
    shell('SET_DATA_OFF','settings','put','global',k,'0')
   # Repeat the actual state command after settings writes; awaiting OS observations below.
   shell('PHONE_DATA_OFF','cmd','phone','data','disable')
  deadline=time.monotonic()+30;prev=None
  while time.monotonic()<deadline:
   obs=observe();r['observations'].append(obs)
   if qualifies(obs) and obs==prev:
    r['status']='PASS';print('PASS two stable offline observations (radio, data keys, no current INTERNET agents, no usable IPv4/6 defaults)');return
   prev=obs if qualifies(obs) else None
   time.sleep(2)
  raise OracleError('NO_TWO_STABLE_OFFLINE_OBSERVATIONS')
 except OracleError as error:
  r['status']='FAIL';r['failure']=str(error);raise
 finally:
  a.report.parent.mkdir(parents=True,exist_ok=True)
  a.report.write_text(json.dumps(r,indent=2)+'\n')
if __name__=='__main__':
 import sys
 if sys.argv[1:]==['--self-test']:self_test()
 else:main()
