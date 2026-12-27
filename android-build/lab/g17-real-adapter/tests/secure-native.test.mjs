import test from 'node:test';
import assert from 'node:assert/strict';
import {createSecureNative} from '../assets/prototype/secure-native.mjs';
const nav='abcde123-4567-4321-4321-123456789012';
const snap={readingPositions:'{}',speechReady:true,availableVoices:'[]',voices:'[]',roomMusicState:'{}',updateStatus:'{"state":"unlinked","linked":false}',downloadNetworkState:'wifi',availableDownloadBytes:100};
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
test('typed event routing rejects wrong generation, replay, stale drive session and unknown event',async()=>{
 const sent=[],observed=[];const channel={postMessage(raw){sent.push(JSON.parse(raw));}};
 const secure=createSecureNative(channel,nav,{timeout:50});
 const off=secure.subscribe((name,detail)=>observed.push([name,detail.state]));
 const emit=(event,sequence,detail,token=nav)=>channel.onmessage?.({data:JSON.stringify({nav:token,event,sequence,detail})});
 emit('bh-original-library',1,{state:'catalog',generation:3},'stale-nav');
 emit('bh-original-library',1,{state:'connected',generation:3});
 emit('bh-original-library',1,{state:'catalog',generation:3});
 emit('bh-original-library',2,{state:'catalog',generation:2});
 emit('bh-original-library',3,{state:'disconnected',generation:4});
 emit('bh-original-library',4,{state:'catalog',generation:4});
 emit('arbitrary-eval',5,{state:'evil'});
 emit('bh-original-library',6,{state:'connecting',generation:5});
 assert.deepEqual(observed,[['bh-original-library','connected'],['bh-original-library','disconnected'],['bh-original-library','connecting']]);
 off();emit('bh-original-library',7,{state:'connected',generation:5});assert.equal(observed.length,3);
 secure.close();emit('bh-original-library',8,{state:'connected',generation:5});assert.equal(observed.length,3);
});
test('typed facade mock transport preserves names and async preflight, never fake sync save',async()=>{
 const {makeTypedFacade}=await import('../assets/prototype/secure-native.mjs');
 const {secure,sent,reply}=setup(),{android,updates}=makeTypedFacade(secure);
 let pending=android.refreshOriginalLibraryV2('synthetic','cursor');assert.deepEqual(sent[0].args,['synthetic','cursor']);reply(0,null);await pending;
 pending=android.downloadNetworkState();assert.equal(sent[1].op,'downloadNetworkState');reply(1,'wifi');assert.equal(await pending,'wifi');
 pending=updates.check(true);assert.equal(sent[2].op,'updateCheck');reply(2,null);await pending;
 pending=android.cancelOriginalLibraryV2();reply(3,null);await pending;
 pending=updates.install();reply(4,null,{ok:false,error:'LAB_CAPABILITY_DISABLED'});await assert.rejects(pending,/LAB_CAPABILITY_DISABLED/);
 secure.close();
});

test('invalid snapshot JSON, missing status and impossible preflight fail closed',async()=>{
 const {secure,reply}=setup();
 for(const [i,value] of [{...snap,readingPositions:'bogus'},{...snap,updateStatus:'{}'},{...snap,availableDownloadBytes:-1}].entries()){
   const p=secure.refresh();reply(i,value);await assert.rejects(p,/INVALID_SNAPSHOT/);
   assert.equal(secure.speechReady(),false);
 }
 secure.close();
});
test('newer validated event and save survive late refresh; malformed event cannot poison sequence',async()=>{
 const wire=[];const native={postMessage(raw){wire.push(JSON.parse(raw));}};
 const api=createSecureNative(native,nav,{timeout:50});
 const event=(sequence,detail)=>native.onmessage({data:JSON.stringify({nav,event:'bh-private-update',sequence,detail})});
 const respond=(i,value)=>native.onmessage({data:JSON.stringify({nav,id:wire[i].id,ok:true,value})});
 let p=api.refresh();respond(0,snap);await p;
 p=api.refresh();
 event(999,{state:'available'}); // malformed missing linked; must not advance accepted event sequence
 event(1,{state:'available',linked:true});
 const save=api.saveReadingPosition('fake',1,1,false,42,1);
 respond(2,{saved:true,readingPositions:'{"fake":{"page":1}}'});await save;
 respond(1,snap);await p;
 assert.equal(JSON.parse(api.updateStatus()).state,'available');
 assert.equal(JSON.parse(api.readingPositions()).fake.page,1);
 api.close();
});
test('reply delivered just before close cannot resurrect cache or report successful save',async()=>{
 let pair=setup();let p=pair.secure.refresh();pair.reply(0,snap);pair.secure.close();
 await assert.rejects(p,/BRIDGE_CLOSED/);assert.equal(pair.secure.speechReady(),false);
 pair=setup();p=pair.secure.refresh();pair.reply(0,snap);await p;
 p=pair.secure.saveReadingPosition('fake',1,1,false,42,1);
 pair.reply(1,{saved:true,readingPositions:'{"fake":{"page":1}}'});pair.secure.close();
 await assert.rejects(p,/BRIDGE_CLOSED/);assert.equal(pair.secure.readingPositions(),'{}');
});

test('malformed native event details never reach listeners or advance sequence',()=>{
 const channel={postMessage(){}};const api=createSecureNative(channel,nav);const seen=[];
 api.subscribe((name,d)=>seen.push([name,d]));
 const emit=(event,sequence,detail)=>channel.onmessage({data:JSON.stringify({nav,event,sequence,detail})});
 emit('bh-native-tts',80,{type:'range',id:'bh-1',offset:-1});
 emit('bh-media-control',81,'eval');
 emit('bh-native-resume',82,{secret:true});
 emit('bh-local-speech',83,{type:'end',id:'bh-1'});
 emit('bh-native-tts',1,{type:'start',id:'bh-1'});
 emit('bh-native-tts',2,{type:'range',id:'bh-1',offset:2});
 emit('bh-native-resume',3,null);
 assert.deepEqual(seen.map(x=>x[0]),['bh-native-tts','bh-native-tts','bh-native-resume']);api.close();
});
