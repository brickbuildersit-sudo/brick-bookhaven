import test from 'node:test';import assert from 'node:assert/strict';
import {createOriginalCatalog} from '../../prototype/original-catalog-r49.mjs';
const wait=()=>new Promise(resolve=>setTimeout(resolve,0));
const payload=new TextEncoder().encode('Texto original sintético.');
const source={id:'new-book',title:'Manual.txt',format:'txt',size:payload.length,modifiedTime:'2026-01-01T00:00:00Z',theme:'Manual',importable:true};
function fixture({legacy=false,network='wifi',space=1000000,hold=false}={}){
 const host=new EventTarget(),calls=[],owned=new Set();const emit=detail=>queueMicrotask(()=>host.dispatchEvent(new CustomEvent('bh-original-library',{detail})));
 let state=network,bytes=space;
 host.BookhavenAndroid={
  connectOriginalLibrary(){emit({state:'connected'});},
  refreshOriginalLibraryV2(folder,cursor){calls.push(['catalog',folder,cursor]);if(legacy)emit({state:'catalogLegacy',legacyFallback:true,books:[{id:'legacy-pdf',title:'PDF antiguo'}]});else emit({state:'catalogV2',folder,folders:[],books:[source],nextCursor:null});},
  importOriginalBook(id,format,modifiedTime,size){calls.push(['download',id,format,modifiedTime,size]);if(!hold)emit({state:'importReady',id,format,size,url:'/__native_drive/'+'a'.repeat(32)});},
  importOriginalPdf(id){calls.push(['legacy-download',id]);},
  downloadNetworkState(){return state;},availableDownloadBytes(){return bytes;},
  setOriginalWifiOnly(v){calls.push(['wifi',v]);},cancelOriginalLibraryV2(){calls.push(['cancel']);}
 };
 host.fetch=async()=>new Response(payload,{headers:{'content-type':'text/plain','content-length':String(payload.length)}});
 const library=createOriginalCatalog({alreadyImported:id=>owned.has(id),importBook:async(file,b)=>{assert.equal(await file.text(),'Texto original sintético.');owned.add(b.id);return {};},onImported(){}},host);
 return {host,library,calls,owned,setNetwork:v=>state=v,setSpace:v=>bytes=v,emit};
}
test('metadata-only scan/persistence requires an explicit download and enforces Wi-Fi and space',async()=>{
 const f=fixture({network:'other'});assert.equal(f.library.startSync(),true);await wait();
 assert.equal(f.library.getCatalog().length,1);assert.equal(f.calls.some(c=>c[0]==='download'),false);
 assert.equal(f.library.download([source]),false);f.setNetwork('wifi');f.setSpace(1);assert.equal(f.library.download([source]),false);
 f.setSpace(1000);assert.equal(f.library.download([source]),true);await wait();await wait();
 assert.equal(f.owned.has(source.id),true);assert.equal(f.calls.filter(c=>c[0]==='download').length,1);assert.equal(f.library.download([source]),false);
});
test('native confirmed V2 unavailable falls back explicitly to PDF metadata, never auto downloads',async()=>{
 const f=fixture({legacy:true});f.library.startSync();await wait();
 assert.equal(f.library.getState().version,1);assert.equal(f.library.getCatalog()[0].modifiedTime,'legacy-v1');
 assert.equal(f.calls.some(c=>c[0]==='legacy-download'),false);
 assert.equal(f.library.download(f.library.getCatalog(),{wifiOnly:true}),true);
 assert.deepEqual(f.calls.at(-1),['legacy-download','legacy-pdf']);
});
test('native cancellation clears active V2 operation and rejects a late importReady',async()=>{
 const f=fixture({hold:true});f.library.startSync();await wait();assert.equal(f.library.download([source]),true);assert.equal(f.library.cancel(),true);
 assert.equal(f.library.getState().busy,false);assert.equal(f.calls.some(c=>c[0]==='cancel'),true);
 f.emit({state:'importReady',id:source.id,format:'txt',url:'/__native_drive/'+'a'.repeat(32)});await wait();
 assert.equal(f.owned.size,0);
});
test('native fetch rejects unauthorized token, wrong headers and length without committing',async()=>{
 for(const error of ['url','mime','length','version']){
  const f=fixture({hold:true});f.library.startSync();await wait();
  let fetches=0;f.host.fetch=async()=>{fetches++;return new Response(payload,{headers:{'content-type':error==='mime'?'application/pdf':'text/plain','content-length':String(error==='length'?payload.length+1:payload.length)}});};
  assert.equal(f.library.download([source]),true);
  f.emit({state:'importReady',id:source.id,format:error==='version'?'pdf':'txt',url:error==='url'?'https://invalid.example/other':'/__native_drive/'+'a'.repeat(32)});
  await wait();await wait();
  assert.equal(f.library.getState().failed,1,error);
  assert.equal(f.owned.size,0,error);
  if(error==='url'||error==='version')assert.equal(fetches,0,error);
 }
});
test('bounded native stream without content-length commits exactly once',async()=>{
 const f=fixture({hold:true});f.library.startSync();await wait();
 f.host.fetch=async()=>new Response(new ReadableStream({start(c){c.enqueue(payload.slice(0,4));c.enqueue(payload.slice(4));c.close();}}),{headers:{'content-type':'text/plain'}});
 assert.equal(f.library.download([source]),true);
 f.emit({state:'importReady',id:source.id,format:'txt',url:'/__native_drive/'+'a'.repeat(32)});
 await wait();await wait();
 assert.equal(f.owned.size,1);assert.equal(f.library.getState().imported,1);
});
test('cancel during native read aborts before local commit',async()=>{
 const f=fixture({hold:true});f.library.startSync();await wait();let aborted=false;
 f.host.fetch=async(_url,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(Error('aborted'));},{once:true}));
 assert.equal(f.library.download([source]),true);
 f.emit({state:'importReady',id:source.id,format:'txt',url:'/__native_drive/'+'a'.repeat(32)});
 await wait();assert.equal(f.library.cancel(),true);await wait();await wait();
 assert.equal(aborted,true);assert.equal(f.owned.size,0);assert.equal(f.library.getState().cancelled,1);
});

