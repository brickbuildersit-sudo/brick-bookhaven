import test from 'node:test';import assert from 'node:assert/strict';
import {createOriginalCatalog} from '../../prototype/original-catalog-r49.mjs';
const wait=()=>new Promise(resolve=>setTimeout(resolve,0));
const payload=new TextEncoder().encode('Texto original sintético.');
const source={id:'new-book',title:'Manual.txt',format:'txt',size:payload.length,modifiedTime:'2026-01-01T00:00:00Z',theme:'Manual',importable:true};
const nav='12345678-1234-abcd-1234-123456789abc';
function attachTyped(host,{network=()=> 'wifi',space=()=>1000000,onPage,onConnect,onStart,onCancel,onDisconnect}){
 let generation=0,sequence=0,mode='normal',blocked=false;const files=new Map();
 const emit=(d)=>catalog.onmessage?.({data:JSON.stringify({nav,sequence:++sequence,event:{message:'QA',generation,...d}})});
 const ack=(ch,r,value)=>ch.onmessage?.({data:JSON.stringify({nav,id:r.id,ok:true,value})});
 const catalog={postMessage(raw){const r=JSON.parse(raw);queueMicrotask(()=>{ack(catalog,r,null);if(r.op==='connect'){++generation;onConnect?.(emit,generation);emit({state:'connecting'});emit({state:'connected'});}if(r.op==='page'){++generation;onPage(r.args[0],r.args[1],emit,generation);}if(r.op==='disconnect'){++generation;onDisconnect?.();emit({state:'disconnected'});}});}};
 const transfer={postMessage(raw){const r=JSON.parse(raw);queueMicrotask(()=>{if(r.op==='constraints')ack(transfer,r,{network:network(),bytes:space()});if(r.op==='start'){++generation;ack(transfer,r,{generation});onStart?.(r.args,emit,generation);}if(r.op==='cancel'){onCancel?.(r.args,generation);ack(transfer,r,null);}});}};
 // Tiny synthetic OPFS mock only; actual disk-backed proof lives in typed-drive-opfs-browser.cjs.
 const dir={async *entries(){for(const [name]of files)yield [name,{kind:'file'}];},async getFileHandle(name){if(!files.has(name))files.set(name,new Blob());return {async createWritable(){let parts=[];return new WritableStream({write(chunk){parts.push(chunk);},close(){files.set(name,new Blob(parts));},abort(){parts=[];}});},async getFile(){return files.get(name);}};},async removeEntry(name){files.delete(name);}};
 const windowChannel={postMessage(raw){const r=JSON.parse(raw);queueMicrotask(()=>{if(r.op==='open')ack(windowChannel,r,{size:mode==='length'?payload.length+1:payload.length,maxWindow:524288,mode:'binary-v1'});else if(r.op==='read'){if(mode==='blocked'){blocked=true;return;}const a=new Uint8Array(64+r.length),d=new DataView(a.buffer);d.setUint32(0,0x42485744);d.setUint8(4,1);d.setUint8(5,1);const hex=x=>Uint8Array.from(x.match(/../g),y=>parseInt(y,16));a.set(hex(nav.replaceAll('-','')),8);a.set(hex(mode==='header'?'b'.repeat(32):r.handle),24);d.setUint32(44,r.id);d.setUint32(48,r.generation);d.setUint32(56,r.offset);d.setUint32(60,r.length);a.set(payload,64);windowChannel.onmessage({data:a.buffer});}else ack(windowChannel,r,null);});}};
 Object.assign(host,{location:{origin:'https://appassets.androidplatform.net',href:'https://appassets.androidplatform.net/prototype/index.html?updateNav='+nav},top:host,setTimeout,clearTimeout,navigator:{storage:{getDirectory:async()=>({getDirectoryHandle:async()=>dir}),estimate:async()=>({quota:1000000,usage:0})}},BookhavenSecureDriveCatalog:catalog,BookhavenSecureDriveTransfer:transfer,BookhavenSecureDriveWindow:windowChannel});
 Object.defineProperty(host,'BookhavenAndroid',{get(){throw Error('legacy global accessed');}});host.fetch=()=>{throw Error('HTTP byte fallback forbidden');};
 return {emit:(d)=>emit(d),next:()=>++generation,mode:v=>mode=v,get blocked(){return blocked;},files};
}
const ready=(d={})=>({state:'importReady',id:source.id,title:source.title,format:'txt',size:payload.length,handle:'a'.repeat(32),...d});
function fixture({legacy=false,network='wifi',space=1000000,hold=false}={}){
 const host=new EventTarget(),calls=[],owned=new Set();let state=network,bytes=space;
 const channel=attachTyped(host,{network:()=>state,space:()=>bytes,onPage(folder,cursor,emit){calls.push(['catalog',folder,cursor]);if(legacy)emit({state:'catalogLegacy',legacyFallback:true,books:[{id:'legacy-pdf',title:'PDF antiguo',theme:''}]});else emit({state:'catalogV2',folder,cursor,folders:[],books:[source],nextCursor:null});},onStart(args,emit){calls.push(args[2]==='legacy-v1'?['legacy-download',args[0]]:['download',...args]);if(!hold&&!legacy)emit(ready());},onCancel(args){calls.push(['cancel',...args]);}});
 
 const library=createOriginalCatalog({alreadyImported:id=>owned.has(id),importBook:async(file,b)=>{assert.equal(await file.text(),'Texto original sintético.');owned.add(b.id);return {};},onImported(){}},host);
 return {host,library,calls,owned,setNetwork:v=>state=v,setSpace:v=>bytes=v,emit:channel.emit,next:channel.next,mode:channel.mode,get blocked(){return channel.blocked},files:channel.files};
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
test('typed binary rejects unauthorized handle, wrong header correlation, exact length and format without committing',async()=>{
 for(const error of ['handle','header','length','version']){
  const f=fixture({hold:true});f.library.startSync();await wait();
  f.mode(error);
  assert.equal(f.library.download([source]),true);
  await wait();f.emit(ready({format:error==='version'?'pdf':'txt',handle:error==='handle'?'https://invalid.example/other':'a'.repeat(32)}));
  await wait();await wait();
  if(error==='handle'){assert.equal(f.library.getState().imported,0,error);assert.equal(f.library.cancel(),true);await wait();assert.equal(f.library.getState().cancelled,1,error);}else assert.equal(f.library.getState().failed,1,error);
  assert.equal(f.owned.size,0,error);
  assert.equal(f.files.size,0,error);
 }
});
test('bounded native binary windows commit exact declared bytes once and remove staging',async()=>{
 const f=fixture({hold:true});f.library.startSync();await wait();

 assert.equal(f.library.download([source]),true);await wait();
 f.emit(ready());
 await wait();await wait();
 assert.equal(f.owned.size,1);assert.equal(f.library.getState().imported,1);assert.equal(f.files.size,0);
});
test('cancel during native read aborts before local commit',async()=>{
 const f=fixture({hold:true});f.library.startSync();await wait();f.mode('blocked');
 assert.equal(f.library.download([source]),true);await wait();
 f.emit(ready());
 await wait();assert.equal(f.library.cancel(),true);await wait();await wait();
 assert.equal(f.blocked,true);assert.equal(f.files.size,0);assert.equal(f.owned.size,0);assert.equal(f.library.getState().cancelled,1);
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
 emit({state:'importReady',generation:2,id:'account-a',format:'txt',handle:'a'.repeat(32)});emit({state:'connected',generation:2});emit({state:'catalogV2',generation:2,folder:'',books:[a],folders:[]});assert.equal(lib.getState().connected,false);assert.deepEqual(lib.getCatalog(),[]);
 account='B';lib.startSync();await wait();await wait();assert.deepEqual(lib.getCatalog().map(x=>x.id),['account-b']);assert.equal(JSON.parse(storage.getItem(CATALOG_KEY))[0].id,'account-b');assert.equal(imports,0);assert.equal(storage.getItem('bookhaven-lab-state'),localRaw);
 host.BookhavenSecureDriveCatalog.onmessage({data:JSON.stringify({nav,sequence:100,event:{state:'disconnected',message:'QA'}})});assert.equal(lib.getState().connected,true,'unversioned event cannot downgrade negotiated generation');host.dispatchEvent(new CustomEvent('bh-original-library',{detail:{state:'disconnected',generation:999}}));assert.equal(lib.getState().connected,true,'raw DOM event cannot alter typed authority');
});

test('disconnect aborts authorized in-flight source before metadata commit, preserves already owned media',async()=>{
 const f=fixture({hold:true});f.library.startSync();await wait();f.mode('blocked');
 assert.equal(f.library.download([source]),true);await wait();f.emit(ready());await wait();
 f.emit({state:'disconnected'});await wait();await wait();assert.equal(f.blocked,true);assert.equal(f.files.size,0);assert.equal(f.owned.size,0);assert.equal(f.library.getState().connected,false);assert.equal(f.library.getState().busy,false);assert.deepEqual(f.library.getCatalog(),[]);
});
