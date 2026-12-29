import test from 'node:test';import assert from 'node:assert/strict';
import {cueFor,targets,createMixer,AUDIO_DEFAULTS} from '../../prototype/sound-mixer.mjs';
test('fixed cues are independent values, silent/unknown events stay silent, rules match approved foley',()=>{
 const first=cueFor('context:open');first[0]='changed';assert.deepEqual(cueFor('context:open'),['select',.27]);
 for(const event of ['snitch:entering','decor:lumos','wardrobe:equip','shelf:door-closing','__proto__','constructor',null])assert.equal(cueFor(event),null);
 assert.deepEqual(cueFor('massiel:drink',{ready:true}),['glass2',.28,-.3]);assert.equal(cueFor('massiel:drink'),null);
 assert.deepEqual(cueFor('mushu:step',{variant:1,x:480}),['paw2',.12,1]);
});
test('typed native music state and dedup remain independent of audio context; hiding stops music',async()=>{
 let states=[],reads=0,seq=0;const nav='12345678-1234-abcd-1234-123456789abc';
 let snapshot={native:true,track:'herbs',phase:'idle',target:0,applied:0,paused:true};
 const ch={postMessage(raw){const r=JSON.parse(raw);queueMicrotask(()=>{if(r.op==='status'){reads++;ch.onmessage({data:JSON.stringify({nav,id:r.id,ok:true,value:snapshot})});}else{states.push(r.args);const [track,gain,active]=r.args;snapshot={native:true,track,target:gain/10000,applied:gain/10000,phase:active?'playing':'paused',paused:!active};ch.onmessage({data:JSON.stringify({nav,id:r.id,ok:true,value:null})});ch.onmessage({data:JSON.stringify({nav,sequence:++seq,status:snapshot})});}});}};
 const host={location:{origin:'https://appassets.androidplatform.net',href:'https://appassets.androidplatform.net/prototype/index.html?updateNav='+nav},document:{hidden:false},localStorage:{getItem:()=>null,setItem(){}},BookhavenSecureRoomMusic:ch,setTimeout,clearTimeout,addEventListener(){},removeEventListener(){}};host.top=host;Object.defineProperty(host,'BookhavenAndroid',{get(){throw Error('legacy global accessed');}});
 const mixer=createMixer({host,contextFactory:()=>{throw Error('must not create audio context')}});const wait=()=>new Promise(r=>setTimeout(r,0));
 mixer.setScene({scene:'reader'});mixer.setScene({scene:'reader'});await wait();assert.equal(states.length,1);
 assert.deepEqual(states[0],['herbs',Math.round(AUDIO_DEFAULTS.music*.6*AUDIO_DEFAULTS.master*10000),true]);
 mixer.setScene({narrating:true});await wait();assert.deepEqual(states.at(-1),['herbs',Math.round(AUDIO_DEFAULTS.music*.13*AUDIO_DEFAULTS.master*10000),true]);
 mixer.hidden(true);await wait();assert.deepEqual(states.at(-1),['herbs',0,false]);assert.deepEqual(mixer.snapshot().music,snapshot);assert.equal(reads,1);
 assert.equal(targets({scene:'reader',hidden:true,narrating:true}).master,0);mixer.dispose();await wait();
});
