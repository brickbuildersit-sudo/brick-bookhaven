import test from 'node:test';
import assert from 'node:assert/strict';
import {installForegroundSpeech} from './foreground-game-speech.mjs';
const voice={name:'local',voiceURI:'local',lang:'es-CL',localService:true};
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 const calls=[],events=[],host=new EventTarget();host.CustomEvent=CustomEvent;
 host.addEventListener('bh-native-tts',e=>events.push(e.detail));
 let listener,denied=false;
 const channel={call(op,...args){calls.push([op,...args]);if(op==='voiceSnapshot')return Promise.resolve({speechReady:true,availableVoices:JSON.stringify([voice])});return denied?Promise.reject(Error('DENIED')):Promise.resolve(null);},subscribe(fn){listener=fn;return ()=>{listener=null;};}};
 return {calls,events,host,channel,emit:(...args)=>listener?.(...args),deny:()=>{denied=true;}};
}
test('same secure channel, capability only, no position/update/Drive fallback, typed errors and retirement',async()=>{
 const f=fixture(),close=await installForegroundSpeech(f.channel,f.host),api=f.host.BookhavenAndroid;
 assert.equal(api.speechReady(),true);assert.deepEqual(JSON.parse(api.availableVoices()),[voice]);
 assert.deepEqual(Object.keys(api).sort(),['availableVoices','cancel','silence','speak','speechReady']);
 assert.equal(f.host.BookhavenLocalSpeech,undefined);assert.equal(f.host.BookhavenUpdates,undefined);
 api.speak('hola','bh-1','local',1);await tick();assert.deepEqual(f.calls.at(-1),['speak','hola','bh-1','local',1]);
 f.emit('bh-native-tts',{type:'end',id:'bh-1'});assert.deepEqual(f.events.at(-1),{type:'end',id:'bh-1'});
 f.deny();api.silence(1,'bh-2');await tick();assert.deepEqual(f.events.at(-1),{type:'error',id:'bh-2'});
 f.emit('bh-native-tts',{type:'voices',id:''});await tick();assert.deepEqual(f.calls.at(-1),['voiceSnapshot']);
 close();const n=f.calls.length;api.speak('retired','bh-3','local',1);await tick();assert.equal(f.calls.length,n);assert.equal(api.speechReady(),false);assert.equal(api.availableVoices(),'[]');
});
test('malformed snapshot and preexisting facade denied before install',async()=>{
 const f=fixture();f.channel.call=async()=>({speechReady:true,availableVoices:'[{"localService":false}]'});
 await assert.rejects(installForegroundSpeech(f.channel,f.host));assert.equal(f.host.BookhavenAndroid,undefined);
 const g=fixture();g.host.BookhavenAndroid={legacy:true};await assert.rejects(installForegroundSpeech(g.channel,g.host));assert.equal(g.host.BookhavenAndroid.legacy,true);
});
