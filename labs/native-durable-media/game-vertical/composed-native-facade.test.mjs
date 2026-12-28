import test from 'node:test';
import assert from 'node:assert/strict';
import {createSecureNative} from '../../../android-build/lab/g17-real-adapter/assets/prototype/secure-native.mjs';
import {serialStorageTransport} from './serial-storage-transport.mjs';
import {installComposedHost} from './composed-native-facade.mjs';
const nav='fd87bd63-70c2-4c3d-b12a-272269fdfa0c',tick=()=>new Promise(r=>setTimeout(r,10));
const voice={speechReady:true,availableVoices:'[{"name":"local","voiceURI":"local","lang":"es-CL","localService":true}]'};
function setup(){
 const calls=[],events=[],host=new EventTarget(),wire={postMessage(raw){calls.push(JSON.parse(raw));}};
 host.CustomEvent=CustomEvent;for(const name of ['bh-native-tts','bh-original-library'])host.addEventListener(name,e=>events.push([name,e.detail]));
 const secure=createSecureNative(wire,nav,{timeout:2000}),storage=serialStorageTransport(secure);
 const reply=(op,value,ok=true)=>{const req=calls.findLast(x=>x.op===op);assert.ok(req,op);wire.onmessage?.({data:JSON.stringify({nav,id:req.id,ok,[ok?'value':'error']:value})});};
 const event=(seq,detail,nonce=nav)=>wire.onmessage?.({data:JSON.stringify({nav:nonce,event:'bh-native-tts',sequence:seq,detail})});
 return {calls,events,host,wire,secure,storage,reply,event};
}
test('one authenticated wire: pending storage does not block voice, exact Drive and stale events',async()=>{
 const f=setup(),install=installComposedHost(f.secure,f.storage,f.host);f.reply('voiceSnapshot',voice);const {close}=await install;
 const api=f.host.BookhavenAndroid;assert.equal(api.speechReady(),true);assert.equal(api.saveReadingPosition,undefined);assert.equal(f.host.BookhavenUpdates,undefined);
 const pending=f.storage.call('librarySnapshot');await tick();api.speak('hola','bh-1','local',1);assert.deepEqual(f.calls.at(-1).args,['hola','bh-1','local',1]);f.reply('speak',null);f.event(1,{type:'start',id:'bh-1'});
 api.connectOriginalLibraryV2();await tick();assert.equal(f.calls.some(x=>x.op==='libraryDriveConnect'),false);
 f.reply('librarySnapshot',{mode:'ACTIVE'});await pending;await tick();f.reply('libraryDriveConnect',null);await tick();
 api.refreshOriginalLibraryV2('fixture-child','');await tick();f.reply('libraryDrivePage',{folders:[],books:[],folder:'fixture-child'});await tick();
 api.importOriginalBook('fixture-new-txt','txt','fixture-v1',10519);await tick();f.reply('libraryDriveStart','request');await tick();
 f.reply('libraryDrivePoll',{status:'READY',url:'/__native_drive/'+'a'.repeat(32)});await tick();
 assert.equal(f.events.some(([n,d])=>n==='bh-original-library'&&d.state==='importReady'&&d.id==='fixture-new-txt'),true);
 f.event(2,{type:'end',id:'bh-1'},'retired');f.event(1,{type:'end',id:'bh-1'});assert.equal(f.events.some(([n,d])=>n==='bh-native-tts'&&d.type==='end'),false);
 f.event(2,{type:'end',id:'bh-1'});assert.equal(f.events.at(-1)[1].type,'end');
 close();const count=f.calls.length;api.speak('no','bh-2','local',1);api.connectOriginalLibraryV2();await tick();assert.equal(f.calls.length,count);f.secure.close();
});
test('preexisting facade and pagehide during initialization fail closed',async()=>{
 const f=setup();f.host.BookhavenUpdates={legacy:true};await assert.rejects(installComposedHost(f.secure,f.storage,f.host));assert.equal(f.calls.length,0);f.secure.close();
 const g=setup(),p=installComposedHost(g.secure,g.storage,g.host);g.host.dispatchEvent(new Event('pagehide'));g.reply('voiceSnapshot',voice);await assert.rejects(p);assert.equal(g.host.BookhavenAndroid,undefined);g.secure.close();
});
test('optional exact unlinked update status, never expose privileged capabilities',async()=>{
 const f=setup(),p=installComposedHost(f.secure,f.storage,f.host,{updateStatus:true});f.reply('voiceSnapshot',voice);await tick();
 const unlinked={state:'unlinked',linked:false,message:'Vincula tu acceso',installedVersion:'0.1-lab',installedCode:1};
 f.reply('updateStatus',JSON.stringify(unlinked));const {close}=await p;
 const update=f.host.BookhavenUpdates;assert.deepEqual(JSON.parse(update.status()),unlinked);
 assert.deepEqual(Object.keys(update).sort(),['check','status']);
 assert.equal(update.link,undefined);assert.equal(update.download,undefined);assert.equal(update.install,undefined);
 update.check(true);f.reply('updateCheck',null);
 f.wire.onmessage({data:JSON.stringify({nav,event:'bh-private-update',sequence:1,detail:{...unlinked,state:'available',linked:true,release:{}}})});
 assert.deepEqual(JSON.parse(update.status()),unlinked);
 f.wire.onmessage({data:JSON.stringify({nav,event:'bh-private-update',sequence:2,detail:{...unlinked,message:'Comprobado'}})});
 assert.equal(JSON.parse(update.status()).message,'Comprobado');
 close();assert.equal(update.status(),'{}');const count=f.calls.length;update.check(true);assert.equal(f.calls.length,count);f.secure.close();
});
test('malformed/linked initial status denies entire composition before game facade installation',async()=>{
 const f=setup(),p=installComposedHost(f.secure,f.storage,f.host,{updateStatus:true});f.reply('voiceSnapshot',voice);await tick();f.reply('updateStatus','{"state":"available","linked":true}');
 await assert.rejects(p);assert.equal(f.host.BookhavenAndroid,undefined);assert.equal(f.host.BookhavenUpdates,undefined);f.secure.close();
});
