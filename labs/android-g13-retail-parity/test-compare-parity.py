import importlib.util,json,pathlib,tempfile,unittest
from PIL import Image
spec=importlib.util.spec_from_file_location("parity",pathlib.Path(__file__).with_name("compare-parity.py"))
g=importlib.util.module_from_spec(spec);spec.loader.exec_module(g)
class Test(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.r=pathlib.Path(self.tmp.name)
        self.arm_paths=[]
        self.contract={"schema":1,"mainRevision":"a"*40,"candidateRevision":"b"*40,"assetInventorySha256":"c"*64,"fixtureSha256":"d"*64,"device":{"dpi":320},"captureMode":"browser-stepped-png","maxTimingErrorMs":.5,"samples":{}}
        for sid,t in (("before",0),("moving",250)):
            self.contract["samples"][sid]={"phase":sid,"actionId":"preview","targetMs":t,"viewport":[6,6],"state":{"book":sid},"geometryLabels":{"moon":"Luna"},"compareROI":[0,0,6,6],"maxChangedPixels":0,"backdrop":{"group":"g","roi":[0,0,2,2]}}
        self.c=self.r/"contract.json";self.c.write_text(json.dumps(self.contract))
        self.manifests=[]
        for arm,rev in (("baseline","a"*40),("candidate","b"*40)):
            d=self.r/arm;d.mkdir()
            m={k:self.contract[k] for k in ("schema","assetInventorySha256","fixtureSha256","device","captureMode")}
            m.update(arm=arm,revision=rev,samples={})
            for sid,s in self.contract["samples"].items():
                f=d/(sid+".png");im=Image.new("RGB",(6,6),"white")
                if sid=="moving":im.putpixel((5,5),(0,0,0))
                im.save(f)
                m["samples"][sid]={"phase":sid,"actionId":"preview","timeMs":s["targetMs"],"viewport":[6,6],"state":{"book":sid},"geometry":{"moon":{"label":"Luna","centerHit":True,"rect":[3,3,1,1]}},"file":f.name,"sha256":g.sha(f)}
            p=d/"manifest.json";p.write_text(json.dumps(m));self.arm_paths.append(p);self.manifests.append(m)
    def tearDown(self):self.tmp.cleanup()
    def verify(self):return g.validate_pair(self.c,*self.arm_paths)
    def mutate(self,k,fn):
        m=self.manifests[k];fn(m);self.arm_paths[k].write_text(json.dumps(m))
    def change_pixel(self,k,sid,xy):
        f=self.arm_paths[k].parent/(sid+".png")
        with Image.open(f) as im:m=im.copy()
        m.putpixel(xy,(127,10,93));m.save(f)
        self.mutate(k,lambda x:x["samples"][sid].update(sha256=g.sha(f)))
    def test_positive_matched_exact(self):self.assertEqual(self.verify()["result"],"PASS")
    def test_reject_time_phase_and_extra(self):
        for mutate in (lambda m:m["samples"]["moving"].update(timeMs=270),lambda m:m["samples"]["moving"].update(phase="wrong"),lambda m:m["samples"].pop("moving")):
            original=json.loads(json.dumps(self.manifests[1]))
            self.mutate(1,mutate)
            with self.assertRaises(ValueError):self.verify()
            self.manifests[1]=original;self.arm_paths[1].write_text(json.dumps(original))
    def test_moving_backdrop_same_cross_arm_still_fails(self):
        self.change_pixel(0,"moving",(0,0));self.change_pixel(1,"moving",(0,0))
        r=self.verify();self.assertEqual(r["samples"]["moving"]["diff"]["changedPixels"],0);self.assertEqual(r["result"],"FAIL")
    def test_pixel_diff_fail(self):
        self.change_pixel(1,"moving",(5,4));self.assertEqual(self.verify()["result"],"FAIL")
    def test_reject_geometry(self):
        self.mutate(1,lambda m:m["samples"]["before"]["geometry"]["moon"].update(rect=[4,3,1,1]))
        with self.assertRaisesRegex(ValueError,"geometry moved"):self.verify()
    def test_registered_known_hit_target_only(self):
        # Actual pixel dimensions, identical ornaments shifted with the control.
        for arm,m in enumerate(self.manifests):
            for sid in ("before","moving"):
                spec=self.contract["samples"][sid];spec.update(viewport=[100,100],geometryLabels={"settings":"Ajustes"},compareROI=[0,0,100,100]);spec["intentionalHitTargetChanges"]={"settings":{"baselineRect":[20,20,43,43],"candidateRect":[17,17,48,48],"ornamentBaselineRect":[25,25,22,22],"ornamentCandidateRect":[25,25,22,22]}}
                row=m["samples"][sid];row.update(viewport=[100,100],geometry={"settings":{"label":"Ajustes","centerHit":True,"rect":[20,20,43,43] if arm==0 else [17,17,48,48]}})
                f=self.arm_paths[arm].parent/(sid+".png");Image.new("RGB",(100,100),"white").save(f);row["sha256"]=g.sha(f)
            self.arm_paths[arm].write_text(json.dumps(m))
        self.c.write_text(json.dumps(self.contract));self.assertEqual(self.verify()["result"],"PASS")
        self.change_pixel(1,"before",(18,18));self.assertEqual(self.verify()["result"],"PASS") # declared target only
        self.change_pixel(1,"before",(27,27));self.assertEqual(self.verify()["result"],"FAIL") # ornament still checked
        self.mutate(1,lambda m:m["samples"]["before"]["geometry"]["settings"].update(rect=[16,17,48,48]))
        with self.assertRaisesRegex(ValueError,"unregistered control geometry"):self.verify()
    def test_reject_tamper(self):
        self.mutate(1,lambda m:m["samples"]["before"].update(sha256="0"*64))
        with self.assertRaisesRegex(ValueError,"hash"):self.verify()
    def test_reject_asset_and_fixture_changed(self):
        self.mutate(1,lambda m:m.update(assetInventorySha256="e"*64))
        with self.assertRaisesRegex(ValueError,"different asset"):self.verify()
if __name__=="__main__": unittest.main()
