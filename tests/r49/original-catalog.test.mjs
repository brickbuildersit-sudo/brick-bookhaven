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
