import copy,importlib.util,json,pathlib,unittest
spec=importlib.util.spec_from_file_location('causal',pathlib.Path(__file__).with_name('run-causal.py'));c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)
def s(checkable=True,checked=False,role='android.widget.CheckBox'):
 raw={'role':role,'checkable':checkable,'checkedRaw':checked,'stateDescription':'ABSENT','visible':True,'enabled':True,'clickable':True,'focusAction':True,'clickAction':True,'axFocused':True,'bounds':[1,2,100,100]}
 return {'direct':raw,'copy':copy.deepcopy(raw),'copyMatches':True}
def row(ident,mapped=True,acted=True):
 r={'id':ident,'name':c.NAMES[ident],'result':'PASS_AX' if mapped and acted else 'DIAGNOSTIC_STATE_OR_ACTION_FAIL',
         'initial':s(mapped,False),'afterFirst':s(mapped,mapped),'afterSecond':s(mapped,False),'nativeStateRoundTrip':mapped,'focusVerified':True,
         'fixtureInitial':False,'firstActionAccepted':acted,'fixtureFirstTransition':acted,'fixtureAfterFirst':acted,
         'secondActionAccepted':acted,'fixtureSecondTransition':acted,'fixtureAfterSecond':False,'fixtureRoundTrip':acted}
 for key in ('initial','afterFirst','afterSecond'):
  r[key+'Immediate']=copy.deepcopy(r[key]);r[key+'Polls']=1;r[key+'Settled']=mapped
 return r
def report(failing=None,acted=True):
 rows=[row(k,k!=failing,acted if k==failing else True) for k in list(c.NAMES)[:-1]]
 rows.append({'id':'negative','result':'PASS_EXPECTED_NEGATIVE','initial':s(False,False,'android.widget.Button')})
 return {'scope':'isolated synthetic causal diagnostic only','api':35,'provider':'com.google.android.webview','providerVersion':'124.0.6367.219',
         'fontScale':1.0,'density':320,'rows':rows,'providerStable':True,'diagnosticComplete':failing!='native','gate':'NOT_RUN'}
class Test(unittest.TestCase):
 def test_all_positive_is_not_product_pass(self):
  r=report();c.validate_report(r,1.0);self.assertEqual(c.classify(r),'ALL_CONTROL_AX_PASS_PRODUCT_HOST_DIFFERENCE');self.assertEqual(r['gate'],'NOT_RUN')
 def test_bare_state_missing_despite_successful_actual_action(self):
  r=report('plain');c.validate_report(r,1.0);self.assertEqual(c.classify(r),'WEBVIEW_STATE_MISSING_WITHOUT_CSS')
 def test_bare_no_action(self):
  r=report('plain',False);c.validate_report(r,1.0);self.assertEqual(c.classify(r),'WEBVIEW_BARE_ACTION_OR_STATE_FAIL')
 def test_individual_variants(self):
  for key,expected in [('styled','STYLED_VARIANT_DIFFERENCE'),('hidden-ref','HIDDEN_LABEL_VARIANT_DIFFERENCE'),('full','FOCUS_ONLY_THEME_VARIANT_DIFFERENCE')]:
   r=report(key);c.validate_report(r,1.0);self.assertEqual(c.classify(r),expected)
 def test_native_control_failure_no_provider_conclusion(self):
  r=report('native');c.validate_report(r,1.0);self.assertEqual(c.classify(r),'NATIVE_CONTROL_FAIL')
 def test_copy_mismatch_rejected(self):
  r=report();r['rows'][0]['initial']['copy']['checkable']=False
  self.assertRaises(RuntimeError,c.validate_report,r,1.0)
 def test_false_state_roundtrip_rejected(self):
  r=report('plain');r['rows'][1]['nativeStateRoundTrip']=True
  self.assertRaises(RuntimeError,c.validate_report,r,1.0)
 def test_false_action_roundtrip_rejected(self):
  r=report();r['rows'][2]['fixtureAfterFirst']=False
  self.assertRaises(RuntimeError,c.validate_report,r,1.0)
 def test_no_unsettled_state_substitution(self):
  r=report();del r['rows'][0]['initialImmediate'];self.assertRaises(RuntimeError,c.validate_report,r,1.0)
  r=report('plain');r['rows'][1]['initialSettled']=True;self.assertRaises(RuntimeError,c.validate_report,r,1.0)
 def test_false_ax_pass_rejected(self):
  r=report('plain');r['rows'][1]['result']='PASS_AX'
  self.assertRaises(RuntimeError,c.validate_report,r,1.0)
 def test_unknown_field_or_role_rejected(self):
  r=report();r['rows'][0]['initial']['direct']['role']='secret';self.assertRaises(RuntimeError,c.validate_report,r,1.0)
  r=report();r['rows'][0]['unexpected']='private';self.assertRaises(RuntimeError,c.validate_report,r,1.0)
 def test_duplicate_result_or_wrong_exit_rejected(self):
  raw='INSTRUMENTATION_RESULT: reportJson='+json.dumps(report())+'\nINSTRUMENTATION_CODE: -1'
  self.assertEqual(c.parse_result(raw,1.0)['classification'],'ALL_CONTROL_AX_PASS_PRODUCT_HOST_DIFFERENCE')
  self.assertRaises(RuntimeError,c.parse_result,raw+'\n'+raw,1.0)
  self.assertRaises(RuntimeError,c.parse_result,raw.replace('CODE: -1','CODE: 0'),1.0)
 def test_provider_or_scale_mismatch_rejected(self):
  r=report();self.assertRaises(RuntimeError,c.validate_report,r,2.0)
  r['provider']='unknown';self.assertRaises(RuntimeError,c.validate_report,r,1.0)
 def test_negative_missing(self):
  r=report();r['rows'][-1]['result']='FAIL';r['diagnosticComplete']=False;c.validate_report(r,1.0)
  self.assertEqual(c.classify(r),'NEGATIVE_ORACLE_FAIL')
if __name__=='__main__':unittest.main()
