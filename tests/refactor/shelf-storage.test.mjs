import test from 'node:test';
import assert from 'node:assert/strict';
import {createShelfStorage,planImportCommit,SHELF_KEY,RECOVERY_KEY} from '../../prototype/shelf-storage.mjs';
const storage=(data={})=>({data,getItem(key){return this.data[key]??null;},setItem(key,value){this.data[key]=value;}});
test('valid old records remain readable and are written to same key',()=>{
 const s=storage({[SHELF_KEY]:'{"books":[{"title":"A"}],"positions":{"0":7}}'}),repo=createShelfStorage(s);
 assert.equal(repo.initial.positions[0],7);repo.save(repo.initial);assert.equal(s.data[RECOVERY_KEY],undefined);
 assert.equal(JSON.parse(s.data[SHELF_KEY]).books[0].title,'A');
});
test('malformed record is preserved before allowing a new shelf',()=>{
 const s=storage({[SHELF_KEY]:'{broken'}),repo=createShelfStorage(s);assert.deepEqual(repo.initial,{});repo.save({books:[]});assert.equal(s.data[RECOVERY_KEY],'{broken');
});
test('failed recovery write cannot destroy original or prior backup',()=>{
 const s=storage({[SHELF_KEY]:'null',[RECOVERY_KEY]:'older'}),repo=createShelfStorage(s);assert.throws(()=>repo.save({books:[]}),/pendiente/);assert.equal(s.data[SHELF_KEY],'null');
 const b=storage({[SHELF_KEY]:'{"books":"bad"}'});b.setItem=()=>{throw Error('quota');};assert.throws(()=>createShelfStorage(b).save({}),/quota/);assert.equal(b.data[SHELF_KEY],'{"books":"bad"}');
});
test('import plan keeps stable index/progress and does not mutate live maps before commit',()=>{
 const state={books:[{title:'A'}],bookIndex:0,page:5,positions:{0:3},pdfPositions:{},bookmarks:{},removedProgress:{id:{identity:'stable',pdfPage:7,page:2,bookmark:4}}};
 const record={title:'B',pdfKey:'new'},next=planImportCommit(state,record,{id:'id'});
 assert.equal(next.positions[1],2);assert.equal(next.pdfPositions.new,7);assert.equal(next.bookmarks[1],4);assert.equal(record.progressIdentity,'stable');assert.equal(state.positions[0],3);assert.deepEqual(state.pdfPositions,{});assert.equal(state.books.length,1);
});
