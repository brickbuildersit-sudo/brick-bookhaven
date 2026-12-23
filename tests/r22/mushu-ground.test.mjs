import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {MUSHU_GROUND_CALIBRATION,mushuGroundAnchor} from '../../prototype/mushu-ground-calibration.mjs';
import {CAT_HEIGHT,CAT_WALK_SCALE} from '../../prototype/actor-polish.mjs';
import {walkCalibration,walkKinematics} from '../../prototype/locomotion.mjs';
const json=p=>JSON.parse(fs.readFileSync(new URL(p,import.meta.url),'utf8'));
const manifest=json('../../motion-assets/flow-manifest.json').clips;
const audit=json('../../captures/r22/mushu-contact-audit.json');
const key=n=>'mushu/'+n;
test('all 720 original atlas cels, calibrated contact or intentionally preserved flight',()=>{
 assert.equal(Object.keys(audit).length,10);
 assert.equal(Object.values(audit).reduce((n,v)=>n+v.count,0),720);
 for(const [k,v] of Object.entries(audit)){
  const m=manifest[k],c=MUSHU_GROUND_CALIBRATION[k];
  assert.equal(c.sourceSha256,m.sourceSha256);
  assert.equal(c.groundRows.length,m.count);
  assert(Object.isFrozen(c.groundRows));
  assert.equal(CAT_HEIGHT[k],v.displayHeightAfter);
  for(let i=0;i<m.count;i++){
   assert.deepEqual(mushuGroundAnchor(k,m,i),[k==='mushu/sleep'?m.anchor[0]-9.5*155/54:m.anchor[0],v.groundRows[i]]);
   if(k===key('jump'))assert.equal(v.groundRows[i],m.anchor[1]);
   else if(k!==key('walk'))assert.equal(v.groundRows[i],v.bodyBottom[i]);
  }
  if(k!==key('jump'))assert.equal(v.afterMaxAdjacentContactJumpPx,0);
 }
 assert.equal(audit[key('rest_to_sleep')].beforeMaxAdjacentContactJumpPx,11.937);
 assert.deepEqual(audit[key('rest_to_sleep')].groundRows.slice(40,43),[193,166,149]);
 assert.equal(MUSHU_GROUND_CALIBRATION[key('pet')].groundRows[0],250);
});
test('same posture endpoints remain in proportion to seated Massiel (no body scaling per frame)',()=>{
 const pairs=[['idle','ask'],['ask','pet'],['pet','idle'],['idle','rise'],['rise','walk'],['walk','sit'],['sit','idle'],['idle','rest_to_sleep'],['rest_to_sleep','sleep'],['sleep','wake'],['wake','idle']];
 for(const [a,b] of pairs){
  const h1=audit[key(a)].afterBodyHeightEndpointsPx[1],h2=audit[key(b)].afterBodyHeightEndpointsPx[0];
  assert(Math.abs(h1-h2)<=4,`${a} -> ${b}: ${h1} vs ${h2}`);
  assert(Math.max(h1,h2)/250<.4);
 }
});
test('walk retains exact known planted-foot rows and stride speed',()=>{
 const k=key('walk'),m=manifest[k],g=walkCalibration(m);
 assert.deepEqual(MUSHU_GROUND_CALIBRATION[k].groundRows,g.baseline);
 const a=walkKinematics(m,CAT_WALK_SCALE);
 assert(Math.abs(a.speed-49.643478260869564)<1e-9);
 assert(Math.abs(a.stride/a.speed-36/24)<1e-9);
});
test('metadata mismatch or unsupported non-cat clip never changes source anchors',()=>{
 const k=key('sit'),m=manifest[k];
 for(const changed of [{...m,sourceSha256:'wrong'},{...m,w:0},{...m,h:0},{...m,count:1}]){
  assert.equal(mushuGroundAnchor(k,changed,0),changed.anchor);
 }
 for(const f of [-1,72,1.5,NaN])assert.equal(mushuGroundAnchor(k,m,f),m.anchor);
 assert.equal(mushuGroundAnchor('massiel/read',m,0),m.anchor);
});
