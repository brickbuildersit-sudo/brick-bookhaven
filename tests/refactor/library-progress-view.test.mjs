import test from 'node:test';
import assert from 'node:assert/strict';
import {progressPresentation} from '../../prototype/library-progress-view.mjs';
const state={source:'local',busy:true,total:3,done:1,failed:0,cancelled:0,currentTitle:'One'};
test('progress presentation preserves pause/cancel, network state, indeterminate and completion',()=>{
 const active=progressPresentation(state,0);
 assert.equal(active.label,'Importando 1 de 3');assert.equal(active.percent,'33%');assert.equal(active.value,1);
 assert.deepEqual(active.controls.map(x=>x.id),['pause','cancel']);
 const network=progressPresentation({...state,source:'drive',paused:true,networkPaused:true,message:'Sin Wi-Fi'},0);
 assert.equal(network.label,'Sin Wi-Fi');assert.equal(network.controls[0].id,'resume');
 const pending=progressPresentation({...state,pauseRequested:true},0);assert.equal(pending.controls[0].disabled,true);
 const complete=progressPresentation({...state,busy:false,done:3},1000);
 assert.equal(complete.complete,true);assert.equal(complete.timeout,2000);assert.equal(complete.hidden,false);
 assert.equal(progressPresentation({...state,busy:false,done:3},3000).hidden,true);
 assert.equal(progressPresentation({...state,total:0},0).value,null);
});
