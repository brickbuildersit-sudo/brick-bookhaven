import test from 'node:test';
import assert from 'node:assert/strict';
import {createSourcePageTurn} from '../prototype/source-page-turn.mjs';
function setup({effect=true}={}){
 const calls=[];let deliver,complete,active=true;
 const proxy=createSourcePageTurn({direction:1,source:{left:0,right:300},currentPage:3,getBoundaryPage:()=>new Promise(resolve=>{deliver=resolve;}),
 snapshot:part=>part?.sourcePage||3,onFinish:part=>calls.push(['finish',part?.sourcePage??null]),onSound:()=>calls.push(['sound']),isActive:()=>active,
 makeEffect:(a,b,dir,onDone)=>{calls.push(['effect',a,b,dir]);complete=onDone;return effect?{drag:(...p)=>calls.push(['drag',...p]),release:(...p)=>calls.push(['release',...p]),cancel:()=>onDone(false)}:null;}});
 return {proxy,calls,deliver:(n)=>deliver({sourcePage:n}),done:value=>complete(value),close:()=>{active=false;}};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));
test('fixed-page turn queues release until actual adjacent page is ready',async()=>{
 const h=setup();h.proxy.release(0,0,true);assert.deepEqual(h.calls,[]);
 h.deliver(4);await settle();assert.deepEqual(h.calls,[['effect',3,4,1],['release',0,0,true]]);
 h.done(true);h.done(true);assert.deepEqual(h.calls.at(-1),['finish',4]);assert.equal(h.calls.filter(c=>c[0]==='finish').length,1);
});
test('cancel and stale source prevent commit even after late async page',async()=>{
 const h=setup();h.proxy.cancel();h.deliver(4);await settle();assert.deepEqual(h.calls,[['finish',null]]);
 const wrong=setup();wrong.proxy.release(0,0,true);wrong.deliver(5);await settle();assert.deepEqual(wrong.calls,[['finish',null]]);
 const closed=setup();closed.close();closed.deliver(4);await settle();assert.deepEqual(closed.calls,[]);
});
test('page turn without available visual effect commits only explicit release',async()=>{
 const h=setup({effect:false});h.proxy.release(0,0,true);h.deliver(4);await settle();
 assert.deepEqual(h.calls,[['effect',3,4,1],['sound'],['finish',4]]);
 const none=setup({effect:false});none.deliver(4);await settle();assert.deepEqual(none.calls,[['effect',3,4,1],['finish',null]]);
});
