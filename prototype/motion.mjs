// R2 Godot curves plus R3 Rigby2D skeleton/weighted-mesh captures.
// All clips are local; no remote runtime or video playback.
const data=await fetch('../motion-assets/manifest.json').then(r=>{if(!r.ok)throw Error('Motion manifest missing');return r.json()});
const clipImages={};
await Promise.all(Object.entries(data.clips).map(([key,clip])=>new Promise((ok,no)=>{
 const img=new Image(); img.onload=()=>{clipImages[key]=img;ok()};img.onerror=()=>no(Error(key));img.src='../motion-assets/'+clip.file;
})));
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const resolve=(actor,a,b)=>{
 const aliases=actor==='mushu'?{walk_rig:'walk_a',jump_rig:'walk_a',walk_rigby:'stand2',react_rigby:'ask_pet'}:{caress_rigby:'pet2'};a=aliases[a]||a;b=aliases[b]||b;
 let f=actor+'/'+a+'__'+b,r=actor+'/'+b+'__'+a;
 if(data.clips[f])return {name:f,reverse:false};
 if(data.clips[r])return {name:r,reverse:true};
 return null;
};
export class ActorMotion{
 constructor(actor,key){this.actor=actor;this.key=key;this.start=0;this.transition=null;this.lastDirection=false;this.clipsSeen=new Set;}
 set(key,t){
  if(key===this.key)return;
  let trans=resolve(this.actor,this.key,key), list=trans?[trans]:[];
  if(!trans&&this.actor==='mushu'&&!(['walk_rig','walk_rigby','jump_rig'].includes(this.key)&&['walk_rig','walk_rigby','jump_rig'].includes(key))){
    const a=resolve(this.actor,this.key,'sit_profile'),b=resolve(this.actor,'sit_profile',key);
    if(a&&b)list=[a,b];
  }
  let start=t;this.transitions=list.map(part=>{const item={...part,start,duration:data.clips[part.name].duration};start+=item.duration;return item});
  this.transition=this.transitions[0]||null;this.key=key;this.start=start;
 }
 sample(t,motion,phase){
  let active=this.actor+'/'+this.key,q=0;
  if(this.transition&&t<this.start){let tr=this.transitions.find(x=>t<x.start+x.duration)||this.transition;active=tr.name;q=clamp((t-tr.start)/tr.duration,0,1);if(tr.reverse)q=1-q;}
  else {
   const clip=data.clips[active];q=clip?.loop?((Math.max(0,t-this.start)%clip.duration)/clip.duration):clamp((t-this.start)/clip.duration,0,1);
   if(phase!==null&&clip?.loop)q=((phase%1)+1)%1;
   if(!motion&&clip?.loop)q=0;
  }
  return {active,q};
 }
 draw(ctx,x,y,t,flip=false,motion=true,phase=null){
  const {active,q}=this.sample(t,motion,phase);
  const clip=data.clips[active],actor=data.actors[this.actor];if(!clip)throw Error('missing '+active);
  const idx=clip.loop?Math.floor(q*clip.count)%clip.count:Math.min(clip.count-1,Math.round(q*(clip.count-1)));
  ctx.save();ctx.translate(x,y);if(flip)ctx.scale(-1,1);ctx.scale(actor.scale,actor.scale);
  ctx.drawImage(clipImages[active],(idx%clip.cols)*actor.w,Math.floor(idx/clip.cols)*actor.h,actor.w,actor.h,-actor.anchor[0],-actor.anchor[1],actor.w,actor.h);
  ctx.restore();
  this.clipsSeen.add(active);
  return {clip:active,frame:idx,total:clip.count,transition:!!(this.transition&&t<this.start),mesh:true,engine:clip.engine||'R2 Godot',phase:q};
 }
}
export const motionManifest=data;
