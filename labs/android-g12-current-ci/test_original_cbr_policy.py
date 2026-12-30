"""Focused source-level guard regressions; no device or external requests."""
import ast, pathlib, re, runpy, tempfile, unittest
from xml.etree.ElementTree import Element
HERE=pathlib.Path(__file__).parent
P='org.brick.bookhaven.refactorcandidate'
tree=ast.parse((HERE/'run-migration-pair.py').read_text(encoding='utf8'))
funcs={'original_shelf_state','original_worker_rows','original_worker_witness','original_saf_visible','original_saf_overlap_guard','original_saf_target','original_saf_snapshot','original_saf_select','original_saf_tap'}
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
DOC_OWNER='com.google.android.documentsui'
DOC={DOC_OWNER,'com.android.documentsui'}
def pick_node(text,click=False,bounds='[10,10][100,30]',enabled=True,package=DOC_OWNER):
    return Element('node',{'package':package,'text':text,'visible-to-user':'true','enabled':str(enabled).lower(),'clickable':str(click).lower(),'bounds':bounds})
def bounds(value,view):
    m=re.fullmatch(r'\[(\d+),(\d+)\]\[(\d+),(\d+)\]',value)
    if m:
        a,b,c,d=map(int,m.groups());return (a,b,c,d) if 0<=a<c<=view[0] and 0<=b<d<=view[1] else None
def intersection(a,b):
    c=(max(a[0],b[0]),max(a[1],b[1]),min(a[2],b[2]),min(a[3],b[3]));return c if c[0]<c[2] and c[1]<c[3] else None
def require(v,msg):
    if not v:raise RuntimeError(msg)
