import unittest,importlib.util,pathlib
spec=importlib.util.spec_from_file_location('visual',pathlib.Path(__file__).with_name('verify-visual.py'));v=importlib.util.module_from_spec(spec);spec.loader.exec_module(v)
class Test(unittest.TestCase):
 def test_pdf_pass(self):self.assertTrue(v.evaluate_text('Book New synthetic page 2','new synthetic page 2','new synthetic page 1'))
 def test_pdf_stale(self):self.assertFalse(v.evaluate_text('new synthetic page 1','new synthetic page 2','new synthetic page 1'))
 def test_pdf_both(self):self.assertFalse(v.evaluate_text('new synthetic page 1 new synthetic page 2','new synthetic page 2','new synthetic page 1'))
 def test_txt_exact(self):self.assertTrue(v.evaluate_text('Parrafo 11. La luz','Párrafo 11.',None))
 def test_txt_not_prefix(self):self.assertFalse(v.evaluate_text('Parrafo 11. La luz','Párrafo 1.',None))
if __name__=='__main__':unittest.main(verbosity=2)
