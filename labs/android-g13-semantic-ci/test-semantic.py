import importlib.util,pathlib,unittest
spec=importlib.util.spec_from_file_location('probe_runner',pathlib.Path(__file__).with_name('run-semantic.py'))
runner=importlib.util.module_from_spec(spec);spec.loader.exec_module(runner)
def outcome(fields,code):
 return '\n'.join(['INSTRUMENTATION_RESULT: '+k+'='+v for k,v in fields]+['INSTRUMENTATION_CODE: '+str(code)])
class ProbeGuards(unittest.TestCase):
 def test_positive_stock(self):
  self.assertEqual(runner.parse_probe(outcome([('phase','stock'),('stockControl','PASS'),('result','PASS')],-1))['stockControl'],'PASS')
 def test_positive_mode(self):
  fields=[('phase','text'),('modeEnableBounds','10 20 100 120'),('modeEnableAction','ACCEPTED'),('modePressed','VERIFIED'),('modeReleased','VERIFIED'),('modeFocus','RETAINED'),('modeDisableAction','ACCEPTED'),('modeRoundTrip','PASS'),('result','PASS')]
  self.assertEqual(runner.parse_probe(outcome(fields,-1))['modeFocus'],'RETAINED')
 def test_require_genuine_native_checkbox_and_three_states(self):
  actual={'result':'PASS','modeRoundTrip':'PASS','modeRoleClass':'android.widget.CheckBox','modeCheckable':'CHECKABLE','modeInitialBounds':'10 20 100 120',
          'modeFocus':'RETAINED','modeFocusBefore':'RETAINED','modeEnableAction':'ACCEPTED','modeDisableAction':'ACCEPTED',
          'modeInitial':'VERIFIED','modePressed':'VERIFIED','modeReleased':'VERIFIED'}
  self.assertTrue(runner.mode_actions_pass(actual))
  for key,bad in [('modeRoleClass','android.widget.Button'),('modeCheckable','NOT_CHECKABLE'),('modeInitial',None),('modePressed',None),('modeReleased',None),('modeFocusBefore',None),('modeEnableAction',None),('modeInitialBounds',None)]:
   self.assertFalse(runner.mode_actions_pass({**actual,key:bad}),key)
 def test_role_diagnostic_whitelist(self):
  self.assertEqual(runner.parse_probe(outcome([('result','FAIL'),('modeRoleClass','android.widget.Button'),('modeCheckable','NOT_CHECKABLE'),('modeNativeStateDescription','OTHER'),('reason','MODE_CHECKED_STATE_NOT_EXPOSED')],0))['modeRoleClass'],'android.widget.Button')
  self.assertRaises(runner.base.EvidenceError,runner.parse_probe,outcome([('result','FAIL'),('modeRoleClass','private-value')],0))
 def test_negative_wrong_window(self):
  fields=[('phase','text'),('result','FAIL'),('reason','FOREGROUND_NOT_EXPECTED_PACKAGE')]
  self.assertEqual(runner.parse_probe(outcome(fields,0))['result'],'FAIL')
 def test_no_missing_status(self):
  self.assertRaises(runner.base.EvidenceError,runner.parse_probe,'INSTRUMENTATION_CODE: -1')
 def test_no_success_when_failed(self):
  self.assertRaises(runner.base.EvidenceError,runner.parse_probe,outcome([('result','FAIL')],-1))
 def test_no_failure_code_pass(self):
  self.assertRaises(runner.base.EvidenceError,runner.parse_probe,outcome([('result','PASS')],0))
 def test_no_unknown_field(self):
  self.assertRaises(runner.base.EvidenceError,runner.parse_probe,outcome([('result','PASS'),('secret','bad')],-1))
 def test_no_sensitive_failure(self):
  self.assertRaises(runner.base.EvidenceError,runner.parse_probe,outcome([('result','FAIL'),('reason','private-data')],0))
 def test_no_duplicate_key(self):
  self.assertRaises(runner.base.EvidenceError,runner.parse_probe,outcome([('result','PASS'),('result','PASS')],-1))
 def test_no_unbounded_output(self):
  self.assertRaises(runner.base.EvidenceError,runner.parse_probe,'X'*16001)
 def test_no_invalid_bounds(self):
  self.assertRaises(runner.base.EvidenceError,runner.parse_probe,outcome([('result','PASS'),('modeEnableBounds','abc')],-1))
if __name__=='__main__':unittest.main()
