"""Focused source-level guard regressions; no device or external requests."""
import ast, pathlib, re, runpy, tempfile, unittest, time, subprocess, types, hashlib, os
import xml.etree.ElementTree as ET
from xml.etree.ElementTree import Element
HERE=pathlib.Path(__file__).parent
P='org.brick.bookhaven.refactorcandidate'
tree=ast.parse((HERE/'run-migration-pair.py').read_text(encoding='utf8'))
funcs={'original_provider_rows','original_provider_receipt','original_provider_snapshot','original_provider_saf_select','candidate_from_snapshot','original_metadata_target','original_metadata_tap','original_library_inventory','original_group_state','original_arrival_state','original_normalize_arrival','original_open_fixture','original_shelf_state','original_worker_rows','original_worker_witness','original_saf_visible','original_saf_overlap_guard','original_saf_target','original_saf_drawer_snapshot','original_saf_snapshot','original_saf_select','original_saf_tap','original_saf_commit','original_saf_media_index','original_saf_failure_capture'}
module=ast.Module(body=[n for n in tree.body if (isinstance(n,ast.FunctionDef) and n.name in funcs) or (isinstance(n,ast.ClassDef) and n.name=="OriginalSafChanged")],type_ignores=[])
class WitnessError(RuntimeError):pass
def visible(ns,view,label):
    return [n for n in own(ns,view) if label in labels(n)]
def labels(n):return {n.get('text',''),n.get('content-desc','')}
def own(ns,view):return [n for n in ns if n.get('package')==P and n.get('visible-to-user')!='false']
def target(labels_,pkgs,action,ns,view):
    hits=visible(ns,view,labels_[0])
    if len(hits)!=1:raise WitnessError('unique')
    return (P,{'Abrir colección Fixture':(10,10,50,50),'Abrir colección Sin colección':(60,10,100,50),'Todos':(1,60,20,80),'Volver a colección anterior':(1,1,5,5),'Abrir ficha de QA RAR4':(20,20,40,40)}.get(labels_[0],(1,2,3,4)))
def node(label,package=P,visible=True):
    return Element('node',{'package':package,'text':label,'visible-to-user':str(visible).lower()})
