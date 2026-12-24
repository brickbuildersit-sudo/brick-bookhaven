import test from 'node:test';
import assert from 'node:assert/strict';
import {createMixer,targets,cueFor,sanitizePrefs,AUDIO_DEFAULTS,FILES} from '../../prototype/sound-mixer.mjs';
function fixture({bad=[]}={}){
 let t=1000,store={},contexts=0,starts=[],stops=[];
 const node=()=>({connect(){},disconnect(){},gain:{value:1,cancelScheduledValues(){},setTargetAtTime(v){this.value=v}},pan:{value:0},start(){starts.push({node:this,args:[...arguments],loop:this.loop})},stop(){stops.push(this);this.onended?.()}});
 const ctx={state:'suspended',currentTime:0,destination:node(),createGain:node,createBufferSource:node,createStereoPanner:node,async resume(){this.state='running'},async suspend(){this.state='suspended'},async close(){this.state='closed'},async decodeAudioData(){return{duration:4}}};
 const opts={host:{document:{hidden:false},localStorage:{getItem:k=>store[k]||null,setItem:(k,v)=>store[k]=v}},contextFactory:()=>{contexts++;return ctx},fetcher:async u=>({ok:!bad.some(x=>String(u).endsWith('/'+x+'.ogg')),arrayBuffer:async()=>new ArrayBuffer(5)}),clock:()=>t};
 return {m:createMixer(opts),ctx,opts,advance:n=>t+=n,starts,stops,get contexts(){return contexts}};
}
test('clamps corrupt preferences',()=>assert.deepEqual(sanitizePrefs({master:4,ambience:-2,effects:'bad'}),{...AUDIO_DEFAULTS,master:1,ambience:0}));
test('fuego depends on fire state',()=>{assert.ok(targets({scene:'room',fire:true}).fire>0);assert.equal(targets({scene:'room',fire:false}).fire,0)});
test('window disabled vs open',()=>{let a=targets({scene:'room',window:true,windowAmount:1});assert.ok(a.wind>targets({scene:'room',window:true,windowAmount:0}).wind);assert.equal(targets({scene:'room',window:false,windowAmount:1}).wind,0)});
test('reader and narration do not compete',()=>{let a=targets({scene:'reader',fire:true,window:true,narrating:true});assert.deepEqual([a.ambience,a.effects,a.music,a.fire,a.wind],[0,0,AUDIO_DEFAULTS.music*.13,0,0])});
test('no fake foley if character animation missing',()=>{assert.equal(cueFor('massiel:drink',{ready:false}),null);assert.equal(cueFor('contact:begin',{paired:false}),null);assert.equal(cueFor('contact:begin',{contactReady:true})[0],'purr')});
test('no autoplay, one context, all buffers and three separated looping beds (no insect loop)',async()=>{const x=fixture();assert.equal(x.m.cue('ui:click'),false);assert.equal(x.contexts,0);await Promise.all([x.m.unlock(),x.m.unlock()]);assert.equal(x.contexts,1);assert.equal(x.m.snapshot().decoded.length,Object.keys(FILES).length);assert.equal(x.m.snapshot().loops.length,3);assert.equal(x.starts.filter(n=>n.loop).length,3)});
test('reject duplicate events',async()=>{const x=fixture();await x.m.unlock();assert.equal(x.m.cue('ui:click'),true);assert.equal(x.m.cue('ui:click'),false);x.advance(300);assert.equal(x.m.cue('ui:click'),true)});
test('priority mutes one-shots and stops them',async()=>{const x=fixture();await x.m.unlock();x.m.setScene({scene:'wardrobe'});x.m.cue('wardrobe:cast');assert.equal(x.m.snapshot().voices,1);x.m.setScene({narrating:true});assert.equal(x.m.snapshot().voices,0);assert.equal(x.m.cue('ui:click'),false);x.m.setScene({narrating:false});x.advance(500);assert.equal(x.m.cue('ui:click'),true)});
test('purr stops at contact end',async()=>{const x=fixture();await x.m.unlock();assert.equal(x.m.cue('contact:begin',{contactReady:true}),true);assert.equal(x.m.snapshot().voices,1);x.m.cue('contact:end');assert.equal(x.m.snapshot().voices,0)});
test('voice limit six simultaneous one-shots',async()=>{const x=fixture();await x.m.unlock();for(let i=0;i<15;i++){x.advance(400);x.m.cue('ui:click')}assert.ok(x.m.snapshot().voices<=6)});
test('hidden lifecycle suspends and reload still needs trusted gesture',async()=>{const x=fixture();await x.m.unlock();x.m.hidden(true);assert.equal(x.ctx.state,'suspended');assert.equal(x.m.snapshot().targets.master,0);assert.equal(x.m.cue('ui:click'),false);x.m.hidden(false);assert.equal(x.ctx.state,'running')});
test('preferences survive recreation, mute does not play an effect',async()=>{const x=fixture();await x.m.unlock();x.m.setPrefs({muted:true,ambience:.25});assert.equal(x.m.cue('ui:click'),false);const y=createMixer(x.opts);assert.equal(y.prefs.ambience,.25);assert.equal(y.prefs.muted,true);assert.equal(y.snapshot().ready,false)});
test('asset absent is silent and independent assets still play',async()=>{const x=fixture({bad:['robe_cast']});await x.m.unlock();assert.ok(x.m.snapshot().errors.includes('robeCast'));x.m.setScene({scene:'wardrobe'});assert.equal(x.m.cue('wardrobe:cast'),false);assert.equal(x.m.cue('ui:click'),true)});
test('effect buffer filenames are isolated from streaming music',()=>{assert.equal(Object.hasOwn(FILES,'music'),false);assert.ok(Object.values(FILES).every(x=>/^[a-z0-9_]+$/.test(x)))});

