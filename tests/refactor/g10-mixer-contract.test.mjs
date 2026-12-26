import test from 'node:test';import assert from 'node:assert/strict';
import {cueFor,targets,createMixer,AUDIO_DEFAULTS} from '../../prototype/sound-mixer.mjs';
test('fixed cues are independent values, silent/unknown events stay silent, rules match approved foley',()=>{
 const first=cueFor('context:open');first[0]='changed';assert.deepEqual(cueFor('context:open'),['select',.27]);
 for(const event of ['snitch:entering','decor:lumos','wardrobe:equip','shelf:door-closing','__proto__','constructor',null])assert.equal(cueFor(event),null);
 assert.deepEqual(cueFor('massiel:drink',{ready:true}),['glass2',.28,-.3]);assert.equal(cueFor('massiel:drink'),null);
 assert.deepEqual(cueFor('mushu:step',{variant:1,x:480}),['paw2',.12,1]);
});
test('native music state and dedup remain independent of audio context; hiding stops music',()=>{
 let states=[],reads=0;
 const host={document:{hidden:false},localStorage:{getItem:()=>null,setItem(){}},BookhavenAndroid:{setRoomMusic:(...args)=>states.push(args),roomMusicState:()=>{reads++;return JSON.stringify({native:true});}}};
 const mixer=createMixer({host,contextFactory:()=>{throw Error('must not create audio context')}});
 mixer.setScene({scene:'reader'});mixer.setScene({scene:'reader'});assert.equal(states.length,1);
 assert.deepEqual(states[0],['herbs',AUDIO_DEFAULTS.music*.6*AUDIO_DEFAULTS.master,true]);
 mixer.setScene({narrating:true});assert.deepEqual(states.at(-1),['herbs',AUDIO_DEFAULTS.music*.13*AUDIO_DEFAULTS.master,true]);
 mixer.hidden(true);assert.deepEqual(states.at(-1),['herbs',0,false]);assert.deepEqual(mixer.snapshot().music,{native:true});assert.equal(reads,1);
 assert.equal(targets({scene:'reader',hidden:true,narrating:true}).master,0);mixer.dispose();
});