test('confirmed disconnect clears remote cache and cancels A, stale generation cannot enter B; local records unchanged',async()=>{
 const {clearRemoteLibraryCache,CATALOG_KEY,PENDING_DRIVE_KEY,catalogSnapshot}=await import('../../prototype/library-catalog-r49.mjs');
 const localRaw=JSON.stringify({books:[{title:'Synthetic already downloaded local',textKey:'synthetic-local-key'}]});
 const values=new Map([['bookhaven-lab-state',localRaw]]),storage={getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const host=new EventTarget(),emit=detail=>host.dispatchEvent(new CustomEvent('bh-original-library',{detail}));let account='A',generation=0,imports=0;
 const a={...source,id:'account-a',title:'Synthetic A'},b={...source,id:'account-b',title:'Synthetic B'};
 host.BookhavenAndroid={connectOriginalLibraryV2(){const g=++generation;queueMicrotask(()=>{emit({state:'connecting',generation:g});emit({state:'connected',generation:g});});},refreshOriginalLibraryV2(folder){const g=++generation;queueMicrotask(()=>{if(account==='B')emit({state:'catalogV2',generation:2,folder:'',books:[a],folders:[],nextCursor:null});emit({state:'catalogV2',generation:g,folder,books:[account==='A'?a:b],folders:[],nextCursor:null});});},importOriginalBook(){},cancelOriginalLibraryV2(){},setOriginalWifiOnly(){},downloadNetworkState(){return 'wifi';},availableDownloadBytes(){return 10000;}};
 const lib=createOriginalCatalog({alreadyImported:()=>false,importBook:async()=>{imports++;},onCatalogComplete:entries=>catalogSnapshot(storage,entries),onRemoteSessionCleared:()=>clearRemoteLibraryCache(storage)},host);
 lib.startSync();await wait();await wait();assert.deepEqual(lib.getCatalog().map(x=>x.id),['account-a']);storage.setItem(PENDING_DRIVE_KEY,JSON.stringify(['account-a']));assert.equal(lib.download([a]),true);assert.equal(lib.getState().busy,true);
 emit({state:'disconnected',generation:++generation});assert.equal(lib.getState().connected,false);assert.equal(lib.getState().busy,false);assert.equal(lib.getState().cancelled,1);assert.deepEqual(lib.getCatalog(),[]);assert.equal(storage.getItem(CATALOG_KEY),null);assert.equal(storage.getItem(PENDING_DRIVE_KEY),null);assert.equal(storage.getItem('bookhaven-lab-state'),localRaw);
 emit({state:'importReady',generation:2,id:'account-a',format:'txt',url:'/__native_drive/'+'a'.repeat(32)});emit({state:'connected',generation:2});emit({state:'catalogV2',generation:2,folder:'',books:[a],folders:[]});assert.equal(lib.getState().connected,false);assert.deepEqual(lib.getCatalog(),[]);
 account='B';lib.startSync();await wait();await wait();assert.deepEqual(lib.getCatalog().map(x=>x.id),['account-b']);assert.equal(JSON.parse(storage.getItem(CATALOG_KEY))[0].id,'account-b');assert.equal(imports,0);assert.equal(storage.getItem('bookhaven-lab-state'),localRaw);
 emit({state:'disconnected'});assert.equal(lib.getState().connected,true,'unversioned event cannot downgrade negotiated generation');
});

test('disconnect aborts authorized in-flight source before metadata commit, preserves already owned media',async()=>{
 const f=fixture({hold:true});f.library.startSync();await wait();let aborted=false;
 f.host.fetch=async(_url,{signal})=>new Promise((_resolve,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(Error('aborted'));},{once:true}));
 assert.equal(f.library.download([source]),true);f.emit({state:'importReady',id:source.id,format:'txt',url:'/__native_drive/'+'a'.repeat(32)});await wait();
 f.emit({state:'disconnected'});await wait();await wait();assert.equal(aborted,true);assert.equal(f.owned.size,0);assert.equal(f.library.getState().connected,false);assert.equal(f.library.getState().busy,false);assert.deepEqual(f.library.getCatalog(),[]);
});
