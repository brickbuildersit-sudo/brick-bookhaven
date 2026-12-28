import test from "node:test";
import assert from 'node:assert/strict';
import {serialStorageTransport,readGrantWithRetry,openSourceRangeWithRetry,closeSourceRangeRecover} from './serial-storage-transport.mjs';
const started=[],waiting=[];
let active=0,peak=0,closed=0;
const channel={call(op){started.push(op);active++;peak=Math.max(active,peak);return new Promise(resolve=>waiting.push(()=>{active--;resolve(op);}));},close(){closed++;}};
const transport=serialStorageTransport(channel);
const a=transport.call('a'),b=transport.call('b');
await new Promise(resolve=>setTimeout(resolve,0));assert.deepEqual(started,['a']);waiting.shift()();assert.equal(await a,'a');
await new Promise(resolve=>setTimeout(resolve,0));assert.deepEqual(started,['a','b']);waiting.shift()();assert.equal(await b,'b');assert.equal(peak,1);
const held=Array.from({length:8},(_,n)=>transport.call('hold-'+n));const settled=Promise.allSettled(held);
await assert.rejects(transport.call('overflow'),/busy/);await new Promise(resolve=>setTimeout(resolve,0));
transport.close();waiting.shift()();const outcomes=await settled;assert(outcomes.every(x=>x.status==='rejected'));assert.deepEqual(started,['a','b','hold-0']);assert.equal(closed,1);
await assert.rejects(transport.call('after'),/closed/);
console.log('PASS serialized storage commands, bounded queue, no late result adoption after close, no queued dispatch after retirement');

test('exact read-only grant retries once on timeout, never other failure or stale owner',async()=>{
 const args=[7,'entry','inc','ref'],calls=[];let attempts=0;
 const secure={call:async(...a)=>{calls.push(a);if(++attempts===1)throw Error('BRIDGE_TIMEOUT');return {token:'new'};}};
 assert.deepEqual(await readGrantWithRetry(secure,args,()=>true,async()=>{}),{token:'new'});
 assert.deepEqual(calls,[['libraryRead',...args],['libraryRead',...args]]);
 for(const message of ['STORAGE_OPERATION_FAILED','BRIDGE_BUSY','BRIDGE_CLOSED','BRIDGE_TIMEOUT']){
  let n=0;await assert.rejects(readGrantWithRetry({call:async()=>{n++;throw Error(message);}},args,()=>message!=='BRIDGE_TIMEOUT',async()=>{}));assert.equal(n,1);
 }
 let active=true,n=0;await assert.rejects(readGrantWithRetry({call:async()=>{n++;throw Error('BRIDGE_TIMEOUT');}},args,()=>active,async()=>{active=false;}),/Stale/);assert.equal(n,1);
 n=0;await assert.rejects(readGrantWithRetry({call:async()=>{n++;throw Error('BRIDGE_TIMEOUT');}},args,()=>true,async()=>{}),/BRIDGE_TIMEOUT/);assert.equal(n,2);
});

test('range retry is exact, bounded and cancels uncertain owner',async()=>{
 const owner=[7,'entry','inc','ref'],calls=[];let n=0,closed=0;
 const secure={call:async(...a)=>{calls.push(a);if(a[0]==='libraryCancelSourceRange')return true;if(++n===1)throw Error('BRIDGE_TIMEOUT');return {handle:'same'};},close(){closed++;}};
 assert.deepEqual(await openSourceRangeWithRetry(secure,owner,()=>true,async()=>{}),{handle:'same'});
 assert.deepEqual(calls,[['libraryOpenSourceRange',...owner],['libraryOpenSourceRange',...owner]]);
 calls.length=0;n=0;
 await assert.rejects(openSourceRangeWithRetry(secure,owner,()=>false,async()=>{}),/Stale/);
 assert.deepEqual(calls,[['libraryOpenSourceRange',...owner],['libraryCancelSourceRange',...owner]]);
 calls.length=0;
 secure.call=async(...a)=>{calls.push(a);if(a[0]==='libraryCancelSourceRange')return true;throw Error('BRIDGE_TIMEOUT');};
 await assert.rejects(openSourceRangeWithRetry(secure,owner,()=>true,async()=>{}),/BRIDGE_TIMEOUT/);
 assert.deepEqual(calls,[['libraryOpenSourceRange',...owner],['libraryOpenSourceRange',...owner],['libraryCancelSourceRange',...owner]]);
 calls.length=0;await closeSourceRangeRecover(secure,owner,'handle');
 assert.deepEqual(calls,[['libraryCloseSourceRange','handle'],['libraryCancelSourceRange',...owner]]);
 secure.call=async()=>{throw Error('BRIDGE_TIMEOUT');};
 await assert.rejects(closeSourceRangeRecover(secure,owner,'handle'));assert.equal(closed,1);
});
