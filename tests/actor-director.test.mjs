import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createActorDirector} from '../prototype/actor-director.mjs';
import {collisionAt} from '../prototype/scene-world.mjs';
const clips=JSON.parse(fs.readFileSync(new URL('../motion-assets/flow-manifest.json',import.meta.url))).clips;
function fixture(overrides={}){
 const events=[],collisions=[],messages=[],pins=[];const config={motion:false,chair:true,window:true,telescope:true,decorItems:{}};
 const clock={time:0,visible:true,decor:false,outfit:'gryffindor-base'};
 const director=createActorDirector({getConfig:()=>config,getOutfit:()=>clock.outfit,
  hasClip:key=>Boolean(clips[key]),clipInfo:key=>clips[key],clipDuration:(key,fallback)=>clips[key]?clips[key].count/clips[key].fps:fallback,
  preloadClip:async()=>true,preloadClips:async()=>true,missing:key=>events.push({name:'asset-missing',key}),msg:value=>messages.push(value),event:(name,value)=>events.push({name,...value}),refreshPins:keys=>pins.push(keys),
  onCollision:value=>collisions.push(value),isRoomVisible:()=>clock.visible,isDecorActive:()=>clock.decor,setChair:value=>{config.chair=value;},...overrides});
 const step=async seconds=>{for(let i=0;i<Math.round(seconds/.05);i++){clock.time+=.05;director.update(clock.time,.05);await Promise.resolve();await Promise.resolve();}};
 return {director,clock,step,events,collisions,messages,config,pins};
}
test('approved coffee action is serialized; latest deliberate request waits for completion',async()=>{
 const {director,step,events}=fixture();
 assert.equal(await director.startGesture('drink'),true);assert.equal(director.snapshot().mode,'drink');
 assert.equal(await director.startGesture('page'),true);assert.equal(await director.startGesture('page'),false);
 assert.equal(director.snapshot().queuedAction,'page');await step(12);
 assert.equal(director.snapshot().mode,'read');assert.deepEqual(events.filter(e=>e.name.startsWith('massiel:')).map(e=>e.name),['massiel:drink','massiel:read','massiel:page','massiel:read']);
});
test('pet reserves route, arrives, asks, contacts with approved geometry, returns and sleeps',async()=>{
 const {director,step,events,collisions}=fixture();const home=director.snapshot().cat;
 assert.equal(director.pairApproved(),true);assert.equal(await director.startGesture('pet'),true);
 await step(35);const final=director.snapshot();
 assert.equal(final.petRequested,false);assert.equal(final.cat.state,'sleep');assert.deepEqual([final.cat.x,final.cat.y],[home.x,home.y]);assert.deepEqual(collisions,[]);
 const names=events.map(e=>e.name),expected=['contact:reserved','contact:settled','contact:reach','contact:begin','contact:end','contact:home-rest','contact:flow-end'];
 let prev=-1;for(const name of expected){const index=names.indexOf(name);assert.ok(index>prev,name);prev=index;}
 const touch=events.find(e=>e.name==='contact:begin');assert.equal(touch.contactReady,true);assert.equal(collisionAt(touch.cat.x,touch.cat.y,{}),null);
});
test('cancelled route cannot resume from late decode, releases contact reservation and does not move',async()=>{
 let release;const pending=new Promise(resolve=>{release=resolve;});
 const {director,step,events}=fixture({preloadClips:()=>pending});
 const before=director.snapshot().cat;const attempt=director.startGesture('pet');await Promise.resolve();assert.ok(director.snapshot().route);director.cancelRoute();release(true);assert.equal(await attempt,false);await step(5);
 assert.deepEqual([director.snapshot().cat.x,director.snapshot().cat.y],[before.x,before.y]);assert.equal(director.snapshot().petRequested,false);assert.ok(!events.some(e=>e.name==='contact:begin'));
});
test('unsupported depth chair route does not teleport cat or remove furniture incorrectly',async()=>{
 const {director,events,config}=fixture();const before=director.snapshot().cat;
 assert.equal(await director.requestChair(),false);assert.deepEqual(director.snapshot().cat,before);assert.ok(events.some(e=>e.name==='route:blocked'));assert.equal(config.chair,true);
 assert.equal(director.requestChairVisibility(false),true);assert.equal(config.chair,false);assert.deepEqual(director.snapshot().cat,before);
});
test('detached snapshots cannot mutate actor state',()=>{const {director}=fixture();const snapshot=director.snapshot();snapshot.cat.x=0;snapshot.petPoint.x=0;snapshot.contactHome.x=0;assert.notEqual(director.snapshot().cat.x,0);assert.notEqual(director.snapshot().petPoint.x,0);assert.notEqual(director.snapshot().contactHome.x,0);});