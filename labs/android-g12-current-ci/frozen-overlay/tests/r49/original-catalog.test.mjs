import test from 'node:test';import assert from 'node:assert/strict';
import {createOriginalCatalog} from '../../prototype/original-catalog-r49.mjs';
const wait=()=>new Promise(resolve=>setTimeout(resolve,0));
const payload=new TextEncoder().encode('Texto original sintético.');
const source={id:'new-book',title:'Manual.txt',format:'txt',size:payload.length,modifiedTime:'2026-01-01T00:00:00Z',theme:'Manual',importable:true};
const nav='12345678-1234-abcd-1234-123456789abc';
function attachTyped(host,{network=()=> 'wifi',space=()=>1000000,onPage,onConnect,onStart,onCancel,onDisconnect}){
 let generation=0,sequence=0;
 const emit=(d)=>catalog.onmessage?.({data:JSON.stringify({nav,sequence:++sequence,event:{message:'QA',generation,...d}})});
 const ack=(ch,r,value)=>ch.onmessage?.({data:JSON.stringify({nav,id:r.id,ok:true,value})});
 const catalog={postMessage(raw){const r=JSON.parse(raw);queueMicrotask(()=>{ack(catalog,r,null);if(r.op==='connect'){++generation;onConnect?.(emit,generation);emit({state:'connecting'});emit({state:'connected'});}if(r.op==='page'){++generation;onPage(r.args[0],r.args[1],emit,generation);}if(r.op==='disconnect'){++generation;onDisconnect?.();emit({state:'disconnected'});}});}};
 const transfer={postMessage(raw){const r=JSON.parse(raw);queueMicrotask(()=>{if(r.op==='constraints')ack(transfer,r,{network:network(),bytes:space()});if(r.op==='start'){++generation;ack(transfer,r,{generation});onStart?.(r.args,emit,generation);}if(r.op==='cancel'){onCancel?.(r.args,generation);ack(transfer,r,null);}});}};
 Object.assign(host,{location:{origin:'https://appassets.androidplatform.net',href:'https://appassets.androidplatform.net/prototype/index.html?updateNav='+nav},top:host,setTimeout,clearTimeout,BookhavenSecureDriveCatalog:catalog,BookhavenSecureDriveTransfer:transfer});
 Object.defineProperty(host,'BookhavenAndroid',{get(){throw Error('legacy global accessed');}});
 return {emit:(d)=>emit(d),next:()=>++generation};
}
const ready=(d={})=>({state:'importReady',id:source.id,title:source.title,format:'txt',size:payload.length,url:'/__native_drive/'+'a'.repeat(32),...d});
function fixture({legacy=false,network='wifi',space=1000000,hold=false}={}){
 const host=new EventTarget(),calls=[],owned=new Set();let state=network,bytes=space;
 const channel=attachTyped(host,{network:()=>state,space:()=>bytes,onPage(folder,cursor,emit){calls.push(['catalog',folder,cursor]);if(legacy)emit({state:'catalogLegacy',legacyFallback:true,books:[{id:'legacy-pdf',title:'PDF antiguo',theme:''}]});else emit({state:'catalogV2',folder,cursor,folders:[],books:[source],nextCursor:null});},onStart(args,emit){calls.push(args[2]==='legacy-v1'?['legacy-download',args[0]]:['download',...args]);if(!hold&&!legacy)emit(ready());},onCancel(args){calls.push(['cancel',...args]);}});
 host.fetch=async()=>new Response(payload,{headers:{'content-type':'text/plain','content-length':String(payload.length)}});
 const library=createOriginalCatalog({alreadyImported:id=>owned.has(id),importBook:async(file,b)=>{assert.equal(await file.text(),'Texto original sintético.');owned.add(b.id);return {};},onImported(){}},host);
 return {host,library,calls,owned,setNetwork:v=>state=v,setSpace:v=>bytes=v,emit:channel.emit,next:channel.next};
}
test('metadata-only scan/persistence requires an explicit download and enforces Wi-Fi and space',async()=>{
 const f=fixture({network:'other'});assert.equal(f.library.startSync(),true);await wait();
 assert.equal(f.library.getCatalog().length,1);assert.equal(f.calls.some(c=>c[0]==='download'),false);
 assert.equal(f.library.download([source]),false);f.setNetwork('wifi');f.setSpace(1);await f.library.refreshConstraints();assert.equal(f.library.download([source]),false);
 f.setSpace(1000);await f.library.refreshConstraints();assert.equal(f.library.download([source]),true);await wait();await wait();
 assert.equal(f.owned.has(source.id),true);assert.equal(f.calls.filter(c=>c[0]==='download').length,1);assert.equal(f.library.download([source]),false);
});
test('native confirmed V2 unavailable falls back explicitly to PDF metadata, never auto downloads',async()=>{
 const f=fixture({legacy:true});f.library.startSync();await wait();
 assert.equal(f.library.getState().version,1);assert.equal(f.library.getCatalog()[0].modifiedTime,'legacy-v1');
 assert.equal(f.calls.some(c=>c[0]==='legacy-download'),false);
 assert.equal(f.library.download(f.library.getCatalog(),{wifiOnly:true}),true);
 await wait();assert.deepEqual(f.calls.at(-1),['legacy-download','legacy-pdf']);f.library.cancel();await wait();
});
test('native cancellation clears active V2 operation and rejects a late importReady',async()=>{
 const f=fixture({hold:true});f.library.startSync();await wait();assert.equal(f.library.download([source]),true);await wait();assert.equal(f.library.cancel(),true);await wait();
 assert.equal(f.library.getState().busy,false);assert.equal(f.calls.some(c=>c[0]==='cancel'),true);
 f.emit(ready());await wait();
 assert.equal(f.owned.size,0);
});
test('native fetch rejects unauthorized token, wrong headers and length without committing',async()=>{
 for(const error of ['url','mime','length','version']){
  const f=fixture({hold:true});f.library.startSync();await wait();
  let fetches=0;f.host.fetch=async()=>{fetches++;return new Response(payload,{headers:{'content-type':error==='mime'?'application/pdf':'text/plain','content-length':String(error==='length'?payload.length+1:payload.length)}});};
  assert.equal(f.library.download([source]),true);
  await wait();f.emit(ready({format:error==='version'?'pdf':'txt',url:error==='url'?'https://invalid.example/other':'/__native_drive/'+'a'.repeat(32)}));
  await wait();await wait();
  if(error==='url'){assert.equal(f.library.getState().imported,0,error);assert.equal(f.library.cancel(),true);await wait();assert.equal(f.library.getState().cancelled,1,error);}else assert.equal(f.library.getState().failed,1,error);
  assert.equal(f.owned.size,0,error);
  if(error==='url'||error==='version')assert.equal(fetches,0,error);
 }
});
test('bounded native stream without content-length commits exactly once',async()=>{
 const f=fixture({hold:true});f.library.startSync();await wait();
 f.host.fetch=async()=>new Response(new ReadableStream({start(c){c.enqueue(payload.slice(0,4));c.enqueue(payload.slice(4));c.close();}}),{headers:{'content-type':'text/plain'}});
 assert.equal(f.library.download([source]),true);await wait();
 f.emit(ready());
 await wait();await wait();
 assert.equal(f.owned.size,1);assert.equal(f.library.getState().imported,1);
});
test('cancel during native read aborts before local commit',async()=>{
 const f=fixture({hold:true});f.library.startSync();await wait();let aborted=false;
 f.host.fetch=async(_url,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(Error('aborted'));},{once:true}));
 assert.equal(f.library.download([source]),true);await wait();
 f.emit(ready());
 await wait();assert.equal(f.library.cancel(),true);await wait();await wait();
 assert.equal(aborted,true);assert.equal(f.owned.size,0);assert.equal(f.library.getState().cancelled,1);
});

