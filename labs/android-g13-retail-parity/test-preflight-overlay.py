import importlib.util,json,pathlib,tempfile,unittest
from unittest import mock
spec=importlib.util.spec_from_file_location('p',pathlib.Path(__file__).with_name('preflight-overlay.py'))
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class Test(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.r=pathlib.Path(self.tmp.name)
        self.media=self.r/'media';self.media.mkdir();self.rows=[]
        for name,raw in [('assets/r24/asset-manifest.json',b'{"schema":1}'),('motion-assets/flow-manifest.json',b'{"schema":1,"clips":{"test":{"file":"test.webp"}}}'),('motion-assets/test.webp',b'RIFFsyntheticWEBP')]:
            f=self.media/name;f.parent.mkdir(parents=True,exist_ok=True);f.write_bytes(raw);self.rows.append({'path':name,'bytes':len(raw),'sha256':p.sha_file(f)})
        self.manifest=self.r/'approved.json';self.write()
    def tearDown(self):self.tmp.cleanup()
    def write(self):self.manifest.write_text(json.dumps({'schema':1,'files':self.rows}))
    def test_exact_positive_and_overlay(self):
        rows,total=p.inventory(self.media,self.manifest);self.assertEqual(total,sum(x['bytes'] for x in rows))
        a,b=self.r/'a',self.r/'b';a.mkdir();b.mkdir();self.assertEqual(p.overlay(self.media,rows,(a,b),False),6);self.assertFalse((a/'assets').exists())
        self.assertEqual(p.overlay(self.media,rows,(a,b),True),6);self.assertEqual(p.overlay(self.media,rows,(a,b),False),0)
        (b/'assets/motion-assets/extra.webp').write_bytes(b'extra')
        with self.assertRaisesRegex(ValueError,'Unlisted staged media'):p.overlay(self.media,rows,(a,b),True)
        (b/'assets/motion-assets/extra.webp').unlink()
        (b/'assets/motion-assets/test.webp').write_bytes(b'tampered')
        with self.assertRaisesRegex(ValueError,'Staged media differs'):p.overlay(self.media,rows,(a,b),True)
    def test_path_rejection(self):
        for value in ('../bad.png','assets/../bad.png','assets\\bad.png','C:/bad.png','assets/music/a.ogg','assets/audio/a.webp','assets/books/a.png','assets/signing/a.png','prototype/old.js','assets/.env.png','assets/old.pdf'):
            with self.assertRaises(ValueError):p.media_path(value)
    def test_tamper_and_duplicate(self):
        self.rows[0]['sha256']='0'*64;self.write()
        with self.assertRaisesRegex(ValueError,'mismatch'):p.inventory(self.media,self.manifest)
        self.rows[0]['sha256']=p.sha_file(self.media/self.rows[0]['path']);self.rows.append(self.rows[0]);self.write()
        with self.assertRaisesRegex(ValueError,'Duplicate'):p.inventory(self.media,self.manifest)
    def test_symlink_rejected(self):
        f=self.media/'motion-assets/test.webp';f.unlink();target=self.r/'elsewhere';target.write_bytes(b'RIFFsyntheticWEBP');f.symlink_to(target)
        with self.assertRaisesRegex(ValueError,'Symlink'):p.inventory(self.media,self.manifest)
    def test_unlisted_flow_sheet_rejected(self):
        f=self.media/'motion-assets/flow-manifest.json';f.write_text('{"schema":1,"clips":{"test":{"file":"not-listed.webp"}}}')
        self.rows[1].update(bytes=f.stat().st_size,sha256=p.sha_file(f));self.write()
        with self.assertRaisesRegex(ValueError,'sheet absent'):p.inventory(self.media,self.manifest)
    def test_exact_transform_anchor_guard(self):
        names=('connectOriginalLibrary','connectOriginalLibraryV2','refreshOriginalLibrary','disconnectOriginalLibrary','downloadNetworkState','availableDownloadBytes','setOriginalWifiOnly','refreshOriginalLibraryV2','cancelOriginalLibraryV2','importOriginalBook','previewOriginalPdf','previewOriginalPdfExplicit','cancelOriginalPreview','importOriginalPdf','setRoomMusic','installLocalVoices')
        src='        UpdateFinishedReceiver.homeOpened(this);\n        updates=new UpdateController(this,j->{});\n        view.addJavascriptInterface(new UpdateBridge(),"BookhavenUpdates");\n'+'\n'.join('        @JavascriptInterface public void '+name+'(){}' for name in names)+'\n        @JavascriptInterface public void localReader(){}\n'
        out=p.visual_activity(src.encode()).decode();self.assertNotIn('new UpdateBridge',out);self.assertNotIn('@JavascriptInterface public void connectOriginalLibrary',out);self.assertIn('@JavascriptInterface public void localReader',out)
        with self.assertRaisesRegex(ValueError,'anchor mismatch'):p.visual_activity((src+'        UpdateFinishedReceiver.homeOpened(this);\n').encode())
    def test_manifest_transform_keeps_portrait(self):
        src='package="org.brick.bookhaven" android:label="BookHaven" android:screenOrientation="portrait"\n'+''.join('    <uses-permission android:name="'+x+'" />\n' for x in ('android.permission.INTERNET','android.permission.ACCESS_NETWORK_STATE','android.permission.REQUEST_INSTALL_PACKAGES','android.permission.POST_NOTIFICATIONS'))+'        <receiver android:name="org.brick.bookhaven.r13.UpdateFinishedReceiver" />\n        <activity android:name="org.brick.bookhaven.r13.UpdateReturnActivity" />\n'
        res=p.visual_manifest(src.encode(),p.PACKAGES[0]);self.assertIn(b'portrait',res);self.assertIn(p.PACKAGES[0].encode(),res);self.assertNotIn(b'INTERNET',res);self.assertNotIn(b'UpdateFinishedReceiver',res)
        with self.assertRaises(ValueError):p.visual_manifest(src.replace('android.permission.INTERNET','different').encode(),p.PACKAGES[0])

if __name__=='__main__':unittest.main()
