import test from 'node:test';
import assert from 'node:assert/strict';
import {createBookHydrator} from '../../prototype/book-hydrator.mjs';
test('large shelf startup reads only selected text and coalesces simultaneous requests',async()=>{
 const books=Array.from({length:100},(_,i)=>({title:'Synthetic '+i,textKey:String(i)})),reads=[];
 const loader=createBookHydrator(async selected=>{reads.push(selected.map(x=>x.textKey));selected[0].content='Loaded';});
 await Promise.all([loader.hydrate(books[50]),loader.hydrate(books[50])]);
 assert.deepEqual(reads,[['50']]);assert.equal(books.filter(b=>typeof b.content==='string').length,1);
 await loader.hydrate(books[50]);assert.equal(reads.length,1);
 await loader.hydrate(books[51]);assert.deepEqual(reads,[['50'],['51']]);
});
test('retry failed media read without losing old metadata; PDF not loaded as full text',async()=>{
 let calls=0;
 const loader=createBookHydrator(async selected=>{calls++;if(calls===1)selected[0].textUnavailable=true;else{selected[0].content='recovered';delete selected[0].textUnavailable;}});
 const book={title:'A',textKey:'id'};
 await loader.hydrate(book);assert.equal(book.textUnavailable,true);
 await loader.hydrate(book);assert.equal(book.content,'recovered');assert.equal(calls,2);
 await loader.hydrate({title:'PDF',pdfKey:'pdf',textKey:'old'});assert.equal(calls,2);
});
