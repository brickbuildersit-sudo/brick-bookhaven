import assert from 'node:assert/strict';
import {readExactNativeRange as direct, closeSourceRangeRecover, serialStorageTransport} from '../labs/native-durable-media/game-vertical/serial-storage-transport.mjs';
const checks=[];
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function within(promise,label){
 let timer;try{return await Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' hung')),1000);})]);}
 finally{clearTimeout(timer);}
}
async function reject(label,fn,rx){await assert.rejects(fn,rx);checks.push(label);}
function bytes(chunks){let i=0,cancelled=0;const stream=new ReadableStream({pull(c){if(i===chunks.length)c.close();else c.enqueue(chunks[i++]);},cancel(){cancelled++;}});return {body:stream,get cancelled(){return cancelled}};}
assert.deepEqual(await direct(bytes([Uint8Array.of(1),Uint8Array.of(2,3)]),3),Uint8Array.of(1,2,3));checks.push('exact two chunks');
await reject('empty chunk',()=>direct(bytes([Uint8Array.of(),Uint8Array.of(1)]),1),/invalid/);
await reject('size zero',()=>direct(bytes([Uint8Array.of(1)]),0),/bounds/);
await reject('noninteger size',()=>direct(bytes([Uint8Array.of(1)]),1.5),/bounds/);
await reject('size >4MiB',()=>direct(bytes([]),4194305),/bounds/);
await reject('truncation',()=>direct(bytes([Uint8Array.of(1)]),2),/truncated/);
await reject('overrun',()=>direct(bytes([Uint8Array.of(1),Uint8Array.of(2)]),1),/oversized/);
await reject('wrong chunk type',()=>direct(bytes(['x']),1),/invalid/);
await reject('no stream',()=>direct({},1),/unavailable/);
const exactAbort=new AbortController();exactAbort.abort(Error('preabort'));
const notRead=bytes([Uint8Array.of(1)]);await reject('preabort',()=>direct(notRead,1,exactAbort.signal),/preabort/);assert.equal(notRead.body.locked,false);
const never=new Promise(()=>{});
{
 let announce;const pulled=new Promise(r=>{announce=r;});let cancellation=0;const ac=new AbortController();
 const stream=new ReadableStream({pull(){announce();return never},cancel(){cancellation++;return never;}});
 const result=direct({body:stream},9,ac.signal);
 const asserted=assert.rejects(result,/revoked pending read/);
 await within(pulled,'pull started');ac.abort(Error('revoked pending read'));
 await within(asserted,'abort stalled read and cancel');assert.equal(cancellation,1);assert.equal(stream.locked,false);
 checks.push('pending read revoked, stalled underlying cancel does not hold lock');
}
{
 let announce;const second=new Promise(r=>{announce=r;});let n=0,cancellation=0;const ac=new AbortController();
 const stream=new ReadableStream({pull(c){if(++n===1){c.enqueue(Uint8Array.of(4));return;}announce();return never;},cancel(){cancellation++;}});
 const result=direct({body:stream},2,ac.signal);
 const asserted=assert.rejects(result,/abort after partial/);
 await within(second,'second pull');ac.abort(Error('abort after partial'));
 await within(asserted,'abort partial pending read');assert.equal(stream.locked,false);assert.equal(cancellation,1);checks.push('partial result withheld across pending read abort');
}
{
 let cancel=0;
 const stream=new ReadableStream({pull(c){c.enqueue(Uint8Array.of(1,2))},cancel(){cancel++;return Promise.reject(Error('cancel rejection'));}});
 await reject('cancel promise rejected',()=>direct({body:stream},1),/oversized/);await pause(0);assert.equal(cancel,1);assert.equal(stream.locked,false);
}
// This is a mock of the boundary between the helper and existing native owner
// close/revoke protocol. No Android, WebView, SQLite or real native authority run.
const owner=[17,'entry','incarnation','media'],handle='test-handle';
async function nativeCloseCase(name,bodyFailure,closeFailure,cancelFailure){
 const calls=[];let nativeClosed=false,nativeCancelled=false,transportClosed=false;
 const transport=serialStorageTransport({async call(op,...args){calls.push([op,...args]);if(op==='libraryCloseSourceRange'){assert.deepEqual(args,[handle]);if(closeFailure)throw Error('BRIDGE_TIMEOUT');nativeClosed=true;return true;}
 if(op==='libraryCancelSourceRange'){assert.deepEqual(args,owner);if(cancelFailure)throw Error('BRIDGE_TIMEOUT');nativeCancelled=true;return true;}throw Error('unexpected op');},close(){transportClosed=true}});
 let n=0;const s=new ReadableStream({pull(c){if(++n===1)c.enqueue(Uint8Array.of(1));else if(bodyFailure)c.error(Error(bodyFailure));else{if(n===2)c.enqueue(Uint8Array.of(2));else c.close();}}});
 const operation=async()=>{try{return await direct({body:s},2);}finally{await closeSourceRangeRecover(transport,owner,handle);}};
 await reject(name,operation,/expired native grant|revoked native owner|BRIDGE_TIMEOUT/);
 assert.equal(s.locked,false);assert.equal(calls[0][0],'libraryCloseSourceRange');
 if(closeFailure){assert.equal(calls[1][0],'libraryCancelSourceRange');assert.equal(nativeCancelled,!cancelFailure);assert.equal(transportClosed,!!cancelFailure);}
 else assert.equal(nativeClosed,true);
}
await nativeCloseCase('mock native expiry midbody, exact close', 'expired native grant',false,false);
await nativeCloseCase('mock native revocation midbody, exact close', 'revoked native owner',false,false);
await nativeCloseCase('mock native expiry midbody, close timeout then exact owner cancel','expired native grant',true,false);
await nativeCloseCase('mock successful body but unconfirmed close and revoke fails closed',null,true,true);
console.log(JSON.stringify({verdict:'PASS',checks,n:checks.length,scope:'Node Web Streams + existing closeSourceRangeRecover protocol with mock native authority; no Android or actual revocation evidence'}));