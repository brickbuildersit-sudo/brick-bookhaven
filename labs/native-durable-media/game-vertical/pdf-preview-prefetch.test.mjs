import test from 'node:test';
import assert from 'node:assert/strict';
import {oneUsePdf,acquirePreviewPdf} from './pdf-preview-prefetch.mjs';
const book={pdfKey:'a'};
test('source exactly one use, no other key, no fallback',async()=>{
 const file=new Blob(['synthetic']),lease=oneUsePdf(book,file,()=>true);
 assert.throws(()=>lease.getPdf('b'),/retired/);assert.equal(await lease.getPdf('a'),file);assert.throws(()=>lease.getPdf('a'),/retired/);
});
test('retired/stale preview never returns bytes',()=>{
 let ok=true;const lease=oneUsePdf(book,new Blob(['synthetic']),()=>ok);ok=false;assert.throws(()=>lease.getPdf('a'),/retired/);lease.retire();ok=true;assert.throws(()=>lease.getPdf('a'),/retired/);
});
test('selection changes abort active fetch and discard any late result',async()=>{
 let ok=true,tick,aborted=false,finish;const ac=new AbortController();
 const wait=acquirePreviewPdf(book,{load:(_,signal)=>{signal.addEventListener('abort',()=>aborted=true);return new Promise(r=>finish=r);},valid:()=>ok,signal:ac.signal,frame:f=>{tick=f;return 1;},cancelFrame:()=>{}});
 ok=false;tick();finish('late');assert.equal(await wait,null);assert.equal(aborted,true);
});
test('explicit cancellation before ACK and failure not swallowed',async()=>{
 let finish;const ac=new AbortController(),wait=acquirePreviewPdf(book,{load:()=>new Promise(r=>finish=r),valid:()=>true,signal:ac.signal,frame:()=>1,cancelFrame:()=>{}});
 ac.abort();finish('late');assert.equal(await wait,null);
 await assert.rejects(()=>acquirePreviewPdf(book,{load:async()=>{throw Error('DENIED');},valid:()=>true,signal:new AbortController().signal,frame:()=>1,cancelFrame:()=>{}}),/DENIED/);
});
