import test from 'node:test';
import assert from 'node:assert/strict';
import {fitTextPage,blockIntervals,priorAnchor} from '../../prototype/reader-pagination.mjs';
const blocks=[{id:'a',text:'One two three four'},{id:'b',text:'Next text'}];
function surface(){let rows=[];return {append:(b,start,end)=>rows.push(b.text.slice(start,end)),removeLast:()=>rows.pop(),height:()=>rows.join('').length,count:()=>rows.length,rows:()=>rows};}
test('pagination splits at same word boundaries and does not mutate document',()=>{
 const view=surface(),before=structuredClone(blocks);
 const next=fitTextPage(blocks,{block:'a',offset:0},7,view);
 assert.deepEqual(view.rows(),['One two ']);assert.deepEqual(next,{block:'a',offset:8});assert.deepEqual(blocks,before);
});
test('minimum one character fallback and prior anchor behavior',()=>{
 const view=surface();const next=fitTextPage(blocks,{block:'a',offset:0},-1,view);
 assert.equal(view.rows()[0],'O');assert.equal(next.offset,1);
 assert.deepEqual(priorAnchor(blocks,{block:'b',offset:0},[]),{block:'a',offset:0});
 assert.deepEqual(priorAnchor(blocks,{block:'b',offset:4},[]),{block:'b',offset:0});
});
test('segment boundaries preserve text, speaking and notes without generating HTML',()=>{
 const result=blockIntervals(blocks[0],0,7,[{block:'a',start:1,end:4}],[{block:'a',start:0,end:3}],{block:'a',start:3,end:7});
 assert.equal(result.map(r=>r.text).join(''),'One two');assert.ok(result.some(r=>r.highlight));assert.ok(result.some(r=>r.speaking));
});
