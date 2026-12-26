import test from 'node:test';
import assert from 'node:assert/strict';
import {createBookImporter} from '../../prototype/library-import.mjs';
import {createImportJournal,JOURNAL_KEY} from '../../prototype/import-journal.mjs';
import {createLibraryUseCases} from '../../prototype/library-use-cases.mjs';
import {SHELF_KEY,planImportCommit} from '../../prototype/shelf-storage.mjs';
import {planRemoval} from '../../prototype/shelf-organization.mjs';
function fixture(fault=''){
 const map=new Map(),media=new Set(),removed=[];
 const storage={getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v)};
 let state={books:[],bookIndex:0,page:0,positions:{},pdfPositions:{},bookmarks:{},removedProgress:{}},blocked=false;
 const put=async k=>{media.add(k);return k;},drop=async k=>{media.delete(k);removed.push(k);};
 const repository={persist(next){if(blocked||fault==='quota')throw Error('quota');
   storage.setItem(SHELF_KEY,JSON.stringify(next));if(fault==='after-write')throw Error('after write');},
   blockWrites:()=>{blocked=true;},stageImport:planImportCommit,stageRemoval:planRemoval,collectRemoved:async()=>true};
 const api=createLibraryUseCases({repository,getState:()=>state,applyState:next=>{if(fault==='presentation')throw Error('presentation');state=next;},
 identity:b=>b.entryId,demo:{title:'demo'},media:{storeCover:async()=>({key:await put(crypto.randomUUID()),color:'#fff'}),forgetCover:drop}});
 const journal=createImportJournal(storage);
 const services={readLocalBook:async()=>({title:'fixture',format:'pdf',content:'text',warnings:[]}),
 storePdf:(_f,k)=>put(k),persistPdfCoverPair:async(_f,keys)=>({coverFront:await put(keys.coverFront),coverBack:await put(keys.coverBack)}),
 storeBookText:(_t,_s,k)=>put(k),forgetPdf:drop,forgetComic:drop,forgetAssignedCover:drop,forgetBookText:drop};
 const importBook=createBookImporter({getBooks:()=>state.books,driveIndex:id=>state.books.findIndex(b=>b.driveId===id),save:()=>repository.persist(state),commit:api.commitImport,services,journal,onUncertainCommit:repository.blockWrites});
 return {storage,media,removed,journal,services,api,repository,state:()=>state,blocked:()=>blocked,importBook,file:new File(['%PDF-synthetic'],'fixture.pdf')};
}
for(const fault of ['presentation','after-write']){
 test('postcommit failure '+fault+' preserves all four durable media references',async()=>{
  const f=fixture(fault);
  await assert.rejects(f.importBook(f.file),/guardado/);
  const [book]=JSON.parse(f.storage.getItem(SHELF_KEY)).books;
  for(const field of ['pdfKey','textKey','coverFront','coverBack'])assert.ok(f.media.has(book[field]),field);
  assert.equal(f.removed.length,0);
  assert.equal(JSON.parse(f.storage.getItem(JOURNAL_KEY)).length,1);
  assert.equal((await f.journal.reconcile([],f.services)).blocked,true);
  assert.equal(f.blocked(),true);assert.throws(()=>f.repository.persist(f.state()),/quota/);
 });
}
test('precommit quota preserves prepared ticket without claiming commit or deleting media',async()=>{
 const f=fixture('quota');await assert.rejects(f.importBook(f.file),/espacio/);
 assert.equal(f.storage.getItem(SHELF_KEY),null);
 assert.equal(f.media.size,4);assert.equal(f.removed.length,0);
 assert.equal(JSON.parse(f.storage.getItem(JOURNAL_KEY)).length,1);
});
test('success removes ticket; duplicate source reuses same media and entry identity',async()=>{
 const f=fixture();const first=await f.importBook(f.file,{source:{id:'fixture-1'}});
 const second=await f.importBook(f.file,{source:{id:'fixture-1'}});
 assert.equal(second.duplicate,true);assert.equal(first.entryId,second.entryId);
 assert.equal(f.media.size,4);assert.equal(f.state().books.length,1);
 assert.deepEqual(JSON.parse(f.storage.getItem(JOURNAL_KEY)),[]);
});
test('cover saved before presentation failure remains readable and blocks stale writes',async()=>{
 const f=fixture('presentation');
 const book={title:'fixture',entryId:crypto.randomUUID(),coverFront:'existing'};
 f.state().books.push(book);f.media.add('existing');
 await assert.rejects(f.api.assignCover(book,'front',new Blob()),/guardaron/);
 const [saved]=JSON.parse(f.storage.getItem(SHELF_KEY)).books;
 assert.ok(f.media.has(saved.coverFront));assert.equal(f.removed.length,0);assert.ok(f.blocked());
});
test('unknown durable shelf and aged ticket are quarantined, never reclaimed on a timer',async()=>{
 const f=fixture();const ticket=f.journal.begin();
 f.storage.setItem(SHELF_KEY,'damaged');
 assert.equal(f.journal.inspect(ticket),'unknown');
 const restart=createImportJournal(f.storage,{clock:()=>Date.now()+86400000});
 assert.deepEqual(await restart.reconcile([],f.services),{recovered:0,blocked:true});
 assert.equal(f.removed.length,0);assert.equal(JSON.parse(f.storage.getItem(JOURNAL_KEY)).length,1);
});
