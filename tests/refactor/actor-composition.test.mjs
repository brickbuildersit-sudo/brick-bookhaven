import test from 'node:test';
import assert from 'node:assert/strict';
import {composeActorLayers} from '../../prototype/actor-layer-compositor.mjs';
import {createActorBlendDirector} from '../../prototype/actor-blend-director.mjs';
function compose(state,usedPair=false){
 const layers=[],draws=[];
 composeActorLayers(state,{layer:x=>layers.push(x),mushu:()=>draws.push('cat'),chair:()=>draws.push('chair'),chairFront:()=>draws.push('front'),props:()=>draws.push('props'),massiel:()=>{draws.push('massiel');return usedPair;}});
 return {layers,draws};
}
test('rear, seat, front and paired contact retain exact occlusion order',()=>{
 assert.deepEqual(compose({depth:'behind',paired:false,onChair:false,transfer:false}).layers,['mushu-rear','chair','room-props','massiel']);
 assert.deepEqual(compose({depth:'behind',paired:false,onChair:true,transfer:false}).layers,['chair-back','mushu-rear','chair-front-occlusion','room-props','massiel']);
 assert.deepEqual(compose({depth:'front',paired:false,onChair:false,transfer:false}).layers,['chair-back','room-props','massiel','mushu-front']);
 assert.deepEqual(compose({depth:'front',paired:true,onChair:false,transfer:false},true).layers,['chair-back','room-props','pair-contact']);
});
test('blend director retains drink handoff duration and removes completed pins',()=>{
 let time=0,pins=0,options;
 const priorActors={massiel:{clip:'massiel/read',ready:true}},blends={massiel:null};
 const draw=createActorBlendDirector({blends,priorActors,clock:()=>time,ready:()=>true,renderClip:(clip,x,y,elapsed,opt)=>{options=opt;return {clip,ready:true};},ease:x=>x,refreshPins:()=>pins++});
 draw('massiel','massiel/drink',0,0,0);assert.equal(options.transition.weight,1);
 time=.06;draw('massiel','massiel/drink',0,0,.06);assert.equal(options.transition.weight,.5);
 time=.13;draw('massiel','massiel/drink',0,0,.13);assert.equal(options.transition,null);assert.equal(blends.massiel,null);assert.equal(pins,2);
 draw('massiel','pair/pet47',0,0,0);assert.equal(options.transition,null);
});
