// R7 environment: the approved room and mug images are clean plates.
// World coordinates identify openings/attachment points; never scale or warp the
// base artwork to simulate heat. Steam is generated from an advecting particle
// field because the Flow steam clip contained the same opaque S-shape in every
// frame, with a second plume appearing behind it. No fixed plume remains.
export const FIREPLACE={opening:[[17,673],[17,449],[24,413],[47,385],[77,365],[106,360],[130,362],[158,374],[186,397],[200,423],[203,663]]};
export const PROP_POINTS={mug:[202,76]};
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const mix=(a,b,k)=>a+(b-a)*k;
const random=(n)=>{const r=Math.sin(n*712.938+31.67)*43758.5453;return r-Math.floor(r);};
const ease=(x)=>{x=clamp(x);return x*x*(3-2*x);};
// Translate source-art attachment through exactly the same trim/scale as sprite.
export function spriteAttachment(box,x,y,height,point){
 const [sx,sy,sw,sh]=box,s=height/sh;
 return {x:x+(point[0]-sx-sw/2)*s,y:y-height+(point[1]-sy)*s};
}
// The fireplace's alcove is a strict clip path sampled from the original
// illustration at 1448×700. Its stone surround/face is never animated.
export function clipFireplace(ctx,w=480,h=232){
 ctx.beginPath();for(const [i,[x,y]] of FIREPLACE.opening.entries()){
  if(i===0)ctx.moveTo(x*w/1448,y*h/700);else ctx.lineTo(x*w/1448,y*h/700);
 }ctx.closePath();ctx.clip();
}
export function glowAmount(t,motion=true){
 if(!motion)return .68;
 return .69+.12*Math.sin(t*2.7)+.08*Math.sin(t*7.3+.7)+.045*Math.sin(t*13.7);
}
// Continuous sub-frame advection. Each warm, translucent density parcel is born
// at the liquid, follows its own turbulent path, expands and dissipates. No
// bitmap recut, loop splice, fixed plume silhouette or nested cup.
export function steamParticles(t,{enabled=true,intensity=1}={}){
 if(!enabled)return [];
 const period=.12,last=Math.floor(t/period),particles=[];
 for(let i=last-22;i<=last;i++){
  const life=mix(1.55,2.45,random(i+2)),age=t-i*period,p=age/life;
  if(p<0||p>=1)continue;
  const direction=mix(-1,1,random(i+71)),phase=random(i+21)*Math.PI*2;
  const opacity=intensity*.40*ease(p/.14)*Math.pow(1-p,1.05);
  // Coherent wind bends neighboring density parcels together; small local
  // differences make the edges turbulent without drawing a static S.
  const centerX=12*p*Math.sin(t*2.4-p*5.8) + direction*3*p*p + Math.sin(phase+p*4.8)*p*1.6;
  const centerY=-1-40*p;
  const radiusX=mix(1.8,7.2,Math.pow(p,.78))*mix(.76,1.22,random(i+95));
  const radiusY=mix(1.9,7.5,p);
  particles.push({x:centerX,y:centerY,rx:radiusX,ry:radiusY,alpha:opacity});
 }
 return particles.sort((a,b)=>a.y-b.y);
}
export function drawSteam(ctx,x,y,t,{enabled=true,intensity=1}={}){
 const particles=steamParticles(t,{enabled,intensity});
 ctx.save();ctx.translate(x,y);
 for(const p of particles){
  ctx.save();ctx.translate(p.x,p.y);ctx.scale(p.rx,p.ry);
  const g=ctx.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,'rgba(245,225,193,'+p.alpha+')');
  g.addColorStop(.42,'rgba(239,221,196,'+(p.alpha*.68)+')');
  g.addColorStop(1,'rgba(236,215,182,0)');
  ctx.fillStyle=g;ctx.fillRect(-1,-1,2,2);ctx.restore();
 }
 ctx.restore();
 return {clip:'effects/steam',source:'procedural advecting vapor',engine:'Canvas 2D density parcels',ready:true,mesh:false,enabled,particles:particles.length,anchor:[x,y],time:enabled?t:0};
}
