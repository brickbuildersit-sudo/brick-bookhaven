import test from 'node:test';import assert from 'node:assert/strict';
import {inspectCoverPixels,qualifiesAsBack,qualifiesAsFront} from '../../prototype/cover-processing.mjs';
function synthetic(w,h,draw){const p=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4;p.set(draw(x,y),i);}return p;}
test('trims continuous near-white bands, leaves meaningful artwork undistorted, derives dark paint hue',()=>{
 const w=100,h=140,p=synthetic(w,h,(x,y)=>x>=10&&x<90&&y>=12&&y<128?[20,48,75,255]:[250,249,248,255]);
 assert.deepEqual(inspectCoverPixels(p,w,h),{x:10,y:12,width:80,height:116,color:'#14304b',artRatio:1,chromaRatio:1});
});
test('does not trim across nonwhite edge details or stretch a sparsely printed sheet',()=>{
 const p=synthetic(100,140,(x,y)=>x===0&&y>30&&y<120?[40,20,30,255]:[250,250,250,255]);
 const a=inspectCoverPixels(p,100,140);assert.equal(a.x,0);assert.ok(a.width>=55&&a.height>=77);
});
test('rear policy rejects single front, copyright, ordinary text, and uncertified opaque illustration',()=>{
 assert.equal(qualifiesAsBack({pageCount:1,label:'Contraportada',artRatio:1}),false);
 assert.equal(qualifiesAsBack({pageCount:4,text:'Copyright © 2026\nISBN 978-1-1234-5678-9\nTodos los derechos reservados',artRatio:.4,chromaRatio:.2}),false);
 assert.equal(qualifiesAsBack({pageCount:4,text:'Fin de la novela',artRatio:.11,chromaRatio:0}),false);
 assert.equal(qualifiesAsBack({pageCount:4,text:'',artRatio:1,chromaRatio:1}),false);
 assert.equal(qualifiesAsBack({pageCount:4,text:'Contraportada\nUna novela...',artRatio:1,chromaRatio:.6}),true);
 assert.equal(qualifiesAsBack({pageCount:4,text:'ISBN 978-1-1234-5678-9\nUna novela...',artRatio:.8,chromaRatio:.5}),true);
});
test('front policy keeps explicit title or artwork; ordinary text not mistaken for cover',()=>{
 assert.equal(qualifiesAsFront({text:'Capítulo primero\nTexto de novela',artRatio:.07}),false);
 assert.equal(qualifiesAsFront({text:'El atlas\nPortada',artRatio:.07}),true);
 assert.equal(qualifiesAsFront({artRatio:.9,chromaRatio:.2}),true);
});
