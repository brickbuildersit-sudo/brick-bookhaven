import test from 'node:test';
import assert from 'node:assert/strict';
import {createFireState} from '../../prototype/flame-field.mjs';
import {CLOUD_LAYERS,cloudSample} from '../../prototype/window-sky.mjs';
test('hearth extinguishes continuously, briefly smokes and eventually goes cold',()=>{
 const fire=createFireState();assert.equal(fire(0,true).flame,1);
 const trigger=fire(10,false);assert.equal(trigger.flame,1);assert.equal(trigger.embers,1);
 const mid=fire(10.47,false);assert.ok(mid.flame>0&&mid.flame<.65&&mid.smoke>.9);assert.ok(mid.light<trigger.light);
 const embers=fire(11.05,false);assert.equal(embers.flame,0);assert.ok(embers.embers>.7&&embers.smoke>.9);
 const dim=fire(14,false);assert.equal(dim.smoke,0);assert.ok(dim.embers>0&&dim.embers<.2);
 const cold=fire(17,false);assert.equal(cold.phase,'cold');assert.equal(cold.embers,0);assert.equal(cold.light,0);
});
test('partial extinction is continuous if toggled back and cold boot stays cold',()=>{
 const fire=createFireState();
 assert.equal(fire(0,false).phase,'cold');
 assert.equal(fire(1,true).flame,0);
 const lighting=fire(1.5,true);
 assert.ok(lighting.flame>.1&&lighting.flame<1);
 assert.ok(Math.abs(fire(1.501,false).flame-lighting.flame)<.004);
 assert.equal(fire(2,false,false).smoke,0);
 assert.equal(fire(3,true,false).light,1);
});
test('clouds use independent non-resetting advection; castle region is excluded',()=>{
 const values=(t)=>CLOUD_LAYERS.flatMap(layer=>Array.from({length:100},(_,i)=>cloudSample(layer,(i%10)*17, 8+Math.floor(i/10)*8,t)));
 const delta=(a,b)=>a.reduce((v,k,i)=>v+Math.abs(k-b[i]),0);
 const before=values(21),next=values(21.033),later=values(38),distant=values(142);
 assert.ok(delta(before,next)<.07);
 assert.ok(delta(before,later)>1);assert.ok(delta(before,distant)>1);
 for(const layer of CLOUD_LAYERS)assert.equal(cloudSample(layer,140,78,8),0);
 assert.notEqual(CLOUD_LAYERS[0].speed,CLOUD_LAYERS[1].speed);
});
