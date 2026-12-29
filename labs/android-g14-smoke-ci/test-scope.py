#!/usr/bin/env python3
"""Guard negatives stop before any ADB action. No emulator or network."""
import os,json,pathlib as P,subprocess as S,sys,tempfile,unittest
T=P.Path(__file__).resolve().parent
class Scope(unittest.TestCase):
 def setUp(self):
  self.tmp=tempfile.TemporaryDirectory();self.root=P.Path(self.tmp.name)
  self.marker=self.root/'called';self.adb=self.root/'never-adb'
  self.adb.write_text('#!/bin/sh\ntouch "'+str(self.marker)+'"\nexit 99\n');self.adb.chmod(0o700)
  self.env={**os.environ,'GITHUB_ACTIONS':'true','GITHUB_REPOSITORY':'brickbuildersit-sudo/brick-bookhaven','GITHUB_REF':'refs/heads/refactor/r50.5-engineering'}
  self.arg={'adb':str(self.adb),'serial':'emulator-5554','package':'org.brick.bookhaven.g14perfbase','action':'ready'}
 def tearDown(self):self.tmp.cleanup()
 def deny(self,args,env):
  r=S.run(args,env=env,capture_output=True,text=True,timeout=20)
  self.assertNotEqual(r.returncode,0);self.assertFalse(self.marker.exists(),'ADB command escaped authorization guard')
  return r
 def test_ui_scope(self):self.deny(['node',str(T/'ui-action.mjs'),json.dumps(self.arg)],{**self.env,'GITHUB_ACTIONS':'false'})
 def test_ui_foreign_pkg(self):self.deny(['node',str(T/'ui-action.mjs'),json.dumps({**self.arg,'package':'org.brick.bookhaven'})],self.env)
 def test_ui_foreign_serial(self):self.deny(['node',str(T/'ui-action.mjs'),json.dumps({**self.arg,'serial':'physical'})],self.env)
 def test_ui_unknown_action(self):self.deny(['node',str(T/'ui-action.mjs'),json.dumps({**self.arg,'action':'Install'})],self.env)
 def test_picker_foreign_pkg(self):self.deny([sys.executable,str(T/'pick-file.py'),str(self.adb),'org.brick.bookhaven','emulator-5554'],self.env)
 def test_picker_no_ci(self):self.deny([sys.executable,str(T/'pick-file.py'),str(self.adb),self.arg['package'],'emulator-5554'],{**self.env,'GITHUB_ACTIONS':'false'})
 def test_run_pair_wrong_branch(self):self.deny([sys.executable,str(T/'run-pair.py'),str(self.adb),str(self.root),str(T)],{**self.env,'GITHUB_REF':'refs/heads/main'})
 def test_offline_wrong_repo(self):self.deny([sys.executable,str(T/'offline-oracle.py'),'--adb',str(self.adb),'--serial','emulator-5554','--setup','--report',str(self.root/'report.json')],{**self.env,'GITHUB_REPOSITORY':'other/repo'})
if __name__=='__main__':unittest.main()
