import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {walkHeading,walkCalibration,walkKinematics,walkFrame,groundYOffset,unsupportedRoute} from '../prototype/locomotion.mjs';
import {chairRoute,exitChairRoute} from '../prototype/scene-world.mjs';
const info=JSON.parse(fs.readFileSync(new URL('../motion-assets/flow-manifest.json',import.meta.url))).clips['mushu/walk'];
test('audited lateral root rate from both paws, not guessed stride',()=>{
 const a=walkCalibration(info);assert(a);assert(Math.abs(a.profileStride-258.260869565)<.001);
 assert(Math.abs(a.profileSpeed-86.08695652)<.001);
 assert.equal(walkKinematics(info,.72).speed,a.profileSpeed*.72);
 assert.equal(walkFrame(info,a.cycleStride/4).frame,44);
 assert.equal(walkFrame(info,a.cycleStride).frame,35);
 assert.equal(walkCalibration({...info,sourceSha256:'unreviewed'}),null);
});
test('frame ground correction is translation only <= 3 world px',()=>{
 for(let i=0;i<72;i++)assert(Math.abs(groundYOffset(info,(i+.1)/72))<3);
});
test('actual chair ascent, descent and diagonal walking are gated, not faked',()=>{
 let start={x:367.1373801916933,y:456.40255591054313};
 assert.equal(walkHeading(start,{x:330,y:start.y}),'left');
 assert.equal(walkHeading(start,{x:330,y:318}),'away');
 assert.equal(unsupportedRoute([{kind:'walk',to:{x:330,y:start.y}}],start,info),null);
 assert(unsupportedRoute(chairRoute(start),start,info));
 assert(unsupportedRoute(exitChairRoute('catHome'),{x:123,y:334},info));
 assert(unsupportedRoute([{kind:'walk',to:{x:330,y:start.y}}],start,{count:72}));
});