test('unique physical identity and no bell on snitch',()=>{
 const names=['window:opening','window:closing','shelf:door-opening','shelf:door-closed','shelf:extracting','shelf:returning','shelf:moon','wardrobe:cast','reader:page','mushu:ask'];
 const keys=names.map(n=>cueFor(n)[0]);assert.equal(new Set(keys).size,keys.length);assert.equal(cueFor('snitch:entering'),null);assert.equal(cueFor('snitch:exiting'),null);
});
test('ambient room audio cannot leak behind wardrobe or library',async()=>{
 const x=fixture();await x.m.unlock();x.m.setScene({window:true,windowAmount:1,snitchVisible:true,snitchTransit:1});assert.ok(x.m.snapshot().targets.wind>0);assert.ok(x.m.snapshot().targets.snitch>0);
 x.m.setScene({scene:'library'});assert.equal(x.m.snapshot().targets.wind,0);assert.equal(x.m.snapshot().targets.snitch,0);assert.equal(x.m.cue('window:opening'),false);assert.equal(x.m.cue('shelf:door-opening'),true);
 x.m.setScene({scene:'wardrobe'});assert.equal(x.m.snapshot().voices,0);assert.equal(x.m.cue('shelf:door-closing'),false);assert.equal(x.m.cue('wardrobe:cast'),true);
});
test('reader page audible at default volume without music or ambiance',async()=>{
 const x=fixture();await x.m.unlock();x.m.setScene({scene:'reader'});assert.equal(x.m.snapshot().targets.effects,AUDIO_DEFAULTS.effects);assert.equal(x.m.cue('reader:page'),true);assert.equal(x.m.snapshot().targets.music,AUDIO_DEFAULTS.music*.6);assert.equal(x.m.snapshot().targets.ambience,0);
});
test('meow triggered by actual cat ask, not fake contact',async()=>{
 const x=fixture();await x.m.unlock();assert.equal(x.m.cue('mushu:ask'),true);assert.equal(x.m.cue('mushu:call'),false);assert.equal(x.m.cue('contact:begin',{paired:false,contactReady:false}),false);x.advance(3600);assert.equal(x.m.cue('mushu:call'),true);
});

test('door movement and exact physical close use separate timed cues',async()=>{
 const x=fixture();await x.m.unlock();x.m.setScene({scene:'library'});
 assert.ok(x.m.cue('shelf:door-opening',{durationMs:560}));
 assert.equal(x.starts.at(-1).args[2],.56);assert.equal(x.m.cue('shelf:door-closing'),false);
 assert.ok(x.m.cue('shelf:door-closed',{durationMs:280}));assert.equal(x.starts.at(-1).args[2],.28);
 assert.ok(x.m.cue('shelf:moon',{durationMs:1050}));assert.equal(x.starts.at(-1).args[2],1.05);
});
test('natural snitch flutter bursts stop when it leaves',async()=>{
 const x=fixture();await x.m.unlock();assert.equal(x.m.cue('snitch:flap',{transit:0}),false);
 assert.ok(x.m.cue('snitch:flap',{transit:1,variant:1,durationMs:740,x:300}));
 assert.equal(x.starts.at(-1).args[2],.74);assert.equal(x.starts.at(-1).loop,undefined);
 x.m.cue('snitch:stop');assert.equal(x.m.snapshot().voices,0);
 x.m.setScene({scene:'wardrobe'});assert.equal(x.m.cue('snitch:flap',{transit:1}),false);
});
test('wardrobe sound is only cast, not old door or cloth hit',async()=>{
 const x=fixture();await x.m.unlock();x.m.setScene({scene:'wardrobe'});
 assert.equal(x.m.cue('wardrobe:open'),false);assert.equal(x.m.cue('wardrobe:equip'),false);
 assert.ok(x.m.cue('wardrobe:cast',{durationMs:1250}));assert.equal(x.starts.at(-1).args[2],1.25);
});
test('R44 default track uses uploaded first-numbered track; invalid selection is rejected',()=>{assert.equal(sanitizePrefs({track:'bad'}).track,'herbs');assert.equal(sanitizePrefs({}).musicEnabled,true);assert.equal(sanitizePrefs({track:'snow'}).track,'snow')});
test('R44 ducking ratio and independent music mute',()=>{const p=sanitizePrefs({music:.4});assert.equal(targets({scene:'room'},p).music,.4);assert.equal(targets({scene:'reader'},p).music,.24);assert.equal(targets({scene:'reader',narrating:true},p).music,.052000000000000005);const off=targets({scene:'room',fire:true},{...p,musicEnabled:false});assert.equal(off.music,0);assert.ok(off.fire>0);assert.ok(off.master>0);});
test('R44 track prefs persist across mixer recreation',async()=>{const x=fixture();x.m.setPrefs({musicEnabled:false,music:.35,track:'snow'});const y=createMixer(x.opts);assert.equal(y.prefs.musicEnabled,false);assert.equal(y.prefs.track,'snow');assert.equal(y.prefs.music,.35)});
