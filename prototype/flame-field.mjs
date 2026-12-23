// Real-time 2D combustion-like field, independent of all painted flame assets.
// Every visible flame pixel is recomputed from a moving density/heat field.
// An upward advected, tileable noise field drives continuous organic turbulence;
// no bitmap frame, video, shape morph, sprite transform or fixed flame remains.
const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v));
const mix=(a,b,t)=>a+(b-a)*t;
const curve=x=>x*x*(3-2*x);
const smooth=(a,b,x)=>curve(clamp((x-a)/(b-a)));
const hash=n=>{let h=n|0;h=Math.imul(h^61,0x27d4eb2d);h=Math.imul(h^(h>>>15),0x85ebca6b);return ((h^(h>>>13))>>>0)/4294967295;};
// Fixed random noise, but the field is sampled at moving coordinates, so the
// texture rises through the flame; neighboring samples interpolate continuously.
const N=64,grid=Float32Array.from({length:N*N},(_,i)=>hash(i+19));
function noise(x,y){
 const ix=Math.floor(x),iy=Math.floor(y),fx=curve(x-ix),fy=curve(y-iy);
 const x0=ix&63,x1=(ix+1)&63,y0=(iy&63)*64,y1=((iy+1)&63)*64;
 return mix(mix(grid[y0+x0],grid[y0+x1],fx),mix(grid[y1+x0],grid[y1+x1],fx),fy);
}
function fBm(x,y){return noise(x,y)*.58+noise(x*2.08+13.7,y*2.11+3.2)*.28+noise(x*4.3+7.1,y*4.15+9.4)*.14;}
const PALETTE=[[0,62,10,3],[.18,157,35,6],[.40,232,72,9],[.57,255,134,21],[.73,255,199,79],[.88,255,235,157],[1,255,248,220]];
const palette=new Uint8Array(256*3);
for(let i=0;i<256;i++){
 const t=i/255;let k=1;while(k<PALETTE.length-1&&PALETTE[k][0]<t)k++;
 const a=PALETTE[k-1],b=PALETTE[k],q=(t-a[0])/(b[0]-a[0]);
 for(let c=0;c<3;c++)palette[i*3+c]=Math.round(mix(a[c+1],b[c+1],q));
}
const SAMPLES=Object.freeze([{root:-.69,seed:13,bias:.70},{root:-.34,seed:37,bias:.87},{root:.01,seed:61,bias:.96},{root:.37,seed:83,bias:.86},{root:.66,seed:119,bias:.69}]);
export const FIRE_FIELD_SIZE=Object.freeze({width:116,height:120});
export function shadeField(target,time,width=FIRE_FIELD_SIZE.width,height=FIRE_FIELD_SIZE.height){
 // Height and taper are independently modulated for each plume, so only
 // the fuel bed stays in place: the tips and even interior channels evolve.
 const emit=SAMPLES.map(p=>{
  const h=p.bias*(.77+.30*noise(p.seed,time*1.65))+.07*Math.sin(time*3.8+p.seed);
  return {...p,h};
 });
 const rowCenters=new Float32Array(emit.length),rowWidths=new Float32Array(emit.length),rowStrength=new Float32Array(emit.length);
 for(let y=0;y<height;y++){
  const v=1-y/(height-1),floor=1-smooth(.03,.26,v);
  for(let k=0;k<emit.length;k++){
   const p=emit[k],f=v/p.h;
   rowCenters[k]=p.root*(1-.17*v) + (.43*noise(p.seed*.4+v*3.7, time*1.64-v*3.3)-.215)*Math.pow(v,.75) + .09*v*Math.sin(time*3.1-v*10.2+p.seed);
   rowWidths[k]=.047+.224*Math.pow(clamp(1-f),.63);
   rowStrength[k]=1-smooth(.72,1.015,f);
  }
  for(let x=0;x<width;x++){
   const u=(x/(width-1)-.5)*2.20;
   // Primary coherent upward advection and smaller fine-scale disturbance.
   const large=fBm(u*3.8+19.5, v*5-time*2.45+13.2);
   const fine=noise(u*11.3+47.1,v*7.8-time*4.68+7.4);
   const warped=u+(large-.5)*(.05+.32*v);
   let density=0;
   for(let k=0;k<emit.length;k++){
    if(rowStrength[k]<=0)continue;
    let d=(warped-rowCenters[k])/rowWidths[k];
    // Compact smooth plume cross-section. Nonlinear density avoids rounded,
    // cartoon "flame" outlines even when adjacent tongues intersect.
    if(Math.abs(d)<2.8)density+=Math.exp(-d*d*1.25)*rowStrength[k];
   }
   const coalBase=floor*Math.exp(-u*u*2.8)*.36;
   density=(density*.65+coalBase)*(0.77+.48*large)+.20*(fine-.5)*(1-v);
   // Moving cold gaps split tongues and expose the black fireplace background.
   density-=(1-large)*.23*smooth(.12,.70,v);
   density-=.08*(1-fine)*smooth(.16,.8,v);
   const fade=smooth(0,.07,v)*(1-smooth(.96,1,v));
   const alpha=clamp(smooth(.13,.52,density)*fade);
   const heat=clamp(.22+density*.48+(1-v)*.12+(large-.5)*.23+(fine-.5)*.085);
   const color=Math.round(heat*255)*3,i=(y*width+x)*4;
   target[i]=palette[color];target[i+1]=palette[color+1];target[i+2]=palette[color+2];target[i+3]=Math.round(alpha*255);
  }
 }
 return target;
}
let buffer=null,ctx=null,frame=null,lastTime=-Infinity;
function ensure(){
 if(!buffer){buffer=document.createElement('canvas');buffer.width=FIRE_FIELD_SIZE.width;buffer.height=FIRE_FIELD_SIZE.height;ctx=buffer.getContext('2d',{alpha:true});frame=ctx.createImageData(buffer.width,buffer.height);}
}
function drawEmbers(ctx,x,y,h,t,strength=1){
 const gap=.16,last=Math.floor(t/gap),lifeRange=1.45;
 for(let i=last-12;i<=last;i++){
  const seed=hash(i*12+14),life=.48+lifeRange*hash(i*19+8),age=t-i*gap,p=age/life;
  if(p<0||p>=1)continue;
  const start=(seed-.5)*h*.60,drift=(hash(i*53+9)-.5)*h*.35;
  const px=x+start+drift*p+Math.sin(t*2.9+p*4+seed*6)*h*.042*p;
  const py=y-h*(.10+p*.92);
  const a=.80*strength*smooth(0,.10,p)*(1-smooth(.45,1,p));
  const size=(.4+seed*.7)*(1-.5*p);
  ctx.fillStyle='rgba(244,128,36,'+(a*.45)+')';ctx.beginPath();ctx.arc(px,py,size*2.1,0,Math.PI*2);ctx.fill();
  ctx.fillStyle='rgba(255,220,132,'+a+')';ctx.beginPath();ctx.arc(px,py,size,0,Math.PI*2);ctx.fill();
 }
}
// Log geometry is deterministic: only surface heat changes. The dark, ashy
// sections remain in exactly the same place during a toggle and cold restart.
const LOGS=[[-.18,-.047,-.24,.48,.106],[.13,-.054,.29,.53,.116],[-.05,-.012,.08,.56,.111]];
function drawCoalBed(ctx,x,y,h,t,heat){
 ctx.save();ctx.translate(x,y);ctx.scale(h,h);
 for(let i=0;i<15;i++){
   const px=(hash(i+811)-.5)*.83,py=-.031-.06*hash(i+177),r=.021+hash(i+195)*.029;
   ctx.fillStyle=i%3===0?'#2e2824':'#211a16';ctx.beginPath();ctx.ellipse(px,py,r*1.7,r*.55,(hash(i+21)-.5)*.8,0,2*Math.PI);ctx.fill();
 }
 for(const [index,[lx,ly,angle,length,thick]] of LOGS.entries()){
   ctx.save();ctx.translate(lx,ly);ctx.rotate(angle);
   const n=length/2,k=thick/2;
   const log=ctx.createLinearGradient(0,-k,0,k);
   log.addColorStop(0,'#5a4b40');log.addColorStop(.29,'#3b3029');log.addColorStop(.66,'#261c17');log.addColorStop(1,'#110e0d');
   ctx.fillStyle=log;ctx.strokeStyle='#261d18';ctx.lineWidth=.012;
   ctx.beginPath();ctx.moveTo(-n,-k*.56);ctx.lineTo(-n*.91,-k);
   ctx.lineTo(n*.74,-k*.9);ctx.lineTo(n,-k*.49);ctx.lineTo(n*.97,k*.58);ctx.lineTo(n*.80,k);ctx.lineTo(-n*.92,k*.84);ctx.closePath();ctx.fill();ctx.stroke();
   // Irregular fissures and ash flecks; lighting changes without moving fuel.
   for(let j=0;j<8;j++){
     const dx=(hash(j*13+index*41+20)-.5)*length*.8,dy=(hash(j*9+index*61+85)-.5)*thick*.6;
     const size=.015+.047*hash(j*111+index*27+11);
     ctx.lineWidth=.005+hash(j+5)*.008;ctx.strokeStyle=j%3===0?'#84726684':'#151311c4';
     ctx.beginPath();ctx.moveTo(dx-size,dy+.012);ctx.lineTo(dx,dy);ctx.lineTo(dx+size*.85,dy-.008);ctx.stroke();
     if(heat>.003&&j%2===0){
       const a=heat*(.15+.58*noise(j*1.7+index*3,t*2.4));
       ctx.strokeStyle='rgba(245,93,28,'+a+')';ctx.lineWidth=.008;
       ctx.beginPath();ctx.moveTo(dx-size*.53,dy+.005);ctx.lineTo(dx+size*.30,dy);ctx.stroke();
     }
   }
   ctx.restore();
 }
 if(heat>.003){
   // Isolated embers just in front of the split logs. Some remain visible
   // after the large flames have stopped; the bed radiance dies gradually.
   for(let i=0;i<7;i++){
     const dx=(i-3)*.098+(hash(i*38+223)-.5)*.025,dy=-.016-(i%2)*.022;
     const a=heat*(.48+.33*noise(i*.85,t*2.1)),radius=.013+.005*hash(i+9);
     ctx.fillStyle='rgba(204,48,11,'+(a*.30)+')';ctx.beginPath();ctx.ellipse(dx,dy,radius*2,radius*.78,0,0,2*Math.PI);ctx.fill();
     ctx.fillStyle='rgba(255,103,33,'+a+')';ctx.beginPath();ctx.ellipse(dx,dy,radius,radius*.36,0,0,2*Math.PI);ctx.fill();
   }
 }
 ctx.restore();
}
function drawSmoke(c,x,y,h,t,age,strength){
 if(!strength||age<0)return 0;
 const gap=.155,count=18;let visible=0;
 for(let i=0;i<count;i++){
   const born=i*gap,p=(age-born)/(.94+hash(i*19+49)*1.05);
   if(p<0||p>=1)continue;
   const drift=(hash(i*27+3)-.5)*.16;
   const ox=x+h*(drift+(Math.sin(t*1.85-p*5+i*.18)*.105+.09)*p);
   const oy=y-h*(.12+p*(.72+.18*hash(i+72)));
   const rx=h*(.041+.084*p),ry=h*(.038+.091*p);
   const a=strength*(.12+.12*hash(i+103))*smooth(0,.12,p)*(1-smooth(.29,1,p));
   if(a<.004)continue;
   c.save();c.translate(ox,oy);c.scale(rx,ry);
   const g=c.createRadialGradient(0,0,0,0,0,1);
   g.addColorStop(0,'rgba(179,166,150,'+a+')');
   g.addColorStop(.51,'rgba(139,134,127,'+(a*.45)+')');g.addColorStop(1,'rgba(130,127,122,0)');
   c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();visible++;
 }
 return visible;
}
export function createFireState(){
 let segment=null,previous=0;
 function amount(t){
   const age=Math.max(0,t-segment.start);
   if(segment.enabled)return {phase:age<.85?'lighting':'lit',age,
     flame:mix(segment.flame,1,smooth(0,.85,age)),embers:mix(segment.embers,1,smooth(0,1.5,age)),smoke:0};
   const flame=segment.flame*(1-smooth(0,.88,age));
   const embers=segment.embers*Math.pow(1-smooth(0,6.2,age),1.65);
   const smoke=segment.flame*smooth(.06,.47,age)*(1-smooth(1.6,3.9,age));
   return {phase:flame>.01?'extinguishing':embers>.006?'embers':'cold',age,flame,embers,smoke};
 }
 return (t,enabled=true,motion=true)=>{
   if(!segment||t<previous)segment={enabled,start:t-10,flame:0,embers:0};
   if(segment.enabled!==enabled){
     const current=amount(t);
     segment={enabled,start:t,flame:current.flame,embers:current.embers};
   }
   previous=t;
   const q=amount(t);
   if(!motion){
     const v=enabled?1:0;
     return {phase:enabled?'lit':'cold',age:q.age,flame:v,embers:v,smoke:0,light:v};
   }
   return {...q,light:clamp(q.flame*.89+q.embers*.11)};
 };
}
export const fireState=createFireState();
export function drawFire(ctx2d,x,y,height,t,{enabled=true,motion=true,state=fireState(t,enabled,motion)}={}){
 const {flame,embers,smoke,age,phase}=state;
 if(height<=0)return {clip:'effects/fire',source:'procedural thermal field',ready:true,active:false,phase};
 const timestamp=motion?Math.floor(t*30)/30:0;
 const width=height*1.02;
 ctx2d.save();ctx2d.imageSmoothingEnabled=true;ctx2d.imageSmoothingQuality='high';
 if(flame>.003){
   ensure();
   if(timestamp!==lastTime){shadeField(frame.data,timestamp,buffer.width,buffer.height);ctx.putImageData(frame,0,0);lastTime=timestamp;}
   const v=height*(.40+.60*flame);
   ctx2d.save();ctx2d.globalAlpha*=Math.min(1,flame*1.48);
   ctx2d.drawImage(buffer,x-width/2,y-v,width,v);ctx2d.restore();
 }
 if(motion&&flame>.01)drawEmbers(ctx2d,x,y,height,t,Math.min(1,flame*1.18));
 drawCoalBed(ctx2d,x,y,height,timestamp,embers);
 const smokePuffs=smoke>0?drawSmoke(ctx2d,x,y,height,t,age,smoke):0;
 ctx2d.restore();
 return {clip:'effects/fire',source:'procedural thermal field',engine:'Canvas advected fBM density',ready:true,
   active:motion&&(flame>.003||embers>.003||smokePuffs>0),mesh:false,time:timestamp,width:FIRE_FIELD_SIZE.width,height:FIRE_FIELD_SIZE.height,
   phase,flame,embers,smoke,smokePuffs,light:state.light,logs:true};
}
