import test from 'node:test';
import assert from 'node:assert/strict';
import {POINTS,collisionAt,segmentCollision,walkSegments,chairRoute,exitChairRoute,depthForCat} from '../prototype/scene-world.mjs';
const conf={chair:true,telescope:true,candle:true};
function verifyWalks(start,segments){
 let from=start;
 for(const s of segments){
  if(s.kind==='walk'){
   assert.equal(segmentCollision(from,s.to,conf),null,JSON.stringify({from,s}));
   if((from.y>=407)!==(s.to.y>=407)){
    const q=(407-from.y)/(s.to.y-from.y),x=from.x+(s.to.x-from.x)*q;
    assert(x>=330,'depth crossing must use east aisle, x='+x);
   }
  }else if(s.kind==='jump'||s.kind==='land'){
   for(let i=0;i<=20;i++){const y=from.y+(s.to.y-from.y)*i/20;assert.equal(depthForCat(y,s.kind,s.chair,s.kind==='jump'),'behind');}
  }
  from=s.to;
 }
}
test('chair path uses far-side aisle and an explicit seat transfer',()=>{
 const route=chairRoute(POINTS.catHome,conf);assert(route);
 verifyWalks(POINTS.catHome,route);assert.equal(route.at(-2).kind,'jump');assert.equal(route.at(-2).direction,'up');assert.deepEqual(route.at(-1).to,POINTS.chair);
 assert.equal(chairRoute(POINTS.catHome,{...conf,chair:false}),null);
});
test('descent is a jump, rear-to-front walking uses the east aisle, not Massiel',()=>{
 let route=exitChairRoute('pet',conf);assert(route);assert.equal(route[0].kind,'jump');assert.equal(route[0].direction,'down');verifyWalks(POINTS.chair,route);assert.deepEqual(route.at(-1).to,POINTS.pet);
 assert.equal(walkSegments(POINTS.chair,'pet',conf),null);
});
test('footprint collision rejects direct crossing and occupied furniture',()=>{
 assert.equal(collisionAt(183,458,conf),'massiel');
 assert.equal(collisionAt(111,390,conf),'chair');
 assert.equal(segmentCollision({x:340,y:454},{x:70,y:454},conf),'massiel');
 assert.equal(walkSegments({x:183,y:458},POINTS.pet,conf),null);
});
test('normal explore path and return never cross depth through actor',()=>{
 verifyWalks(POINTS.catHome,walkSegments(POINTS.catHome,'rightBack',conf));
 verifyWalks(POINTS.rightBack,walkSegments(POINTS.rightBack,'catHome',conf));
});
