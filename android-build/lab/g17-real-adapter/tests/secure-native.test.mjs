import test from 'node:test';
import assert from 'node:assert/strict';
import {createSecureNative} from '../assets/prototype/secure-native.mjs';
const nav='abcde123-4567-4321-4321-123456789012';
const snap={readingPositions:'{}',speechReady:true,availableVoices:'[]',voices:'[]',roomMusicState:'{}',updateStatus:'{}'};
function setup(){
  const sent=[];const channel={postMessage(raw){sent.push(JSON.parse(raw));}};
  const secure=createSecureNative(channel,nav,{timeout:50,maxPending:2});
  const reply=(i,value,changes={})=>channel.onmessage?.({data:JSON.stringify({nav,id:sent[i].id,ok:true,value,...changes})});
  return {secure,sent,reply};
}
test('snapshot and authoritative asynchronous save; wrong generation ignored',async()=>{
 const {secure,sent,reply}=setup();const init=secure.refresh();reply(0,snap);await init;
 const p=secure.saveReadingPosition('fake',1,0,false,42,1);reply(1,{saved:true,readingPositions:'{"fake":{"page":999}}'},{nav:'stale'});assert.equal(secure.readingPositions(),'{}');
 reply(1,{saved:false,readingPositions:'{}'});assert.equal(await p,false);assert.equal(secure.readingPositions(),'{}');
 const done=secure.saveReadingPosition('fake',1,0,false,42,1);reply(2,{saved:true,readingPositions:'{"fake":{"page":1}}'});assert.equal(await done,true);assert.match(secure.readingPositions(),/"page":1/);
 assert.equal(sent[2].id,3);secure.close();
});
test('invalid snapshot, oversize, bounded pending, close reject, no legacy fallback',async()=>{
 assert.throws(()=>createSecureNative(null,nav),/UNAVAILABLE/);
 const {secure,reply}=setup();let p=secure.refresh();reply(0,{});await assert.rejects(p,/INVALID_SNAPSHOT/);
 await assert.rejects(secure.call('localSpeak','x'.repeat(40000)),/TOO_LARGE/);
 const a=secure.call('localStop'),b=secure.call('localStop');await assert.rejects(secure.call('localStop'),/BUSY/);
 secure.close();await assert.rejects(a,/CLOSED/);await assert.rejects(b,/CLOSED/);await assert.rejects(secure.call('snapshot'),/CLOSED/);
});
test('denial, timeout and duplicate reply do not settle new requests',async()=>{
 const {secure,reply}=setup();let p=secure.call('unknown');reply(0,null,{ok:false,error:'DENIED'});await assert.rejects(p,/DENIED/);
 p=secure.call('snapshot');reply(0,snap);await assert.rejects(p,/TIMEOUT/);secure.close();
});
