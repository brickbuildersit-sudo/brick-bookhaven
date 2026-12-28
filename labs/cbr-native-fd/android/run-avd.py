"""Run one fresh synthetic lab only, against an existing explicitly owned AVD."""
import argparse,hashlib,pathlib,re,subprocess,time,json
p=argparse.ArgumentParser();p.add_argument('--adb',required=True);p.add_argument('--port',type=int,default=5039);p.add_argument('--serial',default='emulator-5580');p.add_argument('--avd-name',required=True);p.add_argument('--apk',type=pathlib.Path,required=True);p.add_argument('--sha256',required=True);p.add_argument('--report',type=pathlib.Path,required=True);a=p.parse_args()
assert a.port not in (5037,5038) and re.fullmatch(r'emulator-\d+',a.serial)
assert hashlib.file_digest(a.apk.open('rb'),'sha256').hexdigest()==a.sha256 and not a.report.exists()
def adb(*args,check=True):
 return subprocess.run([a.adb,'-P',str(a.port),'-s',a.serial,*args],check=check,capture_output=True,text=True,timeout=90).stdout
assert adb('emu','avd','name').splitlines()[0].strip()==a.avd_name
assert adb('shell','getprop','ro.kernel.qemu').strip()=='1'
pkg='org.brick.bookhaven.cbrfdlab'
assert 'package:' not in adb('shell','pm','path',pkg,check=False)
assert 'Success' in adb('install',str(a.apk))
cases=[('high4','cancel','PASS cancelled high4 unpublished=true'),('high4','normal','PASS normal high4 rows=110'),('high4','normal','PASS cold high4'),('high5','normal','PASS normal high5 rows=110'),('high5','normal','PASS cold high5'),('solid-predecessor-bad-crc','reject','PASS rejected solid-predecessor-bad-crc EOFException'),('rar4-solid-flag','reject','PASS rejected rar4-solid-flag EOFException')]
results=[]
try:
 for fixture,mode,expected in cases:
  adb('shell','am','force-stop',pkg)
  start=adb('shell','am','start','-W','-n',pkg+'/lab.bookhaven.cbr.CbrActivity','--es','fixture',fixture,'--es','mode',mode)
  pid=adb('shell','pidof',pkg).strip();assert pid.isdigit()
  t=time.monotonic();lines=''
  while time.monotonic()-t<120:
   lines=adb('logcat','-d','--pid='+pid,'-s','BH_CBRFD:I','*:S')
   if any(s in lines for s in ('PASS','FAIL','BLOCKED')):break
   time.sleep(.5)
  result={'fixture':fixture,'mode':mode,'expected':expected,'hostPid':pid,'start':start,'logs':lines,'seconds':time.monotonic()-t}
  results.append(result)
  assert expected in lines,lines
  if mode=='cancel':
   uid_pid=re.search(r'isolated uid=(\d+) pid=(\d+)',lines);assert uid_pid
   assert not re.search(r'\b'+uid_pid[2]+r'\b',adb('shell','ps','-A'))
finally:
 a.report.write_text(json.dumps({'apkSha256':a.sha256,'avd':a.avd_name,'api':adb('shell','getprop','ro.build.version.sdk').strip(),'cases':results,'worker':adb('logcat','-d','-s','BH_CBRFD_WORKER:I','*:S')},indent=2)+'\n')
