import test from 'node:test';
import assert from 'node:assert/strict';
import {createLibraryUseCases} from '../../prototype/library-use-cases.mjs';
import {planImportCommit} from '../../prototype/shelf-storage.mjs';
import {planRemoval} from '../../prototype/shelf-organization.mjs';
import {bookIdentity} from '../../prototype/book-identity.mjs';
function fixture(){
 const a={title:'A',format:'pdf',entryId:crypto.randomUUID(),coverFront:'shared'},b={title:'B',format:'txt',entryId:crypto.randomUUID(),coverBack:'shared'};
 let state={books:[a,b],bookIndex:0,page:2,positions:{0:1},pdfPositions:{},bookmarks:{},removedProgress:{}},fail=false,events=[];
 const repository={stageImport:planImportCommit,stageRemoval:planRemoval,persist(next){if(fail)throw Error('quota');events.push(['persist',structuredClone(next)]);},async collectRemoved(book,remaining){events.push(['cleanup',book,remaining]);return true;}};
 const media={async storeCover(){events.push(['store cover']);return {key:'new-cover',color:'#fff'};},async forgetCover(key){events.push(['forget',key]);}};
 const api=createLibraryUseCases({repository,getState:()=>state,applyState:next=>{state=next;events.push(['apply']);},identity:bookIdentity,demo:{title:'Demo'},media,onChanged:()=>events.push(['changed'])});
 return {a,b,api,events,state:()=>state,fail:()=>fail=true};
}
test('import commits first, then applies; quota does not mutate live maps',async()=>{
 const f=fixture();f.fail();const original=structuredClone(f.state());
 await assert.rejects(()=>f.api.commitImport({title:'C',format:'txt'}),/espacio/);assert.deepEqual(f.state(),original);assert.deepEqual(f.events,[]);
});
test('remove persists and publishes before media cleanup',async()=>{
 const f=fixture();await f.api.remove(f.a);assert.deepEqual(f.state().books,[f.b]);assert.deepEqual(f.events.map(e=>e[0]),['persist','apply','changed','cleanup']);
});
test('move preserves live object identity, updates only after persistence',async()=>{
 const f=fixture();const path=[{id:'a',title:'Collection'}];await f.api.move(f.a,path);assert.equal(f.state().books[0],f.a);assert.deepEqual(f.a.collectionPathOverride,path);
 const g=fixture();g.fail();await assert.rejects(()=>g.api.move(g.a,path),/colección/);assert.equal(g.a.collectionPathOverride,undefined);
});
test('assigned cover cannot delete a shared prior cover; quota retains uncertain staged media',async()=>{
 const f=fixture();await f.api.assignCover(f.a,'front',new Blob());assert.equal(f.a.coverFront,'new-cover');assert.equal(f.b.coverBack,'shared');assert.ok(!f.events.some(e=>e[0]==='forget'));
 const g=fixture();g.fail();await assert.rejects(g.api.assignCover(g.a,'front',new Blob()),/espacio/);assert.equal(g.a.coverFront,'shared');assert.deepEqual(g.events,[['store cover']]);
});
test('unchanged collection snapshot maps do not self-clear on apply',async()=>{
 const {replaceIndexMap}=await import('../../prototype/shelf-organization.mjs');
 const pdfPositions={pdf:4},bookmarks={0:3};
 replaceIndexMap(pdfPositions,pdfPositions);replaceIndexMap(bookmarks,bookmarks);
 assert.deepEqual(pdfPositions,{pdf:4});assert.deepEqual(bookmarks,{0:3});
});
test('stale projection resolves stable entry after reorder and never another record after removal',async()=>{
 const {resolveLocalProjection}=await import('../../prototype/library-selectors.mjs');
 const f=fixture(),projection={...f.a,index:0};
 assert.equal(resolveLocalProjection([f.b,f.a],projection),f.a);
 assert.equal(resolveLocalProjection([f.b],projection),null);
 assert.equal(resolveLocalProjection([f.b],{index:0}),null);
});
