import test from 'node:test';
import assert from 'node:assert/strict';
import {createBookImporter} from '../../prototype/library-import.mjs';
function fixture({fail=false}={}){
 const books=[],removed=[],services={
 readLocalBook:async()=>({title:'QA',format:'pdf',content:'text',warnings:[]}),
 storePdf:async()=> 'pdf',persistPdfCoverPair:async()=>({coverFront:'front',warnings:[]}),
 storeBookText:async()=> 'text',forgetPdf:async k=>removed.push(k),forgetAssignedCover:async k=>removed.push(k),forgetBookText:async k=>removed.push(k)
 };
 const run=createBookImporter({getBooks:()=>books,driveIndex:id=>books.findIndex(b=>b.driveId===id),save:()=>{},commit:record=>{if(fail)throw Error('quota');books.push(record);},services});
 return {run,books,removed,file:new File(['%PDF-test'],'A.pdf',{type:'application/pdf'})};
}
test('commit then duplicate source does not store media again',async()=>{
 const f=fixture();const first=await f.run(f.file,{source:{id:'source',title:'Title',path:[{id:'c',title:'Collection'}]}});
 assert.equal(first.title,'Title');assert.equal(first.coverFront,'front');assert.equal(first.textKey,'text');
 assert.equal((await f.run(f.file,{source:{id:'source'}})).duplicate,true);assert.equal(f.books.length,1);assert.deepEqual(f.removed,[]);
});
test('failed commit compensates all staged media and leaves shelf unchanged',async()=>{
 const f=fixture({fail:true});await assert.rejects(f.run(f.file),/quota/);assert.deepEqual(f.books,[]);assert.deepEqual(f.removed.sort(),['front','pdf','text']);
});