scope={'DOC':DOC,'ORIGINAL_SAF_ROOT':('Descargas','Downloads'),'ORIGINAL_SAF_NAV':('Mostrar raíces','Show roots'),'ORIGINAL_SAF_FILE':('g12-h2-rar4.cbr',),'valid_bounds':bounds,'hit_intersection':intersection,'any_overlap':lambda a,b:bool(intersection(a,b)),'re':re,'P':P,'WitnessError':WitnessError,'graphic_visible_nodes':visible,'own_visible_nodes':own,'reader_labels':labels,'candidate_from_snapshot':target}
exec(compile(module,'actual_runner_functions','exec'),scope)
actual_saf_tap=scope['original_saf_tap']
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
        self.assertEqual(body.count('original_saf_select(pid)'),1)
        self.assertIn('raise OriginalComplete()',body)

    def test_saf_current_downloads_direct_file_and_title_not_tappable(self):
        ns=self.picker()
        record=scope['original_saf_snapshot'](ns,(786,1704),DOC_OWNER)
        self.assertEqual(record['kind'],'FILE')
        self.assertEqual(record['target'],(DOC_OWNER,(49,449,384,888)))
        self.assertEqual(record['counts']['downloads_actionable'],0)
        self.assertEqual(record['counts']['fixture_actionable'],1)
    def test_saf_absent_file_current_title_never_root_tap(self):
        ns=self.picker(file=False)
        state=scope['original_saf_snapshot'](ns,(786,1704),DOC_OWNER)
        self.assertEqual(state['kind'],'SHOW_ROOTS')
        self.assertEqual(state['counts']['downloads_actionable'],0)
        self.assertEqual(state['counts']['fixture_visible'],0)
        drawer=self.picker(file=False,drawer=True)
        self.assertEqual(scope['original_saf_snapshot'](drawer,(786,1704),DOC_OWNER)['kind'],'DOWNLOADS_ROW')
    def test_saf_invalid_duplicate_foreign_and_oversized(self):
        ns=self.picker()+self.picker()[-2:]
        with self.assertRaises(RuntimeError):scope['original_saf_snapshot'](ns,(786,1704),DOC_OWNER)
        for kind in ('foreign','oversized','disabled','other_file'):
            ns=self.picker(file=False)
            card=pick_node('',click=True,bounds='[0,0][786,1704]' if kind=='oversized' else '[49,449][384,888]',enabled=kind!='disabled',package='foreign' if kind=='foreign' else DOC_OWNER)
            leaf=pick_node('g12-h2-rar4.cbr',bounds='[149,810][248,845]',package='foreign' if kind=='foreign' else DOC_OWNER)
            card.append(leaf);ns.extend((card,leaf))
            if kind=='other_file':
                other=pick_node('other.cbr',bounds='[250,810][351,845]');card.append(other);ns.append(other)
            if kind=='foreign':
                self.assertNotEqual(scope['original_saf_snapshot'](ns,(786,1704),DOC_OWNER)['kind'],'FILE')
            else:
                with self.assertRaises(RuntimeError):scope['original_saf_snapshot'](ns,(786,1704),DOC_OWNER)
    def test_original_saf_route_one_selection_only(self):
        for states,expected in ((['FILE'],['FILE']),(['SHOW_ROOTS','DOWNLOADS_ROW','FILE'],['SHOW_ROOTS','DOWNLOADS_ROW','FILE']),(['DOWNLOADS_ROW','FILE'],['DOWNLOADS_ROW','FILE'])):
            taps=[];seq=list(states)
            def wait(pid,allowed,seconds):
                if seq and seq[0] in allowed:return {'kind':seq.pop(0)}
                return None
            scope.update(original_saf_wait=wait,original_saf_tap=lambda pid,w:taps.append(w['kind']),mark=lambda _:None,req=require)
            scope['original_saf_select']('123')
            self.assertEqual(taps,expected)
        taps=[];seq=['SHOW_ROOTS']
        scope.update(original_saf_wait=wait,original_saf_tap=lambda pid,w:taps.append(w['kind']))
        with self.assertRaises(RuntimeError):scope['original_saf_select']('123')
        self.assertEqual(taps,['SHOW_ROOTS'])

    def test_saf_all_target_overlap_and_foreign_ancestor(self):
        for target in ('FILE','SHOW_ROOTS','DOWNLOADS_ROW'):
            for package,text in (('foreign','overlay'),(DOC_OWNER,'unrelated action'),(DOC_OWNER,'Mi cómic ñ.📚'),(DOC_OWNER,'Nombre sin extensión')):
                with self.subTest(target=target,package=package,text=text):
                    ns=self.picker(file=target=='FILE',drawer=target=='DOWNLOADS_ROW')
                    pos={'FILE':'[383,887][390,900]','SHOW_ROOTS':'[79,139][86,150]','DOWNLOADS_ROW':'[349,439][355,451]'}[target]
                    ns.append(pick_node(text,click=True,bounds=pos,package=package))
                    with self.assertRaises(RuntimeError):scope['original_saf_snapshot'](ns,(786,1704),DOC_OWNER)
        # Hidden/offscreen controls, disjoint actions and provable same-provider
        # structural clickable ancestors must not fabricate overlap.
        ns=self.picker()
        overlay=pick_node('hidden',click=True,bounds='[49,449][384,888]',package='foreign');overlay.set('visible-to-user','false')
        outside=pick_node('other',click=True,bounds='[384,449][700,888]')
        structural=pick_node('',click=True,bounds='[0,400][786,1100]');structural.set('class','android.widget.GridView')
        structural.append(ns[-2])
        self.assertEqual(scope['original_saf_snapshot'](ns+[overlay,outside,structural],(786,1704),DOC_OWNER)['kind'],'FILE')
        structural.set('package','foreign')
        with self.assertRaises(RuntimeError):scope['original_saf_snapshot'](ns+[structural],(786,1704),DOC_OWNER)
    def test_saf_chain_crossing_foreign_and_child_control(self):
        ns=self.picker(file=False)
        card=pick_node('',click=True,bounds='[49,449][384,888]')
        wrapper=pick_node('',bounds='[49,449][384,888]',package='foreign')
        label=pick_node('g12-h2-rar4.cbr',bounds='[149,810][248,845]')
        card.append(wrapper);wrapper.append(label)
        with self.assertRaises(RuntimeError):scope['original_saf_snapshot'](ns+[card,wrapper,label],(786,1704),DOC_OWNER)
        ns=self.picker();child=pick_node('select other',click=True,bounds='[50,450][90,490]')
        ns[-2].append(child)
        with self.assertRaises(RuntimeError):scope['original_saf_snapshot'](ns+[child],(786,1704),DOC_OWNER)
    def test_saf_nonactionable_unicode_second_file_identity(self):
        for label in ('otro cómic.cbr','  Ficción nueva.EPUB  ','otro título.pdf','nombre con espacios.TXT'):
            with self.subTest(label=label):
                ns=self.picker();item=pick_node(label,bounds='[149,750][300,780]')
                ns[-2].append(item);ns.append(item)
                with self.assertRaises(RuntimeError):scope['original_saf_snapshot'](ns,(786,1704),DOC_OWNER)
        ns=self.picker();ns[-1].set('content-desc','Otro cómic.CBR')
        with self.assertRaises(RuntimeError):scope['original_saf_snapshot'](ns,(786,1704),DOC_OWNER)
        ns=self.picker();metadata=pick_node('850 B · Archivo · 30 dic.',bounds='[149,750][300,780]')
        ns[-2].append(metadata);ns.append(metadata)
        self.assertEqual(scope['original_saf_snapshot'](ns,(786,1704),DOC_OWNER)['kind'],'FILE')
    def test_saf_moved_target_no_tap(self):
        ns=self.picker();witness=scope['original_saf_snapshot'](ns,(786,1704),DOC_OWNER)
        moved=self.picker();moved[-2].set('bounds','[48,449][384,888]')
        alternate=scope['original_saf_snapshot'](moved,(786,1704),DOC_OWNER)
        taps=[]
        def adb(*args):
            if args[:2]==('shell','sha256sum'):return 'pin path'
            if args[:2]==('shell','pidof'):return '123'
            taps.append(args);return ''
        scope.update(req=require,adb=adb,verify_prompt_isolation=lambda _:None,CBR_SPECS={'rar4':(None,None,None,'pin')},original_saf_observe=lambda _:alternate,original_saf_owner=lambda:DOC_OWNER,receipt=lambda *args:None)
        with self.assertRaises(RuntimeError):actual_saf_tap('123',witness)
        self.assertEqual(taps,[])

    def picker(self,file=True,drawer=False):
        nav=pick_node('Show roots',click=True,bounds='[0,50][80,140]')
        title=pick_node('Downloads',bounds='[90,50][350,140]')
        ns=[nav,title]
        if drawer:
            row=pick_node('',click=True,bounds='[0,350][350,440]')
            leaf=pick_node('Downloads',bounds='[50,360][200,420]');row.append(leaf);ns.extend((row,leaf))
        if file:
            card=pick_node('',click=True,bounds='[49,449][384,888]')
            leaf=pick_node('g12-h2-rar4.cbr',bounds='[149,810][248,845]')
            card.append(leaf);ns.extend((card,leaf))
        return ns

if __name__=='__main__':unittest.main()
