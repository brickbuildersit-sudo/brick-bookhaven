// Host-only negative/positive transport and finite failure oracle, not Android runtime.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {webcrypto} from 'node:crypto';
import vm from 'node:vm';
const root=fs.mkdtempSync(path.join(os.tmpdir(),'bh-range-host-'));
try{
 const generated=spawnSync('python3',[new URL('./fixture64text.py',import.meta.url).pathname,path.join(root,'stage'),path.join(root,'range.pdf')],{encoding:'utf8'});
 assert.equal(generated.status,0,generated.stderr);
 const fd=fs.openSync(path.join(root,'range.pdf'),'r');
 try{
  const source=fs.readFileSync(new URL('./range-seal.mjs',import.meta.url),'utf8');
  const safe=source.slice(source.indexOf("let bootStep="),source.indexOf('function emit('));
  const functions=source.slice(source.indexOf('function rangeFile()'),source.indexOf('function base64('));
  const validHeader=source.slice(source.indexOf('const RANGE_HEADER='),source.indexOf('const nav='));
  const fixture=(offset,count)=>{const b=Buffer.alloc(count);assert.equal(fs.readSync(fd,b,0,count,offset),count);return b};
  async function test({responses=Array(8).fill(404),delta={bytes:0,requests:0},failureMode=null}={}){
   const events=[],requests=[];let reads=0,negativeCalls=0;
   const ctx=vm.createContext({nav:'lab',SIZE:67108864,WINDOW:4194304,REQUEST:16777216,AbortController,TextDecoder,Uint8Array,crypto:webcrypto,
    rpc:async()=>reads++?delta:{bytes:0,requests:0},
    fetch:async(url,options)=>{
     requests.push([url,JSON.parse(JSON.stringify(options.headers))]);const hdr=options.headers['X-BookHaven-Range'],match=/^bytes=(\d+)-(\d+)$/.exec(hdr||'');
     const valid=url==='/__native_pdf/lab'&&!options.headers.Range&&match&&Number(match[1])<67108864&&Number(match[2])<67108864&&Number(match[2])-Number(match[1])+1<=4194304;
     if(!valid||negativeCalls<8){
      const r=responses[negativeCalls++];if(r==='TypeError')throw new TypeError('Failed to fetch');if(r==='AbortError')throw Object.assign(new Error('private string'),{name:'AbortError'});return {status:r};
     }
     const start=Number(match[1]),end=Number(match[2]),length=end-start+1;
     if(failureMode==='fetch')throw new TypeError('Failed to fetch');
     let b=fixture(start,length);
     if(failureMode==='length')b=b.subarray(0,b.length-1);
     if(failureMode==='tail'&&start>0)b[0]^=255;
     return {status:206,headers:{get:()=>failureMode==='response'?'wrong':`bytes ${start}-${end}/67108864`},arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};
    },
    insist:(ok,why)=>{if(!ok)throw Error(why)},emit:(k,v)=>events.push([k,JSON.parse(JSON.stringify(v))])});
   vm.runInContext(validHeader+'let active=null,rangeSignal=null,rangeTail=Promise.resolve(),rangePending=0,rangePeak=0,rangeBytes=0,rangeRequests=0,rangeMax=0,rangeMaxRequest=0;const digest=b=>crypto.subtle.digest("SHA-256",b).then(v=>Array.from(new Uint8Array(v),x=>x.toString(16).padStart(2,"0")).join(""));'+safe+functions,ctx);
   return {ctx,events,requests,neg:()=>vm.runInContext('verifyRangeDenials()',ctx),pos:()=>vm.runInContext('verifyPositiveRange()',ctx)};
  }
  let t=await test();await t.neg();assert.deepEqual(t.events,[['RANGE_NEGATIVES',{denied:11,native404:8,browserRejected:0,noBytes:true}]]);assert.equal(t.requests.length,8);
  assert.deepEqual(t.requests.slice(4).map(x=>x[1]),[{Range:'bytes=0-0'},{Range:'bytes=0-0','X-BookHaven-Range':'bytes=0-0'},{},{'X-BookHaven-Range':'bytes=0-0,bytes=0-0'}]);
  t=await test({responses:[404,'TypeError',404,'TypeError',404,404,404,404]});await t.neg();assert.deepEqual(t.events,[['RANGE_NEGATIVES',{denied:11,native404:6,browserRejected:2,noBytes:true}]]);await t.pos();
  assert.deepEqual(t.events.at(-1),['RANGE_POSITIVE',{bytes:32768,tailBytes:262144,tailSha:'89f932313c2a6e781e372ceb991bb539f0a91601f88845e06800ace25baa143a'}]);
  assert.deepEqual(t.requests.slice(-2).map(x=>x[1]),[{'X-BookHaven-Range':'bytes=0-32767'},{'X-BookHaven-Range':'bytes=66846720-67108863'}]);
  for(const options of [{responses:[404,206,404,404,404,404,404,404]},{delta:{bytes:1,requests:0}},{delta:{bytes:0,requests:1}},{responses:[404,'AbortError',404,404,404,404,404,404]}]){
   t=await test(options);await assert.rejects(t.neg());assert.equal(t.events.length,0);
  }
  for(const mode of ['fetch','response','length','tail']){
   t=await test({failureMode:mode});await t.neg();await assert.rejects(t.pos());assert(!t.events.some(x=>x[0]==='RANGE_POSITIVE'));
  }
  t=await test({failureMode:'fetch'});await t.neg();
  const settled=vm.runInContext("active=new AbortController();rangeSignal=active.signal;new Promise(resolve=>rangeFailureReject=e=>resolve(safeCode(e)))",t.ctx);
  await assert.rejects(vm.runInContext('file.slice(0,32).arrayBuffer()',t.ctx));assert.equal(await settled,'FETCH_TYPE_ERROR');assert.equal(vm.runInContext('active.signal.aborted&&rangeFaulted',t.ctx),true);
  assert.equal(vm.runInContext("safeCode(new Error('PRIVATE_DATA'))",t.ctx),'OTHER_ERROR');assert.equal(vm.runInContext("safeCode(new Error('ORACLE_BODY_SHA_4'))",t.ctx),'ORACLE_PAGE_CONTENT');
  console.log('Host custom-header transport controls PASS; fixture exact head/tail digest, malformed/standard/conflicting denials, failure/abort, no Android runtime');
 }finally{fs.closeSync(fd)}
}finally{fs.rmSync(root,{recursive:true,force:true})}
