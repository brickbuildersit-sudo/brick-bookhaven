import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoomAudioDirector} from '../../prototype/room-audio-director.mjs';
test('room audio tracks exact window cadence and stops flap when hidden',()=>{
 const events=[],scenes=[],director=createRoomAudioDirector({cue:(name,detail)=>events.push([name,detail]),setScene:state=>scenes.push(state)});
 const config={window:true,fire:true},ws={amount:.33,flightPoint:{x:20,y:30},transit:.4,flight:'inside',clock:0};
 director.update(0,ws,config,true);director.update(.04,{...ws,clock:.04},config,true);
 assert.equal(scenes.length,1);assert.equal(scenes[0].windowAmount,.35);assert.equal(events.length,1);
 director.update(1,{...ws,clock:1},config,true);assert.equal(events.length,2);
 director.update(1.1,ws,config,false);director.update(1.2,ws,config,false);
 assert.deepEqual(events.map(x=>x[0]),['snitch:flap','snitch:flap','snitch:stop']);
});
