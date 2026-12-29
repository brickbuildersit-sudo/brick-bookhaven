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
if __name__=='__main__':unittest.main(verbosity=2)
