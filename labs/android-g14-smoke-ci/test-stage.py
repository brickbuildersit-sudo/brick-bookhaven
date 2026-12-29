import sys, pathlib as P, tempfile, shutil, unittest, runpy
R=P.Path(__file__).resolve().parent
S=runpy.run_path(str(R/'stage-pair.py'))
V=runpy.run_path(str(R/'verify-stage.py'))
class StageTests(unittest.TestCase):
 def test_exact_pair(self):
  for a in S['REVS']:V['verify'](R/'stages'/a,a,R/'build-final'/a)
 def test_exact_source_again(self):
  for a in S['REVS']:
   rows=S['files'](R/a,a)
   for n,(_,_,b) in rows.items():self.assertEqual((R/'stages'/a/n).read_bytes(),b)
 def wrong(self,mutator):
  with tempfile.TemporaryDirectory() as d:
   d=P.Path(d)/'stage';shutil.copytree(R/'stages/base',d);mutator(d)
   with self.assertRaises(ValueError):V['verify'](d,'base')
 def test_extra(self):self.wrong(lambda d:(d/'extra').write_bytes(b'wrong'))
 def test_missing(self):self.wrong(lambda d:(d/'assets/prototype/index.html').unlink())
 def test_modified_runtime(self):self.wrong(lambda d:(d/'assets/prototype/index.html').write_bytes(b'wrong'))
 def test_edited_pins(self):self.wrong(lambda d:(d/'STAGE-PINS.json').write_bytes(b'{}'))
 def test_symlink(self):self.wrong(lambda d:(d/'injected').symlink_to(d/'STAGE-PINS.json'))
 def test_fixture_drift(self):self.wrong(lambda d:(d/'external-fixtures/new.txt').write_bytes(b'wrong'))
 def test_wrong_arm(self):
  with self.assertRaises(ValueError):V['verify'](R/'stages/base','candidate')
 def test_debug_anchor_drift(self):
  raw=(R/'base/android-build/src/org/brick/bookhaven/r13/MainActivity.java').read_bytes().replace(b'WebView.setWebContentsDebuggingEnabled(false);',b'WebView.setWebContentsDebuggingEnabled(true);')
  with self.assertRaises(ValueError):S['activity'](raw,'base')
 def test_wrong_bridge(self):
  raw=(R/'candidate/android-build/src/org/brick/bookhaven/r13/MainActivity.java').read_bytes()
  with self.assertRaises(ValueError):S['activity'](raw,'base')
 def test_unexpected_permission(self):
  raw=(R/'base/android-build/AndroidManifest.xml').read_bytes().replace(b'<queries>',b'<uses-permission android:name="android.permission.CAMERA"/><queries>')
  with self.assertRaises(ValueError):S['manifest'](raw,'base')
if __name__=='__main__':unittest.main()
