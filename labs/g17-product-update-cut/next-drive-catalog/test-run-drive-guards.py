#!/usr/bin/env python3
"""Pure fake-adb negatives. No ADB tool, no actual device, no network."""
import hashlib,json,os,pathlib,subprocess,sys,tempfile
HERE=pathlib.Path(__file__).parent
FAKE='''#!/usr/bin/env python3
import os,sys,json,pathlib
mode=os.environ['CASE'];a=sys.argv[1:];p=pathlib.Path(os.environ['CALLS']);p.write_text(p.read_text()+json.dumps(a)+'\\n')
b=a[2:]
if b==['emu','avd','name']:print('WrongLab' if mode=='wrong-avd' else 'BookHavenLabCI35');print('OK')
elif b[:2]==['shell','getprop']:
 vals={'ro.kernel.qemu':'1','ro.debuggable':'0','ro.build.type':'user','ro.build.version.sdk':'35'}
 if mode=='wrong-profile':vals['ro.debuggable']='1'
 print(vals[b[2]])
elif b[:4]==['shell','settings','get','global']:print('0' if mode=='online' or b[4]=='wifi_on' else '1')
elif b[:4]==['shell','pm','list','packages']:
 if mode=='existing':print('package: org.brick.bookhaven.g17drivecatalog')
else:raise SystemExit('unexpected operation '+repr(b))
'''
with tempfile.TemporaryDirectory() as td:
 t=pathlib.Path(td);fake=t/'adb';fake.write_text(FAKE);fake.chmod(0o700);apk=t/'test.apk';apk.write_bytes(b'not-an-apk')
 for case,expected in [('physical','Physical device refused'),('wrong-avd','AVD mismatch'),('wrong-profile','Not API35 user AVD'),('online','AVD not offline'),('existing','Existing package refused'),('wrong-hash','APK digest mismatch')]:
  calls=t/(case+'.calls');calls.write_text('');env={**os.environ,'CASE':case,'CALLS':str(calls)};r=t/case
  cmd=[sys.executable,str(HERE/'run-drive-catalog-probe.py'),'--adb',str(fake),'--serial','physical-123' if case=='physical' else 'emulator-5554','--avd-name','BookHavenLabCI35','--aapt2','unused','--apk',str(apk),'--sha256','0'*64,'--report-dir',str(r)]
  x=subprocess.run(cmd,env=env,text=True,capture_output=True,timeout=30);result=json.loads((r/'report.json').read_text());assert x.returncode==1 and expected in result['failure'],(case,x.stdout,x.stderr,result)
  lines=[json.loads(l) for l in calls.read_text().splitlines()];assert not any('install' in l or 'input' in l or 'rm' in l for l in lines),case
  if case=='physical':assert not lines
 print('PASS 6 runner guards: physical / wrong AVD / wrong profile / online / existing / wrong APK digest, no install/input/cleanup')
# Exact dialog parser tests, synthetic XML only; changed geometry after keyboard input must be recomputed.
import importlib.util
spec=importlib.util.spec_from_file_location('fixture_runner',HERE/'run-drive-catalog-probe.py');mod=importlib.util.module_from_spec(spec);spec.loader.exec_module(mod)
pkg=mod.PKG
xml=f'''<hierarchy><node package="{pkg}" text="Conectar biblioteca original"/><node package="{pkg}" class="android.widget.EditText" password="true" enabled="true" focused="true" bounds="[10,100][300,150]"/><node package="{pkg}" class="android.widget.Button" text="CONECTAR" enabled="true" clickable="true" bounds="[200,160][320,210]"/></hierarchy>'''
a=mod.dialog_targets(xml,(786,1704));b=mod.dialog_targets(xml.replace('[200,160][320,210]','[200,50][320,90]'),(786,1704),True);assert mod.center(a[1])!=mod.center(b[1])
for bad in [xml.replace('Conectar biblioteca original','Otra pantalla'),xml.replace(f'package="{pkg}" class="android.widget.Button"','package="other.app" class="android.widget.Button"'),xml.replace('clickable="true"','clickable="false"'),xml.replace('password="true"','password="false"'),xml.replace('focused="true"','focused="false"'),xml.replace('[200,160][320,210]','[200,1704][320,1800]'),xml.replace('[200,160][320,210]','[200,160][200,210]'),xml.replace('class="android.widget.Button" text="CONECTAR" enabled="true"','class="android.widget.Button" text="CONECTAR" enabled="false"')]:
 try:mod.dialog_targets(bad,(786,1704),True);raise AssertionError('wrong/stale dialog accepted')
 except RuntimeError:pass
print('PASS exact after-input dialog geometry and 8 wrong/stale control negatives (pure XML, no input)')
