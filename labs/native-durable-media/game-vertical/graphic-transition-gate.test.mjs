import test from 'node:test';
import assert from 'node:assert/strict';
import {createGraphicTransitionGate} from './graphic-transition-gate.mjs';
const id='11111111-1111-4111-8111-111111111111';
test('actual acknowledgment is required, no fallback or duplicate',async()=>{
 const calls=[];const gate=createGraphicTransitionGate({call:async(...a)=>{calls.push(a);return true;}},()=>id);
 assert.equal(await gate(new AbortController().signal),true);assert.deepEqual(calls,[['graphicVisualReady',id]]);
});
test('cancel during wait, late ready cannot start source',async()=>{
 let release;const calls=[];const gate=createGraphicTransitionGate({call:(...a)=>{calls.push(a);return a[0]==='graphicVisualReady'?new Promise(r=>release=r):Promise.resolve(true);}},()=>id);
 const ac=new AbortController(),done=gate(ac.signal);ac.abort();release(true);
 assert.equal(await done,false);assert.deepEqual(calls,[['graphicVisualReady',id],['graphicVisualCancel',id]]);
});
test('already-aborted sends nothing; failures fail closed',async()=>{
 const ac=new AbortController();ac.abort();let n=0;const gate=createGraphicTransitionGate({call:async()=>{n++;throw Error('BRIDGE_TIMEOUT');}},()=>id);
 assert.equal(await gate(ac.signal),false);assert.equal(n,0);await assert.rejects(()=>gate(),/BRIDGE_TIMEOUT/);assert.equal(n,1);
});
