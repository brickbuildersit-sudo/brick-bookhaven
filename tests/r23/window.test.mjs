import test from 'node:test';import assert from 'node:assert/strict';import {createWindowInteraction} from '../../prototype/window-interaction.mjs';
const tick=(m,s,enabled=true)=>{for(let i=0;i<Math.ceil(s*60);i++)m.step(1/60,enabled)};
test('explicit release only: opening, admission, close, reopen indefinitely, release',()=>{
 const events=[],m=createWindowInteraction({emit:e=>events.push(e)});tick(m,5);assert.equal(m.snapshot().flight,'outside');assert(!m.release());
 m.toggle();tick(m,3.5);assert.equal(m.snapshot().flight,'inside');tick(m,35);assert.equal(m.snapshot().flight,'inside');
 m.toggle();tick(m,1.1);assert.equal(m.snapshot().phase,'closed');assert(!m.release());tick(m,35);assert.equal(m.snapshot().flight,'inside');
 m.toggle();tick(m,1.2);assert.equal(m.snapshot().phase,'open');tick(m,35);assert.equal(m.snapshot().flight,'inside');
 assert(m.snapshot().canRelease);assert(m.release());assert(!m.release());tick(m,4);assert.equal(m.snapshot().flight,'outside');
 assert.equal(events.filter(e=>e==='snitch:entering').length,1);assert.equal(events.filter(e=>e==='snitch:release-requested').length,1);assert.equal(events.filter(e=>e==='snitch:exiting').length,1);
});
test('closing while crossing waits rather than shearing ball',()=>{const m=createWindowInteraction();m.toggle();tick(m,1);assert.equal(m.snapshot().flight,'entering');m.toggle();tick(m,1);assert(m.snapshot().amount>=.85);tick(m,2);assert.equal(m.snapshot().phase,'closed');m.toggle();tick(m,1);assert(m.release());tick(m,.15);m.toggle();assert(m.snapshot().closePending);tick(m,5);assert.equal(m.snapshot().phase,'closed');assert.equal(m.snapshot().flight,'outside')});
test('flight path has bounded speed and continuous motion over multiple phases',()=>{
 const m=createWindowInteraction();m.toggle();let prev=null,max=0,insideMax=0;for(let i=0;i<3000;i++){if(i===2200)assert(m.release());m.step(1/60);const s=m.snapshot();if(s.flightPoint){assert(s.flightPoint.x>=125&&s.flightPoint.x<=435);assert(s.flightPoint.y>=48&&s.flightPoint.y<=205);if(prev){const d=Math.hypot(s.flightPoint.x-prev.x,s.flightPoint.y-prev.y)*60;max=Math.max(max,d);if(s.flight==='inside')insideMax=Math.max(insideMax,d);}prev=s.flightPoint;}else prev=null;if(['entering','exiting'].includes(s.flight))assert(s.amount>=.85)}
 console.log({max,insideMax});assert(insideMax<65);assert(max<160);assert.equal(m.snapshot().flight,'outside');
});
test('disabled window clears all state; open restore does not spawn spontaneously',()=>{const m=createWindowInteraction({initialOpen:true});tick(m,6);assert.equal(m.snapshot().flight,'outside');m.toggle();tick(m,1);m.toggle();tick(m,4);assert.equal(m.snapshot().flight,'inside');tick(m,.1,false);assert.equal(m.snapshot().flight,'outside');assert.equal(m.snapshot().phase,'closed');assert(!m.release())});