PROVIDER='org.brick.qacbrfixture'
PROVIDER_FILE='g12-h2-provider-rar4.cbr'
PROVIDER_PIN='ea39ef567139853449f2f9723beff8be452b04f0c9ed1e786e4753c9b3fc2a26'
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
scope={'ORIGINAL_PROVIDER_PACKAGE':PROVIDER,'ORIGINAL_PROVIDER_FILE':PROVIDER_FILE,'time':time,'subprocess':subprocess,'req':require,'DOC':DOC,'ORIGINAL_SAF_ROOT':('Descargas','Downloads'),'ORIGINAL_SAF_NAV':('Mostrar raíces','Show roots'),'ORIGINAL_SAF_FILE':('g12-h2-rar4.cbr',),'valid_bounds':bounds,'hit_intersection':intersection,'any_overlap':lambda a,b:bool(intersection(a,b)),'re':re,'P':P,'WitnessError':WitnessError,'graphic_visible_nodes':visible,'own_visible_nodes':own,'reader_labels':labels,'candidate_from_snapshot':target}
exec(compile(module,'actual_runner_functions','exec'),scope)
actual_candidate=scope['candidate_from_snapshot']
scope['candidate_from_snapshot']=target
actual_saf_tap=scope['original_saf_tap']
BASE_SCOPE=scope.copy()
class OriginalGuards(unittest.TestCase):
    def setUp(self):
        scope.clear();scope.update(BASE_SCOPE)
    def shelf(self,imported=False,comic=False):
        base=('Colecciones','Todos','Libros','Cómics','Manuales','Importar desde dispositivo')
        cards=('Abrir colección Fixture',) if comic else ('Abrir colección Fixture','Abrir colección Sin colección') if imported else ('Abrir ficha de El búho de la luna','1 libros descargados')
        return [node(x) for x in base+cards]
    def leaf(self,arrival=False):
        return [node(x) for x in ('Cómics / Fixture' if arrival else 'Colecciones / Fixture','Abrir ficha de QA RAR4','1 libros descargados','Volver a colección anterior')]
    def test_exact_fresh_and_grouped_root(self):
        self.assertEqual(scope['original_shelf_state'](self.shelf(),None,False),(1,2,3,4))
        self.assertEqual(scope['original_shelf_state'](self.shelf(True),None,True),(10,10,50,50))
        self.assertEqual(scope['original_shelf_state'](self.shelf(True,True),None,True,comic_root=True),(1,60,20,80))
    def test_no_wrong_count_title_group_or_pending(self):
        for extra in ('2 libros descargados','Abrir ficha de impostor','Abrir colección Fixture','Colecciones / Fixture','Recuperar biblioteca','Confirmar biblioteca','Página siguiente del librero'):
            with self.subTest(extra=extra),self.assertRaises(RuntimeError):
                scope['original_shelf_state'](self.shelf()+[node(extra)],None,False)
        with self.assertRaises(RuntimeError):
            scope['original_shelf_state'](self.shelf()+[node('Abrir ficha de g12-h2-rar4')],None,False)
        with self.assertRaises(RuntimeError):
            scope['original_shelf_state'](self.shelf(True)[:-1],None,True)
        self.assertEqual(scope['original_shelf_state'](self.shelf()+[node('Abrir ficha de unrelated','foreign')],None,False),(1,2,3,4))
    def test_group_root_rejects_flat_extra_or_mixed(self):
        for extra in ('2 libros descargados','1 libros descargados','Abrir ficha de QA RAR4','Abrir ficha de g12-h2-rar4','Abrir colección Fixture','Abrir colección Otra','Colecciones / Fixture','Cómics / Fixture','Página anterior del librero'):
            with self.subTest(extra=extra),self.assertRaises(RuntimeError):
                scope['original_shelf_state'](self.shelf(True)+[node(extra)],None,True)
        self.assertEqual(scope['original_shelf_state'](self.shelf(True)+[node('Abrir colección Otra',visible=False)],None,True),(10,10,50,50))
    def test_exact_leaf_and_arrival(self):
        self.assertEqual(scope['original_group_state'](self.leaf(),None),(20,20,40,40))
        self.assertEqual(scope['original_group_state'](self.leaf(True),None,arrival=True,back=True),(1,1,5,5))
        self.assertEqual(scope['original_arrival_state'](self.leaf(True),None),'COMIC_ARRIVAL')
        self.assertEqual(scope['original_arrival_state'](self.shelf(True),None),'TODOS_ROOT')
        for extra in ('Abrir ficha de g12-h2-rar4','Abrir ficha de El búho de la luna','Abrir colección Fixture','2 libros descargados','Colecciones','Colecciones / Sin colección','Todos','Abrir ficha de QA RAR4'):
            with self.subTest(extra=extra),self.assertRaises(RuntimeError):
                scope['original_group_state'](self.leaf()+[node(extra)],None)
        with self.assertRaises(RuntimeError):
            scope['original_group_state'](self.leaf()[:-1],None)
        with self.assertRaises(RuntimeError):
            scope['original_arrival_state'](self.leaf(),None)
    def test_group_targets_disjoint(self):
        original=scope['candidate_from_snapshot']
        scope['candidate_from_snapshot']=lambda *args:(P,(1,1,50,50))
        with self.assertRaises(RuntimeError):scope['original_shelf_state'](self.shelf(True),None,True)
        with self.assertRaises(RuntimeError):scope['original_group_state'](self.leaf(),None)
        scope['candidate_from_snapshot']=original
    def test_arrival_normalization_exact_one_input_each_or_no_input(self):
        for mode,initial,expected in [('COMIC_ARRIVAL',self.leaf(True),[(1,1,5,5),(1,60,20,80)]),('TODOS_ROOT',self.shelf(True),[])]:
            state=[initial];taps=[]
            def observe(read,**kwargs):return read(state[0],None)
            def tap(read,label,expected_pid=None):
                self.assertEqual(expected_pid,'42')
                taps.append(read(state[0],None))
                state[0]=self.shelf(True,True) if len(taps)==1 else self.shelf(True)
            scope.update(observed_pref=observe,original_metadata_tap=tap,receipt=lambda *args:None)
            scope['original_normalize_arrival']('42',mode)
            self.assertEqual(taps,expected)
        state[0]=self.leaf(True)+[node('Colecciones')]
        taps.clear()
        with self.assertRaises(RuntimeError):scope['original_normalize_arrival']('42','COMIC_ARRIVAL')
        self.assertEqual(taps,[])
    def test_enter_group_then_exact_title_no_wrong_path(self):
        state=[self.shelf(True)];taps=[];receipts=[]
        def observe(read,**kwargs):return read(state[0],None)
        def tap(read,label,expected_pid=None):
            self.assertEqual(expected_pid,'42')
            taps.append(read(state[0],None))
            state[0]=self.leaf()
        scope.update(observed_pref=observe,original_metadata_tap=tap,receipt=lambda *args:receipts.append(args))
        scope['original_open_fixture']('42','candidate_cold')
        self.assertEqual(taps,[(10,10,50,50),(20,20,40,40)])
        self.assertEqual(receipts[0][2]['title'],'QA RAR4')
        state[0]=self.shelf(True)+[node('Abrir colección Otra')];taps.clear();receipts.clear()
        with self.assertRaises(RuntimeError):scope['original_open_fixture']('42','candidate')
        self.assertEqual(taps,[])
        self.assertEqual(receipts,[])
    def metadata_nodes(self, label='Abrir colección Fixture',rect='[10,10][50,50]'):
        root=pick_node('',bounds='[0,0][120,120]',package=P)
        root.set('class','android.webkit.WebView')
        leaf=pick_node(label,click=True,bounds=rect,package=P)
        leaf.set('class','android.widget.Button')
        root.append(leaf)
        return [root,leaf]
    def test_metadata_actual_selector_overlap_and_chain(self):
        scope['candidate_from_snapshot']=actual_candidate
        label='Abrir colección Fixture'
        read=lambda ns,view:actual_candidate([label],{P},True,ns,view)[1]
        ns=self.metadata_nodes()
        witness=lambda nodes:scope['original_metadata_target'](nodes,(120,120),label,read)
        self.assertEqual(witness(ns),(10,10,50,50))
        for foreign,click in [(True,False),(True,True),(False,True)]:
            overlay=pick_node('otro',click=click,bounds='[49,49][60,60]',package='foreign' if foreign else P)
            with self.subTest(foreign=foreign,click=click),self.assertRaises(RuntimeError):witness(ns+[overlay])
        self.assertEqual(witness(ns+[pick_node('foreign',click=True,bounds='[50,50][60,60]',package='foreign')]),(10,10,50,50))
        ns[0].set('clickable','true')
        self.assertEqual(witness(ns),(10,10,50,50))
        ns[0].set('long-clickable','true')
        with self.assertRaises(RuntimeError):witness(ns)
        ns[0].set('long-clickable','false');ns[0].set('package','foreign')
        with self.assertRaises(RuntimeError):witness(ns)
    def test_metadata_actual_tap_owner_airgap_movement(self):
        label='Abrir colección Fixture'
        scope['candidate_from_snapshot']=actual_candidate
        read=lambda ns,view:actual_candidate([label],{P},True,ns,view)[1]
        for mode in ('normal','moved','pid','airgap','overlay'):
            with self.subTest(mode=mode):
                ns=[self.metadata_nodes(),self.metadata_nodes(rect='[11,10][51,50]' if mode=='moved' else '[10,10][50,50]')]
                if mode=='overlay':ns[1].append(pick_node('over',click=True,bounds='[49,49][60,60]',package='foreign'))
                calls=[];isolation=[];pids=[]
                def adb(*args):
                    if args==('shell','pidof',P):
                        pids.append(1)
                        return '43' if mode=='pid' and len(pids)>1 else '42'
                    calls.append(args)
                def isolate(arm):
                    self.assertEqual(arm,'candidate')
                    isolation.append(1)
                    if mode=='airgap' and len(isolation)>1:raise RuntimeError('isolation changed')
                scope.update(a=types.SimpleNamespace(cbr_original=True),foreground=lambda pkgs:True,adb=adb,verify_prompt_isolation=isolate,nodes=lambda pkgs:ns.pop(0),viewport=lambda:(120,120))
                if mode=='normal':
                    scope['original_metadata_tap'](read,label,'42')
                    self.assertEqual(calls,[('shell','input','tap','30','30')])
                    self.assertEqual(len(isolation),2)
                else:
                    with self.assertRaises(RuntimeError):scope['original_metadata_tap'](read,label,'42')
                    self.assertFalse(calls)
    def provider_recent(self):
        return [pick_node('Show roots',click=True,bounds='[0,50][80,140]'),
                pick_node('Recent',bounds='[90,50][350,140]'),
                pick_node(PROVIDER_FILE,click=True,bounds='[20,200][730,300]')]
    def test_provider_recent_real_saf_selector_unique(self):
        read=lambda ns:scope['original_provider_snapshot'](ns,(786,1704),DOC_OWNER)
        ns=self.provider_recent()
        self.assertEqual(read(ns)['target'],(20,200,730,300))
        for extra in (pick_node('Open from',bounds='[90,152][350,180]'),
                      pick_node('Downloads',bounds='[90,155][350,190]'),
                      pick_node(PROVIDER_FILE,click=True,bounds='[20,320][730,420]'),
                      pick_node('otro cómic.cbr',click=False,bounds='[40,230][150,260]'),
                      pick_node('foreign',click=False,bounds='[729,299][746,310]',package='foreign')):
            with self.subTest(text=extra.get('text')),self.assertRaises(RuntimeError):read(ns+[extra])
        with self.assertRaises(RuntimeError):read(ns[:-1])
        with self.assertRaises(RuntimeError):read(self.picker(drawer=True))
        ns[1].set('clickable','true')
        with self.assertRaises(RuntimeError):read(ns)
    def test_provider_granted_read_caller_and_one_only(self):
        rows=scope['original_provider_rows'];proof=scope['original_provider_receipt']
        recent=f'I/BH_QA_DOCUMENTS(  20): RECENTS_READY bytes=850 sha={PROVIDER_PIN}'
        opened=f'I/BH_QA_DOCUMENTS(  20): READ_GRANTED uid=10012 pid=42 bytes=850 sha={PROVIDER_PIN}'
        before=rows(recent,PROVIDER_PIN);after=rows(recent+'\n'+opened,PROVIDER_PIN)
        self.assertTrue(proof(before,after,20,42,10012))
        for candidate in (before,rows(recent+'\n'+opened+'\n'+opened,PROVIDER_PIN),
                          rows(recent+'\n'+opened.replace('pid=42','pid=43'),PROVIDER_PIN),
                          rows(recent+'\n'+opened.replace('uid=10012','uid=10013'),PROVIDER_PIN),
                          rows(recent+'\n'+opened.replace('  20','  21'),PROVIDER_PIN),
                          rows(recent+'\n'+opened.replace(PROVIDER_PIN,'0'*64),PROVIDER_PIN)):
            self.assertFalse(proof(before,candidate,20,42,10012))
        self.assertFalse(proof(after,after,20,42,10012))
    def test_provider_selection_one_tap_no_fallback(self):
        target=scope['original_provider_snapshot'](self.provider_recent(),(786,1704),DOC_OWNER)
        for variant in ('ok','moved','isolation','pid','early_read'):
            with self.subTest(variant=variant):
                taps=[];seen=[];logs=[];isolations=[]
                def adb(*args):
                    if args==('shell','pidof',PROVIDER):return '20'
                    if args==('shell','pidof',P):return '43' if variant=='pid' else '42'
                    taps.append(args)
                def observe(*args):
                    seen.append(1)
                    return {**target,'target':(21,200,731,300)} if variant=='moved' and len(seen)>1 else target
                def log():
                    logs.append(1)
                    return ([20],[(20,10012,42)] if variant=='early_read' and len(logs)>=3 else [])
                def isolation(arm):
                    isolations.append(1)
                    if variant=='isolation' and len(isolations)>1:raise RuntimeError('isolation changed')
                scope.update(deadline=time.monotonic()+1000,adb=adb,original_provider_log=log,original_provider_observe=observe,verify_prompt_isolation=isolation,verify_original_fixture_location=lambda:None,original_saf_owner=lambda:DOC_OWNER,receipt=lambda *x:None,set_step=lambda *x:None,mark=lambda *x:None)
                if variant=='ok':
                    self.assertEqual(scope['original_provider_saf_select']('42')[1],20)
                    self.assertEqual(taps,[('shell','input','tap','375','250')])
                    self.assertEqual(len(seen),2)
                else:
                    with self.assertRaises(RuntimeError):scope['original_provider_saf_select']('42')
                    self.assertFalse(taps)
    def test_test_only_provider_manifest_and_workflow_scope(self):
        manifest=ET.parse(HERE/'provider/AndroidManifest.xml').getroot()
        ns='{http://schemas.android.com/apk/res/android}'
        self.assertEqual(manifest.get('package'),PROVIDER)
        self.assertFalse(manifest.findall('uses-permission'))
        app=manifest.find('application')
        self.assertEqual(app.get(ns+'debuggable'),'false')
        self.assertEqual(app.get(ns+'allowBackup'),'false')
        self.assertEqual([n.tag for n in app],['provider'])
        provider=app.find('provider')
        self.assertEqual(provider.get(ns+'permission'),'android.permission.MANAGE_DOCUMENTS')
        self.assertEqual(provider.get(ns+'grantUriPermissions'),'true')
        self.assertEqual(provider.get(ns+'authorities'),PROVIDER+'.documents')
        self.assertEqual(provider.find('intent-filter/action').get(ns+'name'),'android.content.action.DOCUMENTS_PROVIDER')
        source=(HERE/'provider/FixtureProvider.java').read_text()
        self.assertIn(PROVIDER_PIN,source)
        self.assertIn('Root.FLAG_LOCAL_ONLY|Root.FLAG_SUPPORTS_RECENTS',source)
        self.assertIn('checkUriPermission(document,pid,uid,Intent.FLAG_GRANT_READ_URI_PERMISSION)',source)
        self.assertIn('ParcelFileDescriptor.MODE_READ_ONLY',source)
        self.assertNotIn('grantUriPermission(',source)
        self.assertNotIn('setResult(',source)
        runner=(HERE/'ci-run-migration-pair.sh').read_text()
        self.assertEqual(runner.count('--cbr-provider'),1)
        self.assertIn('original-cbr-rar4) test "$marker_hits" = \'[qa-focused-original-cbr-rar4]\'; profile_args=(--cbr-original --cbr-provider',runner)
        workflow=(HERE.parent.parent/'.github/workflows/android-g12-current-lab.yml').read_text()
        self.assertIn('if [[ "$BH_MIGRATION_PROFILE" == original-cbr-rar4 ]]; then\n            bash "$H/build-cbr-fixture-provider.sh"',workflow)
    def test_native_contract_only_profile(self):
        runner=(HERE/'ci-run-migration-pair.sh').read_text()
        workflow=(HERE.parent.parent/'.github/workflows/android-g12-current-lab.yml').read_text()
        marker='[qa-native-contract-only]'
        for text in (runner,workflow):
            self.assertIn("grep -Fio -e '"+marker+"'",text)
            self.assertIn("native-contract-only) test \"$marker_hits\" = '"+marker+"'",text)
        self.assertIn("'ambiguous' || github.ref",workflow)
        check=runner.index("PASS ProductCbrPackCapacity:")
        self.assertLess(check,runner.index("python labs/android-g12-current-ci/run-migration-pair.py"))
        self.assertIn('"app":"NOT_RUN","binder":"NOT_RUN","saf":"NOT_RUN"',runner)
        gate=workflow.index('Native contracts only: APK build and runtime UI NOT_RUN')
        self.assertLess(gate,workflow.index('node "$H/stage-migration-pair.mjs"'))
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
            scope.update(original_saf_wait=wait,original_saf_tap=lambda pid,w,until=None:taps.append(w['kind']),mark=lambda _:None,req=require)
            scope['original_saf_select']('123')
            self.assertEqual(taps,expected)
        taps=[];seq=['SHOW_ROOTS']
        scope.update(original_saf_wait=wait,original_saf_tap=lambda pid,w,until=None:taps.append(w['kind']))
        with self.assertRaises(RuntimeError):scope['original_saf_select']('123')
        self.assertEqual(taps,['SHOW_ROOTS'])

    def test_saf_all_target_overlap_and_foreign_ancestor(self):
        for target in ('FILE','SHOW_ROOTS','DOWNLOADS_ROW'):
            for package,text in (('foreign','overlay'),(DOC_OWNER,'unrelated action'),(DOC_OWNER,'Mi cómic ñ.📚'),(DOC_OWNER,'Nombre sin extensión')):
                with self.subTest(target=target,package=package,text=text):
                    ns=self.picker(file=target=='FILE',drawer=target=='DOWNLOADS_ROW')
                    pos={'FILE':'[383,887][390,900]','SHOW_ROOTS':'[79,139][86,150]','DOWNLOADS_ROW':'[543,559][549,565]'}[target]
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

    def test_saf_async_preinput_changes_reacquire_no_stale_tap(self):
        old=scope['original_saf_snapshot'](self.picker(file=False)[:-1],(786,1704),DOC_OWNER)
        fresh=scope['original_saf_snapshot'](self.picker(file=False),(786,1704),DOC_OWNER)
        self.assertEqual(old['kind'],'SHOW_ROOTS');self.assertEqual(fresh['kind'],'SHOW_ROOTS')
        self.assertNotEqual(old,fresh)
        taps=[];receipts=[]
        def adb(*args):
            if args[:2]==('shell','sha256sum'):return 'pin path'
            if args[:2]==('shell','pidof'):return '123'
            taps.append(args);return ''
        scope.update(req=require,adb=adb,verify_prompt_isolation=lambda _:None,CBR_SPECS={'rar4':(None,None,None,'pin')},original_saf_observe=lambda _:fresh,original_saf_owner=lambda:DOC_OWNER,receipt=lambda *args:receipts.append(args),original_saf_wait=lambda *args:fresh,original_saf_tap=actual_saf_tap)
        self.assertEqual(scope['original_saf_commit']('123',old,{'SHOW_ROOTS','FILE','DOWNLOADS_ROW'},15,time.monotonic()+30),'SHOW_ROOTS')
        self.assertEqual(len(taps),1)
        self.assertEqual(sum(x[0]=='original_saf_reobservations' for x in receipts),1)
        # Repeated instability is bounded before action, and non-movement
        # exceptions represent unsafe state or attempted input, never retry.
        taps.clear();receipts.clear()
        scope.update(original_saf_wait=lambda *args:old)
        with self.assertRaises(RuntimeError):scope['original_saf_commit']('123',old,{'SHOW_ROOTS'},15,time.monotonic()+30)
        self.assertEqual(taps,[]);self.assertEqual(len(receipts),3)
        def fails_after_input(*args):
            taps.append('attempted')
            raise subprocess.CalledProcessError(1,'input')
        scope.update(original_saf_tap=fails_after_input)
        with self.assertRaises(subprocess.CalledProcessError):scope['original_saf_commit']('123',fresh,{'SHOW_ROOTS'},15,time.monotonic()+30)
        self.assertEqual(taps,['attempted'])
    def test_saf_final_owner_check_crosses_absolute_deadline_no_tap(self):
        witness=scope['original_saf_snapshot'](self.picker(file=False),(786,1704),DOC_OWNER)
        taps=[];elapsed=[99]
        def adb(*args):
            if args[:2]==('shell','sha256sum'):return 'pin path'
            if args[:2]==('shell','pidof'):
                elapsed[0]=100
                return '123'
            taps.append(args);return ''
        scope.update(req=require,adb=adb,time=types.SimpleNamespace(monotonic=lambda:elapsed[0]),verify_prompt_isolation=lambda _:None,CBR_SPECS={'rar4':(None,None,None,'pin')},original_saf_observe=lambda _:witness,original_saf_owner=lambda:DOC_OWNER,receipt=lambda *args:None)
        with self.assertRaisesRegex(RuntimeError,'final preinput deadline'):actual_saf_tap('123',witness,100)
        self.assertEqual(taps,[])
    def test_saf_media_index_no_raw_unrelated(self):
        for raw,expected in (('No result found.','EXACT_NAME_NOT_INDEXED'),('Row: 0 _display_name=g12-h2-rar4.cbr','EXACT_NAME_INDEXED_ONCE'),('unexpected','MEDIA_INDEX_UNAVAILABLE_OR_AMBIGUOUS')):
            def adb(*args,**kw):
                self.assertIn("_display_name='g12-h2-rar4.cbr'",args[1]);return raw
            scope.update(adb=adb)
            self.assertEqual(scope['original_saf_media_index'](),expected)
    def test_saf_diagnostic_scope_and_attempt_guard(self):
        with tempfile.TemporaryDirectory() as folder:
            base=pathlib.Path(folder);receipts=[];captures=[];inventory=['g12-h2-rar4.cbr']
            ns=self.picker(file=False)
            def adb(*args,**kwargs):
                if args[:2]==('shell','pm'):return 'package:'+P
                if args[:2]==('shell','pidof'):return '123'
                if args[:2]==('shell','sha256sum'):return 'pin path'
                if args[:2]==('shell','ls'):return inventory[0]
                if args[0]=='shell' and 'content query' in args[1]:return 'No result found.'
                raise AssertionError(args)
            def png(*args):captures.append(args);return b'\x89PNG\r\n\x1a\nsynthetic'
            report={'steps':{'preflight':'PASS'}}
            scope.update(a=types.SimpleNamespace(cbr_original=True,avd_name='BookHavenLabCI35',adb_port=5037,adb='adb',serial='emulator-5554'),report=report,deadline=time.monotonic()+80,report_file=base/'report.json',os=types.SimpleNamespace(environ={'GITHUB_ACTIONS':'true'},fsync=os.fsync),hashlib=hashlib,ET=ET,subprocess=subprocess,req=require,adb=adb,verify_prompt_isolation=lambda _:None,CBR_SPECS={'rar4':(None,None,None,'pin')},original_saf_owner=lambda:DOC_OWNER,nodes=lambda _:ns,viewport=lambda:(786,1704),receipt=lambda *args:receipts.append(args),bounded_output=png)
            inventory[0]='unexpected';scope['original_saf_failure_capture']('123');self.assertEqual(captures,[])
            inventory[0]='g12-h2-rar4.cbr';report['steps']['candidate_original_saf_file_input_started']='ATTEMPTED_NO_RETRY'
            scope['original_saf_failure_capture']('123');self.assertEqual(captures,[])
            del report['steps']['candidate_original_saf_file_input_started']
            ns[:]=self.picker(file=False,drawer=True)
            roots=next(n for n in ns if n.get('resource-id')==DOC_OWNER+':id/roots_list');roots.set('resource-id','unknown:id/roots_list')
            scope['original_saf_failure_capture']('123');self.assertEqual(captures,[])
            ns[:]=self.picker(file=False)
            scope['original_saf_failure_capture']('123');self.assertEqual(len(captures),1)
            self.assertTrue((base/'failure-original-saf-reader.png').exists())
            self.assertEqual(receipts[-1][2]['status'],'CAPTURED_SYNTHETIC_ONLY')
            drawer_dir=base/'drawer';drawer_dir.mkdir();scope['report_file']=drawer_dir/'report.json'
            ns[:]=self.picker(file=False,drawer=True)
            scope['original_saf_failure_capture']('123');self.assertEqual(len(captures),2)
            self.assertTrue((drawer_dir/'failure-original-saf-reader.png').exists())
            self.assertEqual(receipts[-1][2]['known_counts']['drawer_open'],1)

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


    def test_saf_drawer_native_list_item_structure_and_target(self):
        ns=self.picker(file=False,drawer=True)
        witness=scope['original_saf_snapshot'](ns,(786,1704),DOC_OWNER)
        self.assertEqual(witness['kind'],'DOWNLOADS_ROW')
        self.assertEqual(witness['target'],(DOC_OWNER,(128,490,500,540)))
        self.assertEqual(witness['counts']['drawer_open'],1)
        self.assertEqual(witness['counts']['known_root_rows'],4)
        self.assertEqual(witness['counts']['show_roots_actionable'],0)
        # Actual native ListView dispatches a normal touch to the enabled
        # item, not to an unverified whole list or dimmed Show roots.
        row=next(n for n in ns if any(c.get('text')=='Downloads' for c in n))
        self.assertEqual(row.get('clickable'),'false')
        self.assertNotEqual(witness['target'][1],(0,240,560,1704))
    def test_saf_drawer_structural_negatives_no_fallthrough(self):
        for mode in ('wrong_list_role','wrong_resource','wrong_header','foreign_subtree','duplicate_title','extra_root','overlap','wrong_provider','unknown_overlay','mixed_row','foreign_overlay','title_not_descendant'):
            with self.subTest(mode=mode):
                ns=self.picker(file=False,drawer=True)
                roots=next(n for n in ns if n.get('resource-id')==DOC_OWNER+':id/roots_list')
                head=next(n for n in ns if n.get('text')=='Open from')
                title=next(n for n in ns if n.get('text')=='Downloads')
                row=next(n for n in ns if title in set(n))
                if mode=='wrong_list_role':roots.set('class','android.widget.FrameLayout')
                elif mode=='wrong_resource':roots.set('resource-id','unknown:id/roots_list')
                elif mode=='wrong_header':head.set('text','Something else')
                elif mode=='foreign_subtree':row.set('package','foreign')
                elif mode=='duplicate_title':
                    x=pick_node('Downloads',bounds='[140,500][250,530]');x.set('resource-id','android:id/title');row.append(x);ns.append(x)
                elif mode=='extra_root':
                    x=pick_node('Unknown account',bounds='[140,800][250,830]');x.set('resource-id','android:id/title');roots.append(x);ns.append(x)
                elif mode=='overlap':
                    roots[1].set('bounds','[16,368][544,490]')
                elif mode=='wrong_provider':title.set('package','foreign')
                elif mode=='unknown_overlay':ns.append(pick_node('unknown',click=True,bounds='[543,559][549,565]'))
                elif mode=='mixed_row':
                    x=roots[0][0];roots[0].remove(x);row.append(x)
                elif mode=='foreign_overlay':ns.append(pick_node('other provider',click=True,bounds='[543,559][549,565]',package='foreign'))
                else:
                    row.remove(title)
                    ns[0].append(title)
                with self.assertRaises(RuntimeError):scope['original_saf_snapshot'](ns,(786,1704),DOC_OWNER)
    def test_saf_drawer_modal_role_invisible_chain_and_longclick(self):
        ns=self.picker(file=False,drawer=True)
        layout=next(n for n in ns if n.get('resource-id')==DOC_OWNER+':id/drawer_layout')
        layout.set('class','android.widget.FrameLayout')
        with self.assertRaises(RuntimeError):scope['original_saf_snapshot'](ns,(786,1704),DOC_OWNER)
        layout.set('class','android.support.v4.widget.DrawerLayout')
        self.assertEqual(scope['original_saf_snapshot'](ns,(786,1704),DOC_OWNER)['kind'],'DOWNLOADS_ROW')
        layout.set('class','androidx.drawerlayout.widget.DrawerLayout')
        container=next(n for n in ns if n.get('resource-id')==DOC_OWNER+':id/container_roots')
        container.set('visible-to-user','false')
        with self.assertRaises(RuntimeError):scope['original_saf_snapshot'](ns,(786,1704),DOC_OWNER)
        container.set('visible-to-user','true');container.set('long-clickable','true')
        with self.assertRaises(RuntimeError):scope['original_saf_snapshot'](ns,(786,1704),DOC_OWNER)
        container.set('long-clickable','false')
        roots=next(n for n in ns if n.get('resource-id')==DOC_OWNER+':id/roots_list')
        self.assertEqual(roots.get('long-clickable'),'true')
        self.assertEqual(scope['original_saf_snapshot'](ns,(786,1704),DOC_OWNER)['kind'],'DOWNLOADS_ROW')
    def test_saf_drawer_snapshot_moved_no_input(self):
        old=scope['original_saf_snapshot'](self.picker(file=False,drawer=True),(786,1704),DOC_OWNER)
        ns=self.picker(file=False,drawer=True)
        title=next(n for n in ns if n.get('text')=='Downloads');title.set('bounds','[128,491][500,541]')
        fresh=scope['original_saf_snapshot'](ns,(786,1704),DOC_OWNER)
        taps=[]
        def adb(*args):
            if args[:2]==('shell','sha256sum'):return 'pin path'
            if args[:2]==('shell','pidof'):return '123'
            taps.append(args);return ''
        scope.update(req=require,adb=adb,verify_prompt_isolation=lambda _:None,CBR_SPECS={'rar4':(None,None,None,'pin')},original_saf_observe=lambda _:fresh,original_saf_owner=lambda:DOC_OWNER,receipt=lambda *args:None)
        with self.assertRaises(RuntimeError):actual_saf_tap('123',old)
        self.assertEqual(taps,[])

    def picker(self,file=True,drawer=False):
        nav=pick_node('Show roots',click=True,bounds='[0,50][80,140]')
        title=pick_node('Downloads',bounds='[90,50][350,140]')
        ns=[nav,title]
        if drawer:
            def pnode(text='',bounds='[0,128][560,1704]',cls='android.widget.LinearLayout',rid=''):
                n=pick_node(text,bounds=bounds)
                n.set('class',cls)
                if rid:n.set('resource-id',rid)
                return n
            layout=pnode(bounds='[0,128][786,1704]',cls='androidx.drawerlayout.widget.DrawerLayout',rid=DOC_OWNER+':id/drawer_layout')
            under=pnode(bounds='[0,128][786,1704]',cls='androidx.coordinatorlayout.widget.CoordinatorLayout')
            # background control under modal drawer; must not be the chosen action.
            nav.set('bounds','[0,450][80,550]');title.set('text','Recent')
            under.extend([nav,title]);layout.append(under)
            panel=pnode(rid=DOC_OWNER+':id/drawer_roots')
            toolbar=pnode(bounds='[0,128][560,240]',cls='androidx.appcompat.widget.Toolbar',rid=DOC_OWNER+':id/roots_toolbar')
            head=pnode('Open from','[33,150][320,210]','android.widget.TextView');toolbar.append(head)
            container=pnode(bounds='[0,240][560,1704]',cls='android.widget.FrameLayout',rid=DOC_OWNER+':id/container_roots')
            roots=pnode(bounds='[0,240][560,1704]',cls='android.widget.ListView',rid=DOC_OWNER+':id/roots_list');roots.set('clickable','true');roots.set('long-clickable','true')
            for name,start in zip(('Recent','Documents','Downloads','sdk_gphone64_x86_64'),(256,368,480,640)):
                row=pnode(bounds=f'[16,{start}][544,{start+80}]',cls='android.widget.LinearLayout')
                text=pnode(name,f'[128,{start+10}][500,{start+60}]','android.widget.TextView','android:id/title')
                row.append(text);roots.append(row)
            container.append(roots);panel.extend([toolbar,container]);layout.append(panel)
            ns=list(layout.iter('node'))
        if file:
            card=pick_node('',click=True,bounds='[49,449][384,888]')
            leaf=pick_node('g12-h2-rar4.cbr',bounds='[149,810][248,845]')
            card.append(leaf);ns.extend((card,leaf))
        return ns

if __name__=='__main__':unittest.main()
