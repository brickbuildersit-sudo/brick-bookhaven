// Registered layers over the existing, untouched Bookhaven exterior plate.
// Wind advects continuous non-repeating fields, never a recut video or a moving
// crop of the castle. Motion exists only in the two transparent sky layers.
const VIEW={x:245,y:10,w:175,h:176};
const nwidth=108,nheight=70,depth=103;
const clamp=x=>Math.max(0,Math.min(1,x));
const fade=x=>x*x*(3-2*x);
const smooth=(a,b,x)=>fade(clamp((x-a)/(b-a)));
const mix=(a,b,t)=>a+(b-a)*t;
function hash(x,y){
 let n=Math.imul(x,0x9e3779b1)^Math.imul(y,0x85ebca77);
 n=Math.imul(n^(n>>>16),0x21f0aaad);n=Math.imul(n^(n>>>15),0x735a2d97);
 return ((n^(n>>>15))>>>0)/4294967295;
}
function field(x,y){
 const ix=Math.floor(x),iy=Math.floor(y),s=fade(x-ix),r=fade(y-iy);
 return mix(mix(hash(ix,iy),hash(ix+1,iy),s),mix(hash(ix,iy+1),hash(ix+1,iy+1),s),r);
}
export const CLOUD_LAYERS=Object.freeze([
 Object.freeze({id:'high veil',speed:.43,center:23,depth:31,opacity:.34,rgb:[142,163,185],seed:73}),
 Object.freeze({id:'low bank',speed:.69,center:69,depth:37,opacity:.41,rgb:[116,143,176],seed:179}),
]);
// Destination x and estimated top of the actual landscape/towers, relative to
// the exterior crop. Fade upstream of peaks so neither tower nor hill moves.
const skyline=[[0,94],[24,94],[45,104],[56,101],[64,108],[73,91],[82,102],[89,87],[98,97],[105,83],[117,79],[127,59],[139,40],[150,65],[163,78],[175,92]];
function horizon(x){
 for(let j=1;j<skyline.length;j++)if(x<=skyline[j][0]){
   const a=skyline[j-1],b=skyline[j];return mix(a[1],b[1],(x-a[0])/(b[0]-a[0]));
 }
 return skyline.at(-1)[1];
}
export function cloudSample(layer,x,y,t){
 const travel=t*layer.speed;
 const u=(x-travel)*.038+layer.seed,v=y*.073+layer.seed*.73-t*.004;
 const big=field(u,v),edge=field(u*2.43+3.1,v*2.12-9.2),grain=field(u*5.17+11.7,v*4.7+7.2);
 // Irregular body + smoothly connected edge breakup, not repeated sprites.
 const density=big*.59+edge*.29+grain*.12;
 const stripe=1-smooth(.22,1,Math.abs(y-layer.center+(big-.5)*14)/(layer.depth*.64));
 const barrier=1-smooth(horizon(x)-15,horizon(x)-2,y);
 const end=1-smooth(depth-12,depth,y);
 return layer.opacity*stripe*barrier*end*smooth(.41,.73,density);
}
let cached=null,last=-1;
function init(){
 if(cached)return cached;
 cached=CLOUD_LAYERS.map(layer=>{
   const c=document.createElement('canvas');c.width=nwidth;c.height=nheight;
   const context=c.getContext('2d',{alpha:true});
   return {layer,c,context,pixels:context.createImageData(nwidth,nheight)};
 });
 return cached;
}
export function drawWindowSky(ctx,exterior,t,{motion=true}={}){
 const {x,y,w,h}=VIEW;
 ctx.drawImage(exterior,585,30,790,680,x,y,w,h);
 const seconds=motion?Math.floor(t*4)/4:0;
 const layers=init();
 if(last!==seconds){
   for(const {layer,context,pixels} of layers){
     for(let iy=0;iy<nheight;iy++)for(let ix=0;ix<nwidth;ix++){
       const px=ix*w/(nwidth-1),py=iy*depth/(nheight-1);
       const a=cloudSample(layer,px,py,seconds),i=(iy*nwidth+ix)*4;
       pixels.data[i]=layer.rgb[0];pixels.data[i+1]=layer.rgb[1];pixels.data[i+2]=layer.rgb[2];pixels.data[i+3]=Math.round(a*255);
     }
     context.putImageData(pixels,0,0);
   }
   last=seconds;
 }
 for(const layer of layers)ctx.drawImage(layer.c,x,y,w,depth);
 return {clip:'effects/window',source:'procedural layered cloud field',ready:true,active:motion,time:seconds,
   layers:CLOUD_LAYERS.map(({id,speed})=>({id,speed,offset:seconds*speed})),loop:false};
}
