import test from 'node:test';
import assert from 'node:assert/strict';
import {cabinetRadialLayout} from '../../prototype/radial-layout.mjs';
for(const width of [150,160,228.75,350]){
 for(const count of [3,4]){
  test(`cabinet ${width}px, ${count} actions remain symmetric and above shelf`,()=>{
   const height=width*1482/904,x=width/2,y=height*99/1482,offset=58,margin=25;
   const {center,points,radius}=cabinetRadialLayout({width,height,x,y,count,offset});
   assert.equal(center.x,x);assert.equal(center.y,y);assert.ok(radius>=46);
   for(let i=0;i<points.length;i++){
    const a=points[i],b=points[points.length-1-i];assert.ok(Math.abs(a.x+b.x-2*x)<1e-9&&Math.abs(a.y-b.y)<1e-9);
    assert.ok(a.x>=margin-.001&&a.x<=width-margin+.001&&a.y>=-offset+margin-.001);
    assert.ok(a.y+22<=height*.17);assert.ok(points.slice(i+1).every(q=>Math.hypot(a.x-q.x,a.y-q.y)>=46-.001));
   }
  });
 }
}
