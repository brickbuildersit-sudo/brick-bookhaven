// Host-only control flow oracle. No claim of Android network/SQLite runtime.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('./range-seal.mjs',import.meta.url),'utf8');
const safe=source.slice(source.indexOf("let bootStep="),source.indexOf('function emit('));
const functions=source.slice(source.indexOf('async function verifyRangeDenials'),source.indexOf('function base64('));
async function test({responses=[404,404,404,404],delta={bytes:0,requests:0},positive=32768,nullHeader=false}={}){
 const events=[],requests=[];let reads=0;
 const file={arrayBuffer(){throw Error('NO_FULL_FILE_BLOB')},slice(begin,end){
  if(end===67108864)throw Error('RANGE_REQUEST_BOUND');
  return {async arrayBuffer(){if(end===1)throw Error('RANGE_CANCELLED');const a=new Uint8Array(positive);if(!nullHeader)a.set(new TextEncoder().encode('%PDF-'));return a.buffer;}}
 }};
 const ctx=vm.createContext({nav:'lab',SIZE:67108864,file,AbortController,TextDecoder,Uint8Array,
  rpc:async()=>reads++?delta:{bytes:0,requests:0},fetch:async(url,options)=>{requests.push([url,options.headers.Range]);const r=responses[requests.length-1];if(r==='TypeError')throw new TypeError('Failed to fetch');if(r==='AbortError')throw Object.assign(new Error('private string'),{name:'AbortError'});return {status:r};},
  insist:(ok,why)=>{if(!ok)throw Error(why)},emit:(k,v)=>events.push([k,JSON.parse(JSON.stringify(v))])});
 vm.runInContext('let rangeSignal=null;'+safe+functions,ctx);
 return {ctx,events,requests,neg:()=>vm.runInContext('verifyRangeDenials()',ctx),pos:()=>vm.runInContext('verifyPositiveRange()',ctx)};
}
let t=await test();await t.neg();assert.deepEqual(t.events,[['RANGE_NEGATIVES',{denied:7,native404:4,browserRejected:0,noBytes:true}]]);assert.deepEqual(t.requests.map(x=>x[1]),['bytes=0-4194304','bytes=67108864-67108864','bytes=0-0','bytes=0-1,3-4']);
t=await test({responses:[404,'TypeError',404,'TypeError']});await t.neg();assert.deepEqual(t.events,[['RANGE_NEGATIVES',{denied:7,native404:2,browserRejected:2,noBytes:true}]]);await t.pos();assert.deepEqual(t.events[1],['RANGE_POSITIVE',{bytes:32768}]);
for(const options of [{responses:[404,206,404,404]},{delta:{bytes:1,requests:0}},{delta:{bytes:0,requests:1}},{responses:[404,'AbortError',404,404]}]){
 t=await test(options);await assert.rejects(t.neg());assert.equal(t.events.length,0);
}
for(const options of [{positive:32767},{nullHeader:true}]){
 t=await test(options);await assert.rejects(t.pos(),/RANGE_POSITIVE_HEADER/);assert.equal(t.events.length,0);
}
t=await test();assert.equal(vm.runInContext("safeCode(new TypeError('Failed to fetch'))",t.ctx),'FETCH_TYPE_ERROR');assert.equal(vm.runInContext("safeCode(new Error('PRIVATE_DATA'))",t.ctx),'OTHER_ERROR');assert.equal(vm.runInContext("safeCode(new Error('ORACLE_BODY_SHA_4'))",t.ctx),'ORACLE_PAGE_CONTENT');
console.log('Host boot diagnostic: 11 cases PASS; runtime NOT_RUN');
