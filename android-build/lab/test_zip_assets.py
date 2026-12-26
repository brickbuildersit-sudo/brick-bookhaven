import io,pathlib,sys,tempfile,unittest,zipfile,warnings
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]))
from verify_zip_assets import verify_zip_assets
class ZipAssetTest(unittest.TestCase):
    def check(self, entries, error=None):
        with tempfile.TemporaryDirectory() as tmp:
            stage=pathlib.Path(tmp);(stage/'x.txt').write_text('fixture')
            data=io.BytesIO()
            with warnings.catch_warnings():
                warnings.simplefilter('ignore')
                with zipfile.ZipFile(data,'w') as z:
                    for n in entries:z.writestr(n.replace('\\','!'),b'fixture')
            if any('\\' in n for n in entries):
                # zipfile normalizes Windows separators at write time; test raw names.
                data=io.BytesIO(data.getvalue().replace(b'assets!x.txt',b'assets\\x.txt'))
            with zipfile.ZipFile(data) as z:
                if error:
                    with self.assertRaisesRegex(ValueError,error):verify_zip_assets(z,stage)
                else:self.assertIn('assets/x.txt',verify_zip_assets(z,stage))
    def test_valid(self):self.check(['assets/x.txt','classes.dex'])
    def test_extra(self):self.check(['assets/x.txt','assets/y.txt'],'unexpected=1')
    def test_missing(self):self.check(['classes.dex'],'missing=1')
    def test_duplicate(self):self.check(['assets/x.txt','assets/x.txt'],'Duplicate')
    def test_alias(self):self.check(['assets/x.txt','assets/X.txt'],'aliased')
    def test_traversal(self):self.check(['assets/x.txt','assets/../a'],'Invalid')
    def test_backslash(self):self.check(['assets/x.txt','assets\\x.txt'],'Invalid')
    def test_collision(self):self.check(['assets/x.txt','assets/x.txt/a'],'collision')
if __name__=='__main__':unittest.main()
