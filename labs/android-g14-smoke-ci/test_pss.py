import unittest
import pss
P='org.brick.bookhaven.g14perfbase';W='com.google.android.webview'
def section(pid,client=123,package=P,extra=''):
 return f'''  * ServiceRecord{{abc u0 {W}/org.chromium.content.app.SandboxedProcessService0}}
    app=ProcessRecord{{def {pid}:{W}:sandboxed_process0/u0i1}}
    Bindings:
      * IntentBindRecord{{xxx}}
        Client AppBindRecord{{yyy ProcessRecord{{aaa {client}:{package}/u0a111}}}}
        {extra}\n'''
class Test(unittest.TestCase):
 def test_all_renderers(self):self.assertEqual(pss.parse_bindings(section(456)+section(789),P,123,W),[456,789])
 def test_foreign_renderer_excluded(self):self.assertEqual(pss.parse_bindings(section(456)+section(789,999,'other.app'),P,123,W),[456])
 def test_stale_process(self):self.assertRaises(pss.Invalid,pss.parse_bindings,section(456,999),P,123,W)
 def test_shared_client(self):self.assertRaises(pss.Invalid,pss.parse_bindings,section(456,extra='Client AppBindRecord{zzz ProcessRecord{bbb 999:other.app/u0a111}}'),P,123,W)
 def test_unknown_renderer(self):self.assertRaises(pss.Invalid,pss.parse_bindings,section(456).replace('Client AppBindRecord','Unknown record'),P,123,W)
 def test_duplicate_renderer(self):self.assertRaises(pss.Invalid,pss.parse_bindings,section(456)+section(456),P,123,W)
 def test_pss(self):self.assertEqual(pss.parse_pss('TOTAL PSS: 12345 TOTAL RSS: 90000'),12345)
 def test_no_pss(self):self.assertRaises(pss.Invalid,pss.parse_pss,'Permission Denied')
 def test_duplicate_pss(self):self.assertRaises(pss.Invalid,pss.parse_pss,'TOTAL PSS: 1 TOTAL PSS: 2')
 def test_proc_id(self):self.assertEqual(pss.parse_start_ticks('123 (weird name) S '+' '.join(str(x) for x in range(1,20)),123),19)
 def test_proc_reused(self):self.assertRaises(pss.Invalid,pss.parse_start_ticks,'999 (name) S '+' '.join(str(x) for x in range(1,20)),123)
class OwnExternal(unittest.TestCase):
 def fixture(self,pid=456,uid='u0i1',client=123,client_uid='u0a111',component=P,name=None,extra=''):
  name=name or W+':sandboxed_process0'
  return f'''  * ServiceRecord{{abc u0 {component}/org.chromium.content.app.SandboxedProcessService0:0 c:{P}}}
    packageName={component}
    app=ProcessRecord{{def {pid}:{name}/{uid}}}
    Bindings:
      * IntentBindRecord{{abc}}
        * Client AppBindRecord{{fed ProcessRecord{{aaa {client}:{P}/{client_uid}}}}}
        {extra}
'''
 def parse(self,s):return pss.parse_own_bindings(s,P,123,W,10111)
 def test_external_service(self):self.assertEqual(self.parse(self.fixture()),{456:(W+':sandboxed_process0',99001)})
 def test_all_own(self):self.assertEqual(self.parse(self.fixture()+self.fixture(789,uid='u0ai7',name=W+':sandboxed_process0:org.chromium.content.app.SandboxedProcessService0:1')),{456:(W+':sandboxed_process0',99001),789:(W+':sandboxed_process0:org.chromium.content.app.SandboxedProcessService0:1',90007)})
 def test_uid_cross_check(self):self.assertTrue(pss.ps_identity(' PID UID NAME\n456 99001 '+W+':sandboxed_process0',456,W+':sandboxed_process0',99001))
 def test_exact_package_uid(self):self.assertEqual(pss.package_uid('package:'+P+' uid:10111',P),10111)
 def test_deny_bad_ps(self):
  for v in [' PID UID NAME\n456 10111 '+W+':sandboxed_process0','PID UID NAME\n457 99001 '+W+':sandboxed_process0','PID UID NAME\n456 99001 unrelated','PID UID NAME\n456 99001 '+W+':sandboxed_process0\n457 99002 unrelated','PID USER NAME\n456 99001 '+W+':sandboxed_process0','PID UID NAME\n456 u0i1 '+W+':sandboxed_process0']:
   with self.subTest(v=v):self.assertRaises(pss.Invalid,pss.ps_identity,v,456,W+':sandboxed_process0',99001)
 def test_deny_bad_uid(self):
  for v in ['package:'+P+' uid:99001','package:'+P+' uid:10111\npackage:other uid:10112','package:other uid:10111','package:'+P+' uid:abc']:
   with self.subTest(v=v):self.assertRaises(pss.Invalid,pss.package_uid,v,P)
 def test_deny_unknown_renderer(self):
  tests=[self.fixture(component=W),self.fixture(component='foreign'),self.fixture(client=124),self.fixture(client_uid='u0a112'),self.fixture(uid='u0a111'),self.fixture(uid='u1i1'),self.fixture(uid='u0i1000'),self.fixture(uid='u0ai9000'),self.fixture(name='foreign:sandboxed_process0'),self.fixture(name=W+':sandboxed_process0:org.chromium.content.app.SandboxedProcessService9:0'),self.fixture().replace('SandboxedProcessService0','PrivilegedProcessService0'),self.fixture(extra='* Client AppBindRecord{abc ProcessRecord{fff 123:'+P+'/u0a112}}'),self.fixture().replace('Client AppBindRecord','Unknown'),self.fixture()+self.fixture(),self.fixture()+self.fixture(789)]
  for i,s in enumerate(tests):
   with self.subTest(case=i):self.assertRaises(pss.Invalid,self.parse,s)
if __name__=='__main__':unittest.main(verbosity=2)
