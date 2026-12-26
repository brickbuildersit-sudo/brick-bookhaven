import test from 'node:test';
import assert from 'node:assert/strict';
import {directionalClip,routeClipKeys} from '../../prototype/actor-route-plan.mjs';
const manifest={'mushu/walk':{facing:'left',mirrorSafe:false},'mushu/walk_right':{},'mushu/jump':{facing:'left',includesLanding:true},'mushu/idle':{}};
const hasClip=key=>Object.hasOwn(manifest,key),clipInfo=key=>manifest[key];
test('uses explicit directional clip and refuses unapproved mirroring',()=>{
  assert.equal(directionalClip('walk','right',hasClip,clipInfo),'mushu/walk_right');
  assert.equal(directionalClip('walk','right',key=>key==='mushu/walk',clipInfo),null);
  assert.equal(directionalClip('jump','right',hasClip,clipInfo),'mushu/jump');
});
test('route keeps authored landing frame and deduplicates clip pins',()=>{
  const segments=[{kind:'walk',to:{x:6}},{kind:'jump',to:{x:0}},{kind:'land',to:{x:0}}];
  const calls=[];
  assert.deepEqual(routeClipKeys(segments,{x:0,facing:'left'},{hasClip,clipInfo,missing:key=>calls.push(key)}),['mushu/walk_right','mushu/jump']);
  assert.equal(segments[2].holdTerminal,true);assert.equal(segments[2].clip,'mushu/jump');assert.deepEqual(calls,[]);
});
test('unsupported authored transitions fail without pretending movement is possible',()=>{
  assert.equal(routeClipKeys([{kind:'rise',to:{x:0}}],{x:0,facing:'left'},{hasClip,clipInfo,missing:()=>{}}),null);
});
