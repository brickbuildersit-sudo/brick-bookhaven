import test from 'node:test';import assert from 'node:assert/strict';
import {createOriginalLibrary} from '../../prototype/original-library.mjs';
const bytes=Buffer.from('%PDF-1.4\nsynthetic test\n');
const waitFor=async fn=>{const start=Date.now();while(!fn()){if(Date.now()-start>5000)throw Error('timeout');await new Promise(r=>setTimeout(r,5));}};
function fixture({existing=[],count=19,bad=[],manualAuth=false,disconnectAt=null}={}){
  const host=new EventTarget(),records=new Set(existing),requests=[],calls=[],results=[],states=[],tokens=new Map();
  const catalog=Array.from({length:count},(_,i)=>({id:'book-'+(i+1),title:'Manual '+(i+1)}));
  // Malformed/repeated metadata must never enqueue extra downloads.
  const books=[...catalog,catalog[0],{id:'invalid/path',title:'No válido'},{id:'empty-title',title:''}];
  const emit=(state,rest={})=>host.dispatchEvent(new CustomEvent('bh-original-library',{detail:{state,...rest}}));
  const auth=()=>{emit('connected');emit('catalog',{books});};
  host.BookhavenAndroid={
    connectOriginalLibrary(){calls.push('auth');if(!manualAuth)queueMicrotask(auth);},
    refreshOriginalLibrary(){calls.push('refresh');queueMicrotask(()=>emit('catalog',{books}));},
    disconnectOriginalLibrary(){calls.push('disconnect');queueMicrotask(()=>emit('disconnected'));},
    importOriginalPdf(id){requests.push(id);if(id===disconnectAt){queueMicrotask(()=>emit('disconnected',{message:'Sesión vencida'}));return;}
      const url='/__native_drive/'+requests.length.toString(16).padStart(32,'0');
      tokens.set(url,bad.includes(id)?Buffer.from('not a PDF'):bytes);
      queueMicrotask(()=>emit('importReady',{id,url,title:catalog.find(b=>b.id===id)?.title}));
    }
  };
  host.fetch=async url=>{assert.ok(tokens.has(url));const b=tokens.get(url);tokens.delete(url);return new Response(b,{headers:{'content-type':'application/pdf','content-length':String(b.length)}});};
  let f=null;
  const library=createOriginalLibrary({alreadyImported:id=>records.has(id),importPdf:async(file,{id,title})=>{
    assert.equal(file.type,'application/pdf');assert.equal(await file.slice(0,5).text(),'%PDF-');records.add(id);return {driveId:id,title};},
    onImported:(record)=>f?.(record),onBatchComplete:r=>results.push(r),onStateChange:s=>states.push(s)},host);
  return {library,host,emit,auth,records,requests,calls,results,states,books,onImport(fn){f=fn;}};
}
test('explicit sync imports all 19 unique entries, excludes two previous and counts failed file without retry',async()=>{
 const f=fixture({existing:['book-1','book-2'],bad:['book-9']});const L=f.library;
 assert.equal(L.getState().busy,false);assert.deepEqual(f.calls,[]);
 f.emit('catalog',{books:f.books}); // no user action means no downloads
 await new Promise(r=>setTimeout(r,10));assert.deepEqual(f.requests,[]);
 assert.equal(L.startSync(),true);assert.equal(L.startSync(),false);
 await waitFor(()=>f.results.length===1);
 const s=L.getState();assert.equal(s.total,17);assert.equal(s.done,17);assert.equal(s.imported,16);assert.equal(s.failed,1);
 assert.equal(f.records.size,18);assert.equal(f.requests.length,17);assert.equal(f.requests.filter(x=>x==='book-9').length,1);
 // Another deliberate sync retries the sole missing book, never silently.
 assert.equal(L.startSync(),true);await waitFor(()=>f.results.length===2);assert.equal(f.requests.length,18);assert.equal(L.getState().total,1);
});
test('pause is graceful at book boundary, later explicit resume, cancel leaves remainder unattempted',async()=>{
 const f=fixture(),L=f.library;f.onImport(({driveId})=>{if(driveId==='book-2')assert.equal(L.pause(),true);if(driveId==='book-4')assert.equal(L.cancel(),true);});
 assert.equal(L.startSync(),true);await waitFor(()=>L.getState().paused);
 assert.equal(L.getState().done,2);assert.equal(f.requests.length,2);assert.equal(L.startSync(),false);
 await new Promise(r=>setTimeout(r,20));assert.equal(f.requests.length,2);
 assert.equal(L.resume(),true);assert.equal(L.resume(),false);
 await waitFor(()=>f.results.length===1);const s=L.getState();assert.equal(s.done,4);assert.equal(s.imported,4);assert.equal(s.cancelled,15);assert.equal(s.busy,false);assert.equal(f.records.size,4);assert.equal(f.requests.length,4);
 // Sync again imports only the 15 still missing.
 f.onImport(null);assert.equal(L.startSync(),true);await waitFor(()=>f.results.length===2);
 assert.equal(f.records.size,19);assert.equal(f.requests.length,19);assert.equal(L.getState().total,15);assert.equal(L.getState().done,15);
 // Explicit refresh after completion can be a zero-new-items no-op.
 assert.equal(L.startSync(),true);await waitFor(()=>f.results.length===3);assert.equal(L.getState().total,0);assert.equal(f.requests.length,19);
});
test('auth dismissal and cancellation do not enqueue, even when late catalog arrives',async()=>{
 const f=fixture({manualAuth:true}),L=f.library;
 assert.equal(L.startSync(),true);
 f.emit('error',{message:'Conexión cancelada; no se envió la clave.'});
 assert.equal(L.getState().busy,false);f.auth();assert.equal(f.requests.length,0);
 const g=fixture({manualAuth:true}),M=g.library;M.startSync();M.cancel();g.auth();
 await waitFor(()=>g.results.length===1);assert.equal(g.requests.length,0);assert.equal(M.getState().cancelled,19);
});
test('session loss stops future work and preserves the successful import',async()=>{
 const f=fixture({disconnectAt:'book-2'}),L=f.library;L.startSync();
 await waitFor(()=>f.results.length===1);const s=L.getState();assert.equal(s.connected,false);assert.equal(s.done,2);assert.equal(s.imported,1);assert.equal(s.failed,1);assert.equal(s.cancelled,17);assert.equal(f.records.size,1);assert.equal(f.requests.length,2);assert.ok(f.results[0].interrupted);
});
test('resume before current-book boundary rescinds pending pause without parallel download',async()=>{
 const f=fixture({count:3}),L=f.library;f.onImport(({driveId})=>{if(driveId==='book-1'){assert.equal(L.pause(),true);assert.equal(L.resume(),true);}});
 L.startSync();await waitFor(()=>f.results.length===1);
 assert.equal(f.requests.length,3);assert.equal(L.getState().imported,3);assert.equal(L.getState().paused,false);
});