test('confirmed disconnect clears remote cache and cancels A, stale generation cannot enter B; local records unchanged',async()=>{
 const {clearRemoteLibraryCache,CATALOG_KEY,PENDING_DRIVE_KEY,catalogSnapshot}=await import('../../prototype/library-catalog-r49.mjs');
 const localRaw=JSON.stringify({books:[{title:'Synthetic already downloaded local',textKey:'synthetic-local-key'}]});
 const values=new Map([['bookhaven-lab-state',localRaw]]),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const host=new EventTarget();let account='A',imports=0;
 const a={...source,id:'account-a',title:'Synthetic A'},b={...source,id:'account-b',title:'Synthetic B'};
 const channel=attachTyped(host,{onPage(folder,cursor,emit){if(account==='B')emit({state:'catalogV2',generation:2,folder:'',cursor:'',books:[a],folders:[],nextCursor:null});emit({state:'catalogV2',folder,cursor,books:[account==='A'?a:b],folders:[],nextCursor:null});}}),emit=channel.emit;
 const lib=createOriginalCatalog({alreadyImported:()=>false,importBook:async()=>{imports++;},onCatalogComplete:entries=>catalogSnapshot(storage,entries),onRemoteSessionCleared:()=>clearRemoteLibraryCache(storage)},host);
 lib.startSync();await wait();await wait();assert.deepEqual(lib.getCatalog().map(x=>x.id),['account-a']);storage.setItem(PENDING_DRIVE_KEY,JSON.stringify(['account-a']));assert.equal(lib.download([a]),true);assert.equal(lib.getState().busy,true);
 emit({state:'disconnected',generation:channel.next()});await wait();assert.equal(lib.getState().connected,false);assert.equal(lib.getState().busy,false);assert.equal(lib.getState().cancelled,1);assert.deepEqual(lib.getCatalog(),[]);assert.equal(storage.getItem(CATALOG_KEY),null);assert.equal(storage.getItem(PENDING_DRIVE_KEY),null);assert.equal(storage.getItem('bookhaven-lab-state'),localRaw);
 emit({state:'importReady',generation:2,id:'account-a',format:'txt',url:'/__native_drive/'+'a'.repeat(32)});emit({state:'connected',generation:2});emit({state:'catalogV2',generation:2,folder:'',books:[a],folders:[]});assert.equal(lib.getState().connected,false);assert.deepEqual(lib.getCatalog(),[]);
 account='B';lib.startSync();await wait();await wait();assert.deepEqual(lib.getCatalog().map(x=>x.id),['account-b']);assert.equal(JSON.parse(storage.getItem(CATALOG_KEY))[0].id,'account-b');assert.equal(imports,0);assert.equal(storage.getItem('bookhaven-lab-state'),localRaw);
 host.BookhavenSecureDriveCatalog.onmessage({data:JSON.stringify({nav,sequence:100,event:{state:'disconnected',message:'QA'}})});assert.equal(lib.getState().connected,true,'unversioned event cannot downgrade negotiated generation');host.dispatchEvent(new CustomEvent('bh-original-library',{detail:{state:'disconnected',generation:999}}));assert.equal(lib.getState().connected,true,'raw DOM event cannot alter typed authority');
});

test('disconnect aborts authorized in-flight source before metadata commit, preserves already owned media',async()=>{
 const f=fixture({hold:true});f.library.startSync();await wait();let aborted=false;
 f.host.fetch=async(_url,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(Error('aborted'));},{once:true}));
 assert.equal(f.library.download([source]),true);await wait();f.emit(ready());await wait();
 f.emit({state:'disconnected'});await wait();await wait();assert.equal(aborted,true);assert.equal(f.owned.size,0);assert.equal(f.library.getState().connected,false);assert.equal(f.library.getState().busy,false);assert.deepEqual(f.library.getCatalog(),[]);
});
