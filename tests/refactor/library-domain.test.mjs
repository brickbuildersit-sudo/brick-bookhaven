import test from 'node:test';
import assert from 'node:assert/strict';
import {BOOK_FORMATS,formatDescriptor,textFormat,namedFormat,storedReader} from '../../prototype/book-formats.mjs';
import {driveBookIndex,pendingBookIds} from '../../prototype/library-selectors.mjs';
import {planRemoval,unreferencedMedia} from '../../prototype/shelf-organization.mjs';
import {createMutationLedger} from '../../prototype/library-mutation-ledger.mjs';
import {createLibraryRepository} from '../../prototype/library-repository.mjs';
import {SHELF_KEY} from '../../prototype/shelf-storage.mjs';

test('registry preserves supported extensions, MIME fallback and graphic EPUB routing',()=>{
  assert.deepEqual(BOOK_FORMATS.map(x=>x.id),['txt','pdf','epub','cbz','cbr']);
  assert.equal(formatDescriptor('__proto__'),null);
  assert.equal(namedFormat({name:'A.CBR'}).adapter,'comic');
  assert.equal(textFormat({name:'A.txt',type:'application/pdf'}),'txt');
  assert.equal(textFormat({name:'A',type:'application/pdf;charset=UTF-8'}),'pdf');
  assert.equal(storedReader({format:'epub',comicKey:'id'}),'graphic');
  assert.equal(storedReader({format:'epub',textKey:'id'}),'text');
});
test('aliases and pending queue preserve legacy IDs and filter already imported media',()=>{
  const books=[{driveId:'current',driveIds:['alternate']}];
  assert.equal(driveBookIndex(books,[{legacyId:'old',id:'current'}],'old'),0);
  assert.equal(driveBookIndex(books,[],'alternate'),0);
  assert.equal(driveBookIndex(books,[],'missing'),-1);
  assert.deepEqual(pendingBookIds(['alternate','current','new',null,7,'x'.repeat(513)],books),['new']);
});
const first={title:'First',format:'pdf',pdfKey:'pdf',coverFront:'shared',driveId:'remote',contentHash:'hash'};
const second={title:'Second',format:'txt',textKey:'text',coverBack:'shared'};
const demo={title:'Demo'};
const state={books:[first,second],bookIndex:1,page:3,positions:{0:5,1:2},pdfPositions:{pdf:7},bookmarks:{0:8,1:9},removedProgress:{}};
test('removal is pure and retains progress by known identity without deleting shared media',()=>{
  const next=planRemoval(state,first,'stable',demo);
  assert.deepEqual(next.books,[second]);assert.equal(next.bookIndex,0);assert.equal(next.page,3);
  assert.deepEqual(next.positions,{0:3});assert.deepEqual(next.bookmarks,{0:9});
  assert.deepEqual(next.pdfPositions,{});
  assert.deepEqual(next.removedProgress.remote,{identity:'stable',page:5,bookmark:8,pdfPage:7,collectionPathOverride:undefined});
  assert.deepEqual(next.removedProgress.hash,next.removedProgress.remote);
  assert.deepEqual(unreferencedMedia(first,next.books),[{kind:'pdf',key:'pdf'}]);
  assert.equal(state.books.length,2);assert.equal(state.positions[1],2);assert.deepEqual(state.removedProgress,{});
});
test('remove final book returns demo, keeps a valid zero page and disallows demo removal',()=>{
  const next=planRemoval({...state,books:[first],bookIndex:0,page:5,positions:{0:5}},first,'stable',demo);
  assert.deepEqual(next.books,[demo]);assert.equal(next.page,0);
  assert.throws(()=>planRemoval({...state,books:[demo]},demo,'demo',demo),/no se puede quitar/);
});
test('repository writes existing key and durably defers cleanup instead of unsafe deletion',async()=>{
  const data={};const storage={getItem:key=>data[key]??null,setItem:(key,value)=>{data[key]=value;}};
  const repo=await createLibraryRepository(storage,{ledgerFactory:createMutationLedger});
  await repo.runMutation(async token=>{
    const ticket=repo.prepareRemoval(first,token);
    const next=repo.stageRemoval(state,first,'stable',demo);await repo.persist(next,token);
    assert.equal(await repo.collectRemoved(first,next.books,token,ticket),false);
  });
  const [pending]=JSON.parse(data['bookhaven-mutation-ledger-v2']);
  assert.equal(pending.phase,'cleanupPending');assert.equal(pending.cleanup.pdfKey,'pdf');
  assert.equal(JSON.parse(data[SHELF_KEY]).books[0].textKey,'text');
  assert.equal(state.books.length,2);
});
