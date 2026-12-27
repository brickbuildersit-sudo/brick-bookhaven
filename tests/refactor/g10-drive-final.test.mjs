import test from 'node:test';import assert from 'node:assert/strict';
import {createDriveV2} from '../../backend/drive-v2.mjs';
import {createOriginalLibrary} from '../../prototype/original-library.mjs';
const version='2026-12-26T12:00:00Z';
test('catalog malformed provider pages and repeated cursor fail closed; no read or scope escape',async()=>{
 let mode='oversize',reads=0,lists=0,auth=true;const entry={id:'file-x',name:'a.pdf',mimeType:'application/pdf',size:10,modifiedTime:version};
 const provider={within:async(s,id,{folder})=>s.key==='scope-synthetic'&&id==='root'&&folder,list:async()=>{lists++;return mode==='oversize'?{entries:Array(51).fill(entry)}:mode==='malformed'?{entries:null}:{entries:[entry],nextPageToken:'next'};},readRange:async()=>{reads++;throw Error('unexpected')}};
 const h=await createDriveV2({authorize:()=>auth?{key:'scope-synthetic',root:'root'}:null,provider,secret:new Uint8Array(32).fill(21)});
 const call=(suffix,method='GET')=>h(new Request('https://synthetic.invalid/__bookhaven/'+suffix,{method}));
 auth=false;assert.equal((await call('v2/catalog')).status,401);assert.equal(lists,0);
 auth=true;assert.equal((await call('v2/catalog','POST')).status,405);assert.equal(lists,0);
 assert.equal((await call('v2/catalog')).status,502);mode='malformed';assert.equal((await call('v2/catalog')).status,502);
 mode='valid';const r=await call('v2/catalog');assert.equal(r.status,200);const c=await r.json();assert.equal(c.books.length,1);assert.equal(c.books[0].title,'a.pdf');assert.ok(c.nextCursor);
 assert.equal((await call('v2/catalog?cursor='+c.nextCursor)).status,502);assert.equal(reads,0);
});
test('legacy local token validates MIME, length and PDF magic before commit; one correct file imports',async()=>{
 const host=new EventTarget(),ids=['bad-token','bad-mime','bad-length','bad-magic','ok-pdf'],committed=new Set(),attempted=[],calls=[],done=[];
 const emit=(state,rest={})=>host.dispatchEvent(new CustomEvent('bh-original-library',{detail:{state,...rest}}));
 const bytes=new TextEncoder().encode('%PDF-1.7\nsynthetic');
 host.BookhavenAndroid={connectOriginalLibrary(){queueMicrotask(()=>{emit('connected');emit('catalog',{books:ids.map(id=>({id,title:id}))});});},refreshOriginalLibrary(){},disconnectOriginalLibrary(){},importOriginalPdf(id){attempted.push(id);const url=id==='bad-token'?'https://synthetic.invalid/forbidden': '/__native_drive/'+String(ids.indexOf(id)).padStart(32,'0');queueMicrotask(()=>emit('importReady',{id,url}));}};
 host.fetch=async(url,opts)=>{calls.push(url);assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');const id=ids[Number(url.at(-1))];return new Response(id==='bad-magic'?'not pdf':bytes,{headers:{'Content-Type':id==='bad-mime'?'text/html':'application/pdf','Content-Length':String(id==='bad-length'?bytes.length+1:id==='bad-magic'?7:bytes.length)}});};
 const L=createOriginalLibrary({alreadyImported:id=>committed.has(id),importPdf:async(file,{id})=>{assert.equal(await file.slice(0,5).text(),'%PDF-');committed.add(id);return {}},onBatchComplete:r=>done.push(r)},host);
 assert.equal(L.startSync(),true);const end=Date.now()+2000;while(!done.length){if(Date.now()>end)throw Error('timeout');await new Promise(r=>setTimeout(r,5));}
 assert.deepEqual(attempted,ids);assert.equal(calls.length,4);assert.deepEqual([...committed],['ok-pdf']);assert.equal(L.getState().failed,4);assert.equal(L.getState().done,5);assert.equal(L.getState().imported,1);
});
