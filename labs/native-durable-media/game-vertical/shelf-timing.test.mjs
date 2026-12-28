import test from 'node:test';
import assert from 'node:assert/strict';
import {createShelfTiming} from './shelf-timing.mjs';
test('bounded fixed tags, no identifiers, single completion',()=>{
 let now=0;const out=[],p=createShelfTiming({now:()=>now,emit:(...v)=>out.push(v),limit:2});
 const stop=p.begin('lock-wait');now=20;stop();stop();p.add('private-book-id',100);p.add('lock-wait',40);
 assert.deepEqual(out,[['lock-wait',2,60,40]]);
});
test('independent overlapping queue and render phases',()=>{
 let now=0;const out=[],p=createShelfTiming({now:()=>now,emit:(...v)=>out.push(v)});
 const lock=p.begin('lock-wait');now=12;const queue=p.begin('queue-wait');now=20;lock();now=55;queue();
 p.add('raf-gap',80);p.add('room-draw',30);p.add('longtask',Infinity);p.flush();p.flush();
 assert.deepEqual(out,[['lock-wait',1,20,20],['queue-wait',1,43,43],['raf-gap',1,80,80],['room-draw',1,30,30]]);
});
