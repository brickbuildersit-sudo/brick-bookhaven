import test from 'node:test';
import assert from 'node:assert/strict';
import {waitForVisibleFrame} from '../labs/native-durable-media/game-vertical/visible-frame-readiness.mjs';
class Surface{
 constructor(){this.listeners=new Map();this.hidden=false;}
 addEventListener(name,fn){if(!this.listeners.has(name))this.listeners.set(name,new Set());this.listeners.get(name).add(fn);}
 removeEventListener(name,fn){this.listeners.get(name)?.delete(fn);}
 emit(name){for(const fn of [...(this.listeners.get(name)??[])])fn();}
 count(){return [...this.listeners.values()].reduce((a,b)=>a+b.size,0);}
}
function fixture({hidden=false}={}){
 let time=0,id=0,ready=false,calls=0;const timers=new Map(),document=new Surface(),window=new Surface();document.hidden=hidden;
 const advance=ms=>{const until=time+ms;while(true){const next=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];if(!next||next[1].at>until)break;const [key,{at,fn}]=next;timers.delete(key);time=at;fn();}time=until;};
 const promise=waitForVisibleFrame({document,window,ready:()=>{calls++;return ready;},now:()=>time,schedule:(fn,delay)=>{timers.set(++id,{fn,at:time+delay});return id;},cancel:key=>timers.delete(key)}).then(()=>({ok:true}),e=>({ok:false,error:e.message}));
 return {promise,advance,document,window,timers,calls:()=>calls,ready:()=>{ready=true;},hide:()=>{document.hidden=true;document.emit('visibilitychange');},show:()=>{document.hidden=false;document.emit('visibilitychange');},clean:()=>{assert.equal(document.count(),0);assert.equal(window.count(),0);assert.equal(timers.size,0);}};
}
test('continuous visible 15s fails closed and releases timer/listeners',async()=>{const f=fixture();f.advance(14999);assert.equal(f.timers.size,1);f.advance(1);assert.deepEqual(await f.promise,{ok:false,error:'Native game frame not ready'});f.clean();});
test('hidden 30s never polls; visible frame succeeds on resume only',async()=>{const f=fixture({hidden:true});f.advance(30000);f.ready();assert.equal(f.calls(),0);assert.equal(f.timers.size,0);f.show();assert.deepEqual(await f.promise,{ok:true});f.clean();});
test('foreground budget is cumulative, not reset by background transition',async()=>{const f=fixture();f.advance(10000);f.hide();f.advance(100000);assert.equal(f.timers.size,0);f.show();f.advance(4999);assert.equal(f.timers.size,1);f.advance(1);assert.deepEqual(await f.promise,{ok:false,error:'Native game frame not ready'});f.clean();});
test('pagehide even when hidden aborts with no future stale poll',async()=>{const f=fixture({hidden:true});f.window.emit('pagehide');f.show();f.advance(60000);assert.deepEqual(await f.promise,{ok:false,error:'Native game frame navigation ended'});assert.equal(f.calls(),0);f.clean();});
test('actual readiness condition must become true while visible',async()=>{const f=fixture();f.advance(100);f.ready();f.advance(100);assert.deepEqual(await f.promise,{ok:true});f.clean();});
test('false frame after 15s hidden still has only 15s visible allowance',async()=>{const f=fixture({hidden:true});f.advance(60000);f.show();f.advance(15000);assert.deepEqual(await f.promise,{ok:false,error:'Native game frame not ready'});f.clean();});
test('invalid budget or readiness predicate rejected rather than hanging',()=>{assert.throws(()=>waitForVisibleFrame({ready:()=>true,budgetMs:NaN}),/Invalid visible frame oracle/);assert.throws(()=>waitForVisibleFrame({ready:null}),/Invalid visible frame oracle/);});
test('invalid initial clock rejects and cleans listeners without scheduling',async()=>{const document=new Surface(),window=new Surface();await assert.rejects(waitForVisibleFrame({document,window,ready:()=>false,now:()=>NaN,schedule:()=>{throw Error('must not schedule');}}),/Invalid frame clock/);assert.equal(document.count(),0);assert.equal(window.count(),0);});
test('readiness predicate exceptions reject and clean listeners',async()=>{const document=new Surface(),window=new Surface();await assert.rejects(waitForVisibleFrame({document,window,ready:()=>{throw Error('bad frame');},now:()=>0}),/bad frame/);assert.equal(document.count(),0);assert.equal(window.count(),0);});
