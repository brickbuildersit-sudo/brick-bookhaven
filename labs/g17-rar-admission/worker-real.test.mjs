import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {resolve} from 'node:path';import {createHash} from 'node:crypto';import {Worker as Thread} from 'node:worker_threads';
import {pathToFileURL} from 'node:url';
const stage=resolve(process.env.BOOKHAVEN_RAR_STAGE||'.'),load=name=>import(pathToFileURL(resolve(stage,'prototype',name)));
const {readRarEntries}=await load('rar-reader-r49.mjs'),{validRarSignature}=await load('rar-signature.mjs'),{decodeComic}=await load('comic-library.mjs');
const fixtures=process.env.BOOKHAVEN_RAR_FIXTURES,wasmFile=process.env.BOOKHAVEN_RAR_WASM;
if(!fixtures||!wasmFile)throw Error('Explicit synthetic fixtures and verified public WASM are required');
const sha=b=>createHash('sha256').update(b).digest('hex');const wasm=readFileSync(wasmFile);const expected=process.env.BOOKHAVEN_RAR_STAGE?'efda416e35a3238698188806879ea22fb9978d28bdd5d712804a34abb8272ab8':'32a805935a2034b8c5be67eea61349c2861669b3a5ec803e710578bc660ada66';assert.equal(sha(wasm),expected);
const workerPath=resolve(stage,'prototype/rar-worker-r49.js'),manifest=JSON.parse(readFileSync(resolve(fixtures,'manifest.json')));
const runWorker=code=>new Thread(`const {parentPort,workerData}=require('node:worker_threads');global.self=globalThis;let instantiated=0;const original=WebAssembly.instantiate;WebAssembly.instantiate=(...a)=>{instantiated++;return original(...a)};global.postMessage=(value,transfer)=>parentPort.postMessage({value,instantiated},transfer);require(workerData.path);parentPort.on('message',data=>self.onmessage({data}));`,{eval:true,workerData:{path:workerPath}});
let fetchCount=0,workerCount=0,instantiations=0;
const originalFetch=global.fetch,OriginalWorker=global.Worker;
class BrowserWorkerAdapter{
 constructor(url){assert.equal(url.pathname,workerPath);this.w=runWorker();workerCount++;this.w.on('message',m=>{instantiations+=m.instantiated;this.onmessage?.({data:m.value});});this.w.on('error',e=>this.onerror?.(e));}
 postMessage(d,t){this.w.postMessage(d,t);}terminate(){void this.w.terminate();}
}
const goodBytes=name=>new Uint8Array(readFileSync(resolve(fixtures,name)));
async function direct(payload){const w=runWorker();try{return await new Promise((ok,no)=>{const t=setTimeout(()=>no(Error('timeout')),10000);w.once('message',m=>{clearTimeout(t);ok(m);});w.once('error',e=>{clearTimeout(t);no(e);});w.postMessage(payload);});}finally{await w.terminate();}}
const buffer=bytes=>Uint8Array.from(bytes).buffer;
const invalid=[[0x52,0x61,0x72,0x21,0,0,0,0],[0x52,0x61,0x72,0x21,0x1a,0x07,2,0],[0x52,0x61,0x72,0x21,0x1a,0x07,1,1],[0x52,0x61,0x72,0x21,0x1a,0x07,1],[0x50,0x4b,3,4,0,0,0,0]];
test('real existing WASM worker lists/extracts actual RAR4 and RAR5; corrupt prefix denied at three admission layers',async()=>{
 global.fetch=async url=>{assert(url.pathname.endsWith('/prototype/vendor/libarchive-r49/bsdtar-core.wasm'));fetchCount++;return new Response(wasm);};global.Worker=BrowserWorkerAdapter;
 try{
  for(const bytes of invalid){assert(!validRarSignature(Uint8Array.from(bytes)));await assert.rejects(readRarEntries(Uint8Array.from(bytes)),/RAR inválido/);let whole=0;const fake={name:'wrong.cbr',size:99,slice(){return new Blob([Uint8Array.from(bytes)]);},arrayBuffer(){whole++;throw Error('Whole copy');}};await assert.rejects(decodeComic(fake),/CBZ\/CBR inválido|extensión/);assert.equal(whole,0);const result=await direct({mode:'list',bytes:buffer(bytes),wasm:buffer(wasm),entries:[]});assert.match(result.value.error,/Firma RAR inválida/);assert.equal(result.instantiated,0);}
  assert.equal(fetchCount,0);assert.equal(workerCount,0);
  for(const name of ['small4.cbr','small5.cbr']){const row=manifest.find(r=>r.name===name),input=goodBytes(name);assert(validRarSignature(input));assert.equal(sha(input),row.hash);const files=await readRarEntries(input);for(const page of row.pages)assert.equal(sha(files.get(page.name)),page.hash);console.log('PASS actual pinned WASM',name,'exact extracted page bytes');}
  assert.equal(workerCount,4);assert.equal(instantiations,4);
  for(const name of ['bad-path.cbr','bad-dupe.cbr'])await assert.rejects(readRarEntries(goodBytes(name)));
  for(const payload of [{mode:'weird',entries:[]},{mode:'list',entries:[{name:'a.png',size:1}]},{mode:'extract',entries:[{name:'../bad.png',size:1}]},{mode:'extract',entries:[{name:'x.png',size:1},{name:'x.png',size:1}]}]){const result=await direct({...payload,bytes:buffer(goodBytes('small4.cbr')),wasm:buffer(wasm)});assert(result.value.error);assert.equal(result.instantiated,0);}
  console.log('PASS invalid signatures rejected before whole-file copy, fetch, worker instantiation; hostile archive and direct malformed commands denied.');
 }finally{global.fetch=originalFetch;global.Worker=OriginalWorker;}
});
