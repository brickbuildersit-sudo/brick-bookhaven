import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {POINTS,FOOTPRINTS,collisionAt,perspectiveForCat,chairRoute,segmentCollision} from '../prototype/scene-world.mjs';
test('R8 prop geometry matches revised visual anchors',()=>{
 const authored=JSON.parse(fs.readFileSync(new URL('../prototype/scene-layout.json',import.meta.url)));assert.deepEqual(authored.chair,{height:175,x:111,y:405});assert.deepEqual(authored.telescope,{asset:'props/telescope_3q',flip:true,height:134,x:405,y:295});assert.equal(authored.candle,false);
 assert.deepEqual(POINTS.chair,{x:121,y:345});assert.equal(perspectiveForCat(345,true),.68);
 assert.deepEqual(FOOTPRINTS.find(x=>x.name==='chair'),{name:'chair',x1:30,y1:374,x2:193,y2:410,config:'chair'});
 assert.deepEqual(FOOTPRINTS.find(x=>x.name==='telescope'),{name:'telescope',x1:375,y1:270,x2:438,y2:307,config:'telescope'});
 assert(!FOOTPRINTS.some(x=>x.name==='candle'));assert.equal(collisionAt(438,389,{candle:true}),null);
 assert.equal(collisionAt(405,295,{telescope:true}),'telescope');
 assert.equal(collisionAt(405,295,{telescope:false}),null);
});
test('geometry-only future path remains valid; no animation approval',()=>{
 const start={x:367.1373801916933,y:456.40255591054313},route=chairRoute(start);assert(route);
 let p=start;for(const s of route){if(s.kind==='walk')assert.equal(segmentCollision(p,s.to),null);p=s.to;}
 assert.deepEqual(p,POINTS.chair);
});
