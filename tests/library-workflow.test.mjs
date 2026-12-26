import test from 'node:test';
import assert from 'node:assert/strict';
import {createLibraryImportWorkflow} from '../prototype/library-import-workflow.mjs';
import {createLibraryManagement} from '../prototype/library-management.mjs';
import {createLibraryNavigation} from '../prototype/library-navigation.mjs';
function harness(){
 const events=[],folder={id:'collection',title:'QA'};
 const fresh={id:'new',title:'QA 1',format:'pdf',path:[folder],size:500},known={id:'old',title:'QA 2',format:'pdf',path:[folder],size:500};
 const d={connected:true,busy:false,catalogStatus:'complete',remaining:1,pendingBytes:500,message:''},l={busy:false};
 let network='wifi',source='local',accept=false;
 const books=[{entryId:'known-entry',title:'QA 2',format:'pdf',driveId:'old',collectionPath:[folder]}];
 const navigation=createLibraryNavigation({getBooks:()=>books,getCatalog:()=>[fresh,known]});
 const workflow=createLibraryImportWorkflow({drive:{getCatalog:()=>[fresh,known],getFolders:()=>[folder],canDownload:b=>b.id==='new'||b.id==='old',constraints:()=>({network}),
 download:(selected,options)=>{events.push(['download',selected.map(b=>b.id),options]);return accept;},startSync:()=>events.push(['sync']),pause:()=>events.push(['pause-drive']),cancel:()=>events.push(['cancel-drive']),resume:o=>events.push(['resume-drive',o])},
 getDriveState:()=>d,local:{getState:()=>l,start:files=>events.push(['start-local',files]),pause:()=>events.push(['pause-local']),resume:()=>events.push(['resume-local']),cancel:()=>events.push(['cancel-local'])},
 driveIndex:id=>books.findIndex(b=>b.driveId===id),getCatalog:()=>[known],mergeSelection:selected=>events.push(['merge',selected.map(b=>b.id)]),getPending:()=>[],recordPending:ids=>events.push(['pending',ids]),
 typeOf:()=> 'Libros',navigation,getSource:()=>source,setSource:s=>{source=s;}});
 return {fresh,known,d,l,books,navigation,workflow,events,accept:()=>{accept=true;},network:n=>{network=n;}};
}
test('drive session distinguishes complete cache, busy state and explicit refresh',()=>{
 const h=harness(),w=h.workflow;
 h.l.busy=true;assert.equal(w.prepareDrive(false,()=>{}),null);
 h.l.busy=false;let s=w.prepareDrive(false,()=>{});
 s.start();assert.deepEqual(h.events,[]);assert.equal(s.dialog.alreadyLocal('old'),true);
 s=w.prepareDrive(true,()=>{});s.start();assert.deepEqual(h.events,[['sync']]);
 h.d.phase='refreshing';s.close();assert.deepEqual(h.events.at(-1),['cancel-drive']);
});
test('drive command filters duplicate and rejects transport without recording pending',()=>{
 const h=harness(),s=h.workflow.prepareDrive(false,()=>h.events.push(['navigated']));
 assert.throws(()=>s.dialog.onConfirm([h.known],{}),/No hay libros nuevos/);
 assert.throws(()=>s.dialog.onConfirm([h.known,h.fresh],{wifiOnly:true}),/No se inició/);
 assert.equal(h.events.some(e=>e[0]==='pending'),false);
 h.accept();assert.equal(s.dialog.onConfirm([h.known,h.fresh],{wifiOnly:true}),true);
 assert.deepEqual(h.events.at(-1),['pending',['new']]);
 assert.deepEqual(h.navigation.snapshot().path,['collection']);
});
test('resume network and arrival policy run without UI or IO globals',()=>{
 const h=harness(),w=h.workflow;h.d.networkPaused=true;h.network('offline');
 assert.equal(w.command('drive','resume').kind,'message');h.network('mobile');h.d.wifiOnly=true;
 assert.equal(w.command('drive','resume').kind,'message');h.d.wifiOnly=false;
 const mobile=w.command('drive','resume');assert.equal(mobile.kind,'mobile');assert.equal(h.events.length,0);
 mobile.resume();assert.deepEqual(h.events.at(-1),['resume-drive',{allowMobile:true}]);
 const imported={entryId:'new-entry',title:'QA 1',format:'pdf',driveId:'new',collectionPath:h.fresh.path};h.books.push(imported);
 assert.equal(w.arrival({...imported,duplicate:true},h.fresh,null),null);
 assert.deepEqual(w.arrival(imported,h.fresh,'entry:known-entry'),{id:'entry:new-entry',navigated:false});
 assert.deepEqual(w.arrival(imported,h.fresh,null),{id:'entry:new-entry',navigated:true});
 assert.equal(h.navigation.snapshot().path[0],'collection');
 assert.equal(h.navigation.view.resolve,undefined);
});
test('management resolves current identity, rejects stale and busy, exposes only messages and cover patch',async()=>{
 let busy=false,actual={entryId:'id',title:'QA',format:'pdf',driveId:'old'},events=[];
 const management=createLibraryManagement({resolve:b=>actual?.entryId===b.entryId?actual:null,busy:()=>busy,
 useCases:{move:(b,path)=>events.push(['move',b,path]),remove:async b=>{events.push(['remove',b]);return false;},assignCover:async b=>{events.push(['cover',b]);return {coverFront:'qa'};}},read:()=>{},onCoverChanged:()=>events.push(['changed'])});
 const book={entryId:'id'},path=[{id:'col',title:'QA'}];
 assert.match(management.removalDescription(book),/Drive queda intacto/);
 assert.match(await management.move(book,path),/QA/);assert.equal(events.at(-1)[1],actual);
 assert.deepEqual(await management.assignCover(book,'front',new Blob()),{coverFront:'qa'});
 assert.match(await management.remove(book),/limpieza/);
 busy=true;await assert.rejects(()=>management.move(book,path),/importación/);await assert.rejects(()=>management.remove(book),/importación/);
 busy=false;actual=null;assert.equal(management.canOrganize(book),false);assert.equal(management.removalDescription(book),null);await assert.rejects(()=>management.assignCover(book,'front',new Blob()),/no disponible/);
});
