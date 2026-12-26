import test from 'node:test';
import assert from 'node:assert/strict';
import {createPreparedPageSession} from '../prototype/prepared-page-session.mjs';
const part=n=>({blocks:[{id:'p'+n}],language:'en'});
function fixture(overrides={}){
 const loaded=[],pages=[],errors=[];
 const session=createPreparedPageSession({total:3,textPages:[1,3],language:'es',initialPage:1,getPage:async n=>{loaded.push(n);return part(n);},getAnchor:()=>({block:'p1',offset:5}),visibleBlocks:p=>p.blocks,onBegin:()=>{},onPage:p=>pages.push(p),onError:e=>errors.push(e),...overrides});
 return {session,loaded,pages,errors};
}
test('fixed source page and prefetched neighbor, saved anchors only on matching page',async()=>{
 const {session,loaded,pages}=fixture();
 await session.show(session.page);assert.equal(session.page,1);assert.deepEqual(pages[0].initial,{block:'p1',offset:5});assert.equal(pages[0].part.language,'es');
 const adjacent=await session.peekBoundary(1);assert.deepEqual(loaded,[1,2]);assert.equal(adjacent.blocks[0].id,'p2');
 await session.show(2,{direction:1,sourceDoc:adjacent});assert.equal(session.page,2);assert.equal(pages[1].hasText,false);assert.deepEqual(pages[1].initial,{block:'p2',offset:0});
 await session.jump(99,{anchor:{block:'p3',offset:7}});assert.equal(session.page,3);assert.equal(pages[2].initial.offset,7);assert.equal(session.move(1,{}),false);
 session.destroy();assert.equal(session.move(-1,{}),false);
});
test('stale async navigation and destroyed reader do not mount old pages',async()=>{
 let complete;const slow=new Promise(resolve=>{complete=resolve});
 const {session,pages}=fixture({getPage:n=>n===1?slow:Promise.resolve(part(n))});
 const first=session.show(1);await session.show(3,{sourceDoc:part(3)});complete(part(1));assert.equal(await first,false);assert.deepEqual(pages.map(p=>p.number),[3]);
 session.destroy();assert.equal(await session.show(2),false);assert.deepEqual(pages.map(p=>p.number),[3]);
});
test('missing prepared page triggers error without replacing committed location',async()=>{
 const {session,errors,pages}=fixture({getPage:async()=>null});
 assert.equal(await session.show(2),false);assert.equal(session.page,1);assert.equal(errors.length,1);assert.equal(pages.length,0);session.destroy();
});
test('prepared page presentation retains invocation options across asynchronous loading',async()=>{
 let resolvePage;const slow=new Promise(resolve=>{resolvePage=resolve;});
 const {session,pages}=fixture({getPage:()=>slow});
 const options={anchor:{block:'p2',offset:5},audio:true,autoplay:false,direction:1,chrome:false};
 const pending=session.show(2,options);
 Object.assign(options,{anchor:null,audio:false,autoplay:true,direction:-1,chrome:true});
 resolvePage(part(2));assert.equal(await pending,true);
 assert.deepEqual(pages[0].initial,{block:'p2',offset:5});
 assert.equal(pages[0].audio,true);assert.equal(pages[0].autoplay,false);assert.equal(pages[0].chrome,false);
 session.destroy();
});
