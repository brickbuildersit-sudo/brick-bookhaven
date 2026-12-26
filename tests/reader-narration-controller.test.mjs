import test from 'node:test';
import assert from 'node:assert/strict';
import {createReaderNarration} from '../prototype/reader-narration-controller.mjs';
import {createTextReaderSession} from '../prototype/reader-session.mjs';
import {readerNarrationPolicy} from '../prototype/reader-narration-policy.mjs';
import {documentFromBlocks} from '../prototype/reader-document.mjs';
function create(){
 const doc=documentFromBlocks([{kind:'heading',text:'Capítulo de prueba'},{kind:'paragraph',text:'Esta es una prueba. Es la segunda frase.'},{kind:'note',text:'Una nota corta.'}]);
 doc.language='es';
 const writes=[],calls=[],drivers=[],deferred=[],timers=new Map(),prefs={rate:1,notes:false};
 let timer=0;
 const session=createTextReaderSession({blocks:doc.blocks,record:{audio:{block:'b1',offset:4}},persist:r=>writes.push(structuredClone(r))});
 const narration=createReaderNarration({book:{title:'QA'},doc,id:'qa',session,policy:readerNarrationPolicy,getPreferences:()=>prefs,getVoices:()=>[{name:'Spanish CL',voiceURI:'cl',lang:'es-CL',localService:true},{name:'Spain',voiceURI:'es',lang:'es-ES',localService:true}],
 createSpeech:(queue,hooks)=>{const driver={queue,hooks,index:0,phase:'ready',play(i){if(i!=null)this.index=i;this.phase='playing';calls.push(['play',i]);hooks.onState('playing');},pause(){this.phase='paused';calls.push(['pause']);hooks.onState('paused');},seek(i,opts){this.index=i;calls.push(['seek',i,opts]);},setRate(rate){calls.push(['rate',rate]);},destroy(){calls.push(['destroy']);}};drivers.push(driver);return driver;},
 onReset:()=>calls.push(['reset']),onSegment:s=>calls.push(['segment',s.block]),onState:p=>calls.push(['phase',p]),onEnded:()=>calls.push(['ended']),onStepBoundary:d=>calls.push(['boundary',d]),onMedia:args=>calls.push(['media',args]),
 schedule:(fn,ms)=>{timers.set(++timer,{fn,ms});return timer;},cancelTimer:id=>timers.delete(id),defer:fn=>deferred.push(fn)});
 return {narration,drivers,calls,writes,session,deferred,timers,prefs};
}
test('narration rebuild resumes saved cursor, uses local Latin voice and persists range',()=>{
 const h=create(),n=h.narration;n.rebuild();assert.equal(n.language(),'es-419');
 assert.equal(n.voiceOptions().preferred.voiceURI,'cl');
 assert.deepEqual(h.calls.find(c=>c[0]==='seek'),['seek',1,{within:4}]);
 const d=h.drivers[0];d.hooks.onSegment(d.queue[1]);d.hooks.onRange(d.queue[1],5);
 assert.deepEqual(h.writes.at(-1).anchor,{block:'b1',offset:5});
 assert.equal(n.seekAnchor({block:'b1',offset:8}),true);
 assert.equal(n.seekAnchor({block:'unknown',offset:0}),false);
});
test('old driver events and queued completion are ignored after rebuild or destroy',()=>{
 const h=create(),n=h.narration;n.rebuild();const old=h.drivers[0];
 old.phase='ended';old.hooks.onState('ended');assert.equal(h.deferred.length,1);
 n.rebuild();const before=h.calls.length,writes=h.writes.length;
 old.hooks.onSegment(old.queue[1]);old.hooks.onRange(old.queue[1],9);h.deferred[0]();
 assert.equal(h.calls.length,before);assert.equal(h.writes.length,writes);
 const current=h.drivers[1];current.phase='ended';current.hooks.onState('ended');h.deferred[1]();
 assert.deepEqual(h.calls.at(-1),['ended']);
 n.destroy();const final=h.calls.length;current.hooks.onState('playing');assert.equal(h.calls.length,final);
});
test('step boundary and cancellable sleep use ports without owning DOM',()=>{
 const h=create(),n=h.narration;n.rebuild();h.drivers[0].index=0;n.step(-1);
 assert.deepEqual(h.calls.at(-1),['boundary',-1]);assert.equal(n.toggleSleep(),true);
 assert.equal([...h.timers.values()][0].ms,900000);assert.equal(n.toggleSleep(),false);assert.equal(h.timers.size,0);
 n.toggleSleep();[...h.timers.values()][0].fn();assert.ok(h.calls.some(c=>c[0]==='pause'));n.destroy();
});
