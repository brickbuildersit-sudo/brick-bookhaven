import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {CAT_HEIGHT,CAT_REST_HEIGHT,CAT_WALK_SCALE,loopSample,LOOP_EDGES} from '../../prototype/actor-polish.mjs';
import {walkKinematics,walkFrame} from '../../prototype/locomotion.mjs';
const m=JSON.parse(fs.readFileSync(new URL('../../motion-assets/flow-manifest.json',import.meta.url))).clips;
test('anatomy: seated small adult cat, body not resized per frame; scale matches gait',()=>{
 assert.equal(CAT_REST_HEIGHT,88);
 assert(CAT_REST_HEIGHT/250<.4);
 assert.equal(CAT_HEIGHT['mushu/walk'],CAT_HEIGHT['mushu/jump']);
 assert.equal(CAT_HEIGHT['mushu/ask'],CAT_REST_HEIGHT);
 assert.equal(CAT_HEIGHT['mushu/pet'],93); // tail dips lower than the actual 88 px seated body
 assert(CAT_HEIGHT['mushu/sleep']<CAT_HEIGHT['mushu/walk']);
 const a=walkKinematics(m['mushu/walk'],CAT_WALK_SCALE);
 assert(Math.abs(a.speed-49.643478260869564)<.001);
 assert.equal(walkFrame(m['mushu/walk'],a.stride,CAT_WALK_SCALE).frame,35);
});
test('loop edges return to next incoming cel rather than reset whole clip',()=>{
 for(const [key,e] of Object.entries(LOOP_EDGES)){
  const v=m[key],n=e.last-e.first+1-e.blend;
  const before=loopSample(key,v,(n-.001)/v.fps),after=loopSample(key,v,(n+.001)/v.fps);
  assert.equal(before.frame,e.last);
  assert.equal(before.blend.frame,e.first+e.blend-1);
  assert(before.blend.weight>.999);
  assert.equal(after.frame,e.first+e.blend);
  assert.equal(loopSample(key,v,2,false).blend,null);
 }
});
