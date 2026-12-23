import {test} from 'node:test';
import assert from 'node:assert/strict';
import {coverPage,createCoverQueue,COVER_LIMITS} from '../../prototype/book-covers.mjs';
test('front and rear select actual PDF boundary pages, never fabricated art',()=>{
 assert.equal(coverPage(18),1);assert.equal(coverPage(18,true),18);assert.equal(coverPage(1,true),1);
 assert.equal(coverPage(0,true),null);assert.equal(coverPage(Infinity),null);
});
test('queue deduplicates, serializes rendering, evicts least recently used',async()=>{
 let called=0,running=0,peak=0;
 const preview=createCoverQueue(async()=>{called++;peak=Math.max(peak,++running);await Promise.resolve();running--;return new Blob(['pic']);},{limits:{...COVER_LIMITS,entries:2,bytes:6}});
 await Promise.all([preview('a'),preview('a'),preview('b')]);assert.equal(called,2);assert.equal(peak,1);
 await preview('a');await preview('c');await preview('b');assert.equal(called,4);
});
test('rejects excess outputs and bounds the queue',async()=>{
 const preview=createCoverQueue(async()=>new Blob(['too-big']),{limits:{...COVER_LIMITS,entryBytes:2,queued:1}});
 const [a,b]=await Promise.all([preview('a'),preview('b')]);assert.equal(a,null);assert.equal(b,null);
});

import {readDrivePreview,DRIVE_PREVIEW_LIMIT} from '../../prototype/drive-cover-preview.mjs';
test('Drive preview accepts only opaque single-use local URLs and bounded PDFs',async()=>{
 const valid='/__native_drive/'+'a'.repeat(32);
 await assert.rejects(readDrivePreview('https://example.invalid/private.pdf',()=>assert.fail('external request')),/Invalid preview path/);
 await assert.rejects(readDrivePreview(valid,async()=>new Response(new Uint8Array(DRIVE_PREVIEW_LIMIT+1),{headers:{'Content-Type':'application/pdf'}})),/Preview too large/);
 const pdf=await readDrivePreview(valid,async (url,init)=>{
   assert.equal(url,valid);assert.equal(init.credentials,'omit');assert.equal(init.redirect,'error');
   return new Response('%PDF-1.7',{headers:{'Content-Type':'application/pdf'}});
 });
 assert.equal(await pdf.text(),'%PDF-1.7');
});
