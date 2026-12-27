#!/usr/bin/env python3
"""Synthetic lab only: require emulator, never install over an existing package."""
import argparse,subprocess,time,json,pathlib,xml.etree.ElementTree as ET
p=argparse.ArgumentParser()
p.add_argument('--adb',required=True);p.add_argument('--adb-port',type=int,required=True);p.add_argument('--avd-name',required=True);p.add_argument('--serial',required=True);p.add_argument('--apk',required=True);p.add_argument('--report',required=True)
a=p.parse_args()
package='org.brick.bookhaven.labsecure'
component=package+'/org.brick.bookhaven.r13.MainActivity'
def run(*args,check=True):
 return subprocess.run([a.adb,'-P',str(a.adb_port),'-s',a.serial,*args],check=check,capture_output=True,text=True,timeout=30).stdout.strip()
if not a.serial.startswith('emulator-') or run('shell','getprop','ro.kernel.qemu')!='1':raise SystemExit('Refusing non-emulator device')
if run('emu','avd','name').splitlines()[0].strip()!=a.avd_name:raise SystemExit('Refusing wrong AVD profile')
if run('shell','getprop','sys.boot_completed')!='1':raise SystemExit('AVD not booted')
if 'package:' in run('shell','pm','path',package,check=False):raise SystemExit('Refusing pre-existing lab data')
report={'package':package,'api':run('shell','getprop','ro.build.version.sdk'),'positive':'NOT_RUN','unsupported':'NOT_RUN'}
def wait_for(expected):
 for attempt in range(20):
  time.sleep(1)
  try:
   remote='/sdcard/g17-real-adapter-'+expected+'-'+str(attempt)+'.xml'
   if 'dumped to' not in run('shell','uiautomator','dump',remote):continue
   xml=run('shell','cat',remote)
   if expected in xml:return True
   if 'FAIL_REAL_CONTROLLER_LAB' in xml:return False
  except subprocess.CalledProcessError:pass
 return False
installed=False
try:
 run('install',a.apk);installed=True
 run('shell','am','start','-n',component)
 report['positive']='PASS' if wait_for('PASS_REAL_CONTROLLER_LAB') else 'FAIL'
 run('shell','am','force-stop',package)
 run('shell','am','start','-n',component,'--ez','forceUnsupported','true')
 report['unsupported']='PASS' if wait_for('SECURE_FEATURE_UNAVAILABLE') else 'FAIL'
finally:
 if installed:report['cleanup']='retained lab package and evidence; no uninstall'
 pathlib.Path(a.report).write_text(json.dumps(report,indent=2))
 print(json.dumps(report))
if report['positive']!='PASS' or report['unsupported']!='PASS':raise SystemExit(1)
