"""Focused source-level guard regressions; no device or external requests."""
import ast, pathlib, re, runpy, tempfile, unittest
from xml.etree.ElementTree import Element
HERE=pathlib.Path(__file__).parent
P='org.brick.bookhaven.refactorcandidate'
tree=ast.parse((HERE/'run-migration-pair.py').read_text(encoding='utf8'))
funcs={'original_shelf_state','original_worker_rows','original_worker_witness'}
module=ast.Module(body=[n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name in funcs],type_ignores=[])
class WitnessError(RuntimeError):pass
def visible(ns,view,label):
    return [n for n in own(ns,view) if label in labels(n)]
def labels(n):return {n.get('text',''),n.get('content-desc','')}
def own(ns,view):return [n for n in ns if n.get('package')==P and n.get('visible-to-user')!='false']
def target(labels_,pkgs,action,ns,view):
    hits=visible(ns,view,labels_[0])
    if len(hits)!=1:raise WitnessError('unique')
    return (P,(1,2,3,4))
def node(label,package=P,visible=True):
    return Element('node',{'package':package,'text':label,'visible-to-user':str(visible).lower()})
scope={'re':re,'P':P,'WitnessError':WitnessError,'graphic_visible_nodes':visible,'own_visible_nodes':own,'reader_labels':labels,'candidate_from_snapshot':target}
exec(compile(module,'actual_runner_functions','exec'),scope)
class OriginalGuards(unittest.TestCase):
    def shelf(self,imported=False):
        return [node(x) for x in ('Colecciones','Todos','Libros','Cómics','Manuales','Abrir ficha de El búho de la luna',f'{2 if imported else 1} libros descargados','Importar desde dispositivo')]+([node('Abrir ficha de g12-h2-rar4')] if imported else [])
    def test_exact_fresh_and_imported(self):
        for imported in (False,True):
            self.assertEqual(scope['original_shelf_state'](self.shelf(imported),None,imported),(1,2,3,4))
    def test_no_wrong_count_title_group_or_pending(self):
        for extra in ('2 libros descargados','Abrir ficha de impostor','Abrir colección Fixture','Colecciones / Fixture','Recuperar biblioteca','Confirmar biblioteca'):
            with self.subTest(extra=extra),self.assertRaises(RuntimeError):
                scope['original_shelf_state'](self.shelf()+[node(extra)],None,False)
        with self.assertRaises(RuntimeError):
            scope['original_shelf_state'](self.shelf()+[node('Abrir ficha de g12-h2-rar4')],None,False)
        with self.assertRaises(RuntimeError):
            scope['original_shelf_state'](self.shelf(True)[:-1],None,True)
        self.assertEqual(scope['original_shelf_state'](self.shelf()+[node('Abrir ficha de unrelated','foreign')],None,False),(1,2,3,4))
    def test_native_marker_strict(self):
        parse=scope['original_worker_rows'];witness=scope['original_worker_witness']
        row=parse('I/BH_CBRFD_WORKER(  22): native result=0 uid=99001 pid=22')
        self.assertTrue(witness([],row,11,10001))
        for invalid in ([(22,1,99001,22)],[(11,0,99001,11)],[(22,0,10001,22)],[(22,0,99001,23)],row+row,[]):
            self.assertFalse(witness([],invalid,11,10001))
        self.assertFalse(witness(row,row,11,10001))
        self.assertEqual(parse('I/FOREIGN(22): native result=0 uid=99001 pid=22'),[])
    def test_expanded_disk(self):
        policy=runpy.run_path(str(HERE/'original-cbr-build-policy.py'))
        require=policy['require_capacity'];needed=require(20*1024**3,3*1024**3,1024**2)
        self.assertGreater(needed,11*1024**3)
        with self.assertRaises(RuntimeError):require(needed-1,3*1024**3,1024**2)
    def test_actual_link_input_inventory(self):
        policy=runpy.run_path(str(HERE/'original-cbr-build-policy.py'))
        with tempfile.TemporaryDirectory() as tmp:
            base=pathlib.Path(tmp);source=base/'archive';ndk=base/'ndk'
            (source/'libarchive/.deps').mkdir(parents=True);ndk.mkdir()
            (source/'config.h').write_text('pin')
            (ndk/'sys.h').write_text('ndk')
            dep=source/'libarchive/.deps/archive_read.Plo'
            dep.write_text(f'archive_read.lo: config.h {ndk/"sys.h"}\n')
            self.assertEqual(set(policy['linked_inputs'](source,ndk,['archive_read.o'])),{'archive/config.h','ndk/sys.h'})
            (base/'outside').write_text('unexpected')
            dep.write_text(f'archive_read.lo: config.h {base/"outside"}\n')
            with self.assertRaises(RuntimeError):policy['linked_inputs'](source,ndk,['archive_read.o'])
    def test_original_profile_before_baseline_install(self):
        text=(HERE/'run-migration-pair.py').read_text(encoding='utf8')
        self.assertLess(text.index('if a.cbr_original:original_cbr_flow()'),text.index("adb('install',A['apk']"))
        fn=next(n for n in tree.body if isinstance(n,ast.FunctionDef) and n.name=='original_cbr_flow')
        body=ast.get_source_segment(text,fn)
        self.assertEqual(body.count("adb('install'"),1)
        self.assertIn("adb('install',B['apk']",body)
        self.assertNotIn("'install','-r'",body)
        self.assertEqual(body.count("click('g12-h2-rar4.cbr',DOC"),1)
        self.assertIn('raise OriginalComplete()',body)
if __name__=='__main__':unittest.main()
