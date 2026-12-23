import {test} from 'node:test';import assert from 'node:assert/strict';import {radialLayout,themeFor,RADIAL_THEMES} from '../../prototype/radial-layout.mjs';
test('every object and action fits within mobile room and minimum hit sizes',()=>{
 for(const [width,height] of [[320,380],[393,467],[480,570]])for(const [x,y] of [[0,0],[width,0],[0,height],[width,height],[width*.5,height*.5],[width*.13,height*.63],[width*.9,height*.4]])for(const n of [1,2,3,4,7]){
  const result=radialLayout({width,height,x,y,count:n});
  assert.equal(result.points.length,n);
  for(const [i,p] of result.points.entries()){
   assert(p.x>=25&&p.x<=width-25&&p.y>=25&&p.y<=height-25,JSON.stringify({width,height,x,y,n,p}));
   assert(Math.hypot(p.x-result.center.x,p.y-result.center.y)>=46);
   for(const q of result.points.slice(0,i))assert(Math.hypot(p.x-q.x,p.y-q.y)>=45.99);
  }
 }
});
test('house palettes distinct; casual and unknown pack use neutral',()=>{assert.equal(new Set(Object.values(RADIAL_THEMES).map(t=>t.face)).size,5);assert.deepEqual(themeFor('unknown'),themeFor('casual'));assert.equal(themeFor('ravenclaw').face,'#224d80');});
