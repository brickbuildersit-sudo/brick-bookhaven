import {materialCel,getRobe} from './robe-material.mjs';
import {loopSample,eased} from './actor-polish.mjs';
import {mushuGroundAnchor} from './mushu-ground-calibration.mjs';
// Bookhaven R6: pre-rendered, independently authored cel strips. No old rig,
// deformation, optical flow, or full-scene movies. All files resolve locally.
// Each clip has count, cols, w, h, fps (or duration), anchor, contentHeight,
// displayHeight, loop and file. Optional sheets[] splits an atlas into tiles.
const ROOT=new URL('../motion-assets/',import.meta.url);
const request=await fetch(new URL('flow-manifest.json',ROOT));
if(!request.ok)throw Error('Flow atlas manifest unavailable: '+request.status);
export const motionManifest=await request.json();
if(motionManifest.schema!==1||!motionManifest.clips||typeof motionManifest.clips!=='object')throw Error('Invalid Flow manifest schema');
const records=new Map(),errors={},loadErrors={},loadFailures=new Map(),pins=new Set(),used=new Set();
// A transient WebView image decode failure may recover on the next deliberate
// preload. Retry at most once after consecutive failure; invalid geometry and
// manifest errors are never retried. No automatic retry loop.
const MAX_LOAD_FAILURES=2;
let clock=0;
const PIXEL_LIMIT=40e6; // normally <= 160 MB decoded atlas RGBA; report any pinned exception
const POSITIVE=x=>Number.isFinite(x)&&x>0;
function metadata(key){
 const m=motionManifest.clips[key];if(!m)return null;
 const {w,h,count}=m,cols=m.cols;
 if(![w,h,count,cols].every(v=>Number.isInteger(v)&&v>0)||!Array.isArray(m.anchor)||m.anchor.length!==2||!m.anchor.every(Number.isFinite)||!POSITIVE(m.contentHeight)||!POSITIVE(m.displayHeight)||!(POSITIVE(m.duration)||POSITIVE(m.fps)))throw Error('Invalid clip geometry: '+key);
 const duration=POSITIVE(m.duration)?m.duration:count/m.fps;
 const sheets=m.sheets||[{file:m.file,count,cols}];
 let offset=0;
 const parts=sheets.map(s=>{
  if(typeof s.file!=='string'||!/^(?:flow\/)?[-\w.]+\.webp$/i.test(s.file)||s.file.includes('..')||!Number.isInteger(s.count)||s.count<=0||!Number.isInteger(s.cols)||s.cols<=0)throw Error('Invalid local sheet: '+key);
  const part={...s,start:offset,rows:Math.ceil(s.count/s.cols)};offset+=s.count;return part;
 });
 if(offset!==count)throw Error('Atlas frame count mismatch: '+key);
 return {...m,parts,duration};
}
const manifest=new Map();
for(const key of Object.keys(motionManifest.clips))try{manifest.set(key,metadata(key));}catch(err){errors[key]=String(err.message||err);}
// Outfit resolution is fail-closed: never show a wizard robe as a casual action.
export function outfitClip(key,wardrobe=getRobe()){
 if(wardrobe!=='casual')return key;
 if(key==='pair/pet')return 'casual/pair-pet';
 return key.startsWith('massiel/')?'casual/'+key.slice('massiel/'.length):key;
}
const rawHas=key=>manifest.has(key)&&!errors[key]&&(loadFailures.get(key)||0)<MAX_LOAD_FAILURES;
export const hasClip=key=>rawHas(outfitClip(key));
export const clipInfo=(key,wardrobe=getRobe())=>manifest.get(outfitClip(key,wardrobe))||null;
export const clipDuration=(key,fallback=1)=>hasClip(key)?clipInfo(key).duration:fallback;
function decodedPixels(){let n=0;for(const rec of records.values())n+=rec.pixels||0;return n;}
function evict(){
 for(const rec of [...records.values()].sort((a,b)=>a.last-b.last)){
  if(decodedPixels()<=PIXEL_LIMIT)break;
  if(rec.images&&!pins.has(rec.key)){for(const im of rec.images){im.src='';}records.delete(rec.key);}
 }
}
export function pinClips(keys){pins.clear();for(const k of keys){if(k&&hasClip(k))pins.add(outfitClip(k));}evict();}
export function preloadClip(key,wardrobe=getRobe()){
 key=outfitClip(key,wardrobe);
 if(!rawHas(key))return Promise.resolve(false);
 let rec=records.get(key);if(rec){rec.last=++clock;return rec.promise;}
 const info=manifest.get(key);rec={key,last:++clock,pixels:0,images:null,promise:null};records.set(key,rec);delete loadErrors[key];
 rec.promise=Promise.all(info.parts.map(p=>new Promise((resolve,reject)=>{
  const img=new Image();img.onload=()=>{
   if(img.naturalWidth!==info.w*p.cols||img.naturalHeight!==info.h*p.rows){
    const err=new Error(key+' dimensions '+img.naturalWidth+'x'+img.naturalHeight+' != '+(info.w*p.cols)+'x'+(info.h*p.rows));err.permanent=true;reject(err);return;
   }
   resolve(img);
  };img.onerror=()=>reject(new Error('Could not decode '+p.file));img.src=new URL(p.file,ROOT).href;
 }))).then(images=>{
  delete loadErrors[key];loadFailures.delete(key);rec.images=images;rec.pixels=images.reduce((s,i)=>s+i.naturalWidth*i.naturalHeight,0);rec.last=++clock;evict();return records.has(key);
 }).catch(err=>{const message=String(err.message||err);if(err.permanent)errors[key]=message;else{loadErrors[key]=message;loadFailures.set(key,(loadFailures.get(key)||0)+1);}records.delete(key);return false;});
 return rec.promise;
}
export async function preloadClips(keys){return (await Promise.all([...new Set(keys)].map(key=>preloadClip(key)))).every(Boolean);}
export function isClipReady(key){return !!records.get(outfitClip(key))?.images;}
export function motionStatus(){return {available:[...manifest.keys()],ready:[...records.values()].filter(x=>x.images).map(x=>x.key),errors:{...errors,...loadErrors},loadFailures:Object.fromEntries(loadFailures),used:[...used],decodedPixels:decodedPixels(),budgetPixels:PIXEL_LIMIT,pinned:[...pins]};}
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function frameAt(info,elapsed,enabled=true,phase=null){
 let q=info.loop?((Math.max(0,elapsed)%info.duration)/info.duration):clamp(elapsed/info.duration,0,1);
 if(phase!==null)q=info.loop?((phase%1)+1)%1:clamp(phase,0,1);
 if(!enabled&&info.loop)q=0;
 return {frame:info.loop?Math.min(info.count-1,Math.floor(q*info.count)):Math.min(info.count-1,Math.floor(q*info.count)),phase:q};
}
// Draw exact authored frame, applying only world translation, optional verified
// mirroring, and uniform scale. Frame anchor remains constant across a clip.
// Draw a source cel without stretching; optional short blend is composited
// into a transparent buffer with weighted premultiplied alpha, then painted
// once. This avoids lowering the actor opacity against the room.
let transitionCanvas,transitionContext;
function sampleCel(ctx,key,frame,x,y,options={}){
 const info=manifest.get(key),rec=records.get(key);if(!info||!rec?.images)return false;
 const n=info.parts.findIndex(s=>frame>=s.start&&frame<s.start+s.count);if(n<0)return false;
 const p=info.parts[n],i=frame-p.start,im=rec.images[n];
 const scale=(options.displayHeight??info.displayHeight)/info.contentHeight,anchor=mushuGroundAnchor(key,info,frame);
 const facing=options.facing,mirror=facing&&facing!==(info.facing||'left')&&info.mirrorSafe!==false;
 ctx.save();ctx.translate(x,y);if(mirror)ctx.scale(-1,1);ctx.globalAlpha=options.alpha??1;
 const sx=(i%p.cols)*info.w,sy=Math.floor(i/p.cols)*info.h;
 const dyed=materialCel(key,info,im,frame,sx,sy,options.robe??getRobe());
 if(dyed)ctx.drawImage(dyed,-anchor[0]*scale,-anchor[1]*scale,info.w*scale,info.h*scale);
 else ctx.drawImage(im,sx,sy,info.w,info.h,-anchor[0]*scale,-anchor[1]*scale,info.w*scale,info.h*scale);
 ctx.restore();rec.last=++clock;used.add(key);return !!mirror;
}
function selectFlowFrame(key,semantic,info,elapsed,options){
 const raw=frameAt(info,elapsed,options.motion!==false,options.phase??null);
 const loop=options.phase==null?loopSample(key==='casual/read'?key:semantic,info,elapsed,options.motion!==false):null;
 const frame=options.frameIndex??loop?.frame??raw.frame,phase=options.phase!=null?raw.phase:frame/info.count;
 let mix=options.transition?{...options.transition,clip:outfitClip(options.transition.clip)}:null;
 if(!mix&&loop?.blend&&options.frameIndex==null)mix={clip:key,frame:loop.blend.frame,weight:loop.blend.weight,facing:options.facing,displayHeight:options.displayHeight,loop:true};
 return {frame,phase,mix};
}
function renderFlowFrame(ctx,key,frame,x,y,mix,options){
 if(mix&&records.get(mix.clip)?.images&&mix.weight>=1){sampleCel(ctx,mix.clip,mix.frame,x,y,{facing:mix.facing,displayHeight:mix.displayHeight});}
 else if(mix&&records.get(mix.clip)?.images&&mix.weight>0&&mix.weight<1){
  if(!transitionCanvas){transitionCanvas=document.createElement('canvas');transitionCanvas.width=480;transitionCanvas.height=570;transitionContext=transitionCanvas.getContext('2d');}
  const q=transitionContext;q.clearRect(0,0,480,570);q.globalCompositeOperation='lighter';
  sampleCel(q,mix.clip,mix.frame,x,y,{facing:mix.facing,displayHeight:mix.displayHeight,alpha:mix.weight});
  sampleCel(q,key,frame,x,y,{...options,alpha:1-mix.weight});
  q.globalCompositeOperation='source-over';ctx.drawImage(transitionCanvas,0,0);
 }else sampleCel(ctx,key,frame,x,y,options);
}
function flowFrameReport(semantic,key,info,frame,phase,mirror,mix,options){
 return {clip:semantic,assetClip:key,frame,total:info.count,phase,source:info.source||'Flow',engine:info.engine||(info.source?info.source+' cel atlas':'Flow cel atlas'),mesh:false,mirror,ready:true,groundAnchor:mushuGroundAnchor(key,info,frame),displayHeight:options.displayHeight??info.displayHeight,facing:options.facing,blending:!!(mix&&mix.weight>0&&mix.weight<1)};
}
export function drawFlowClip(ctx,key,x,y,elapsed,options={}){
 const semantic=key;key=outfitClip(key);
 const info=manifest.get(key),rec=records.get(key);
 if(!info||errors[key]||!rec?.images)return null;
 const {frame,phase,mix}=selectFlowFrame(key,semantic,info,elapsed,options);
 const mirror=!!(options.facing&&options.facing!==(info.facing||'left')&&info.mirrorSafe!==false);
 renderFlowFrame(ctx,key,frame,x,y,mix,options);
 return flowFrameReport(semantic,key,info,frame,phase,mirror,mix,options);
}
// Point-test only the exact displayed cel; read one alpha pixel on demand.
// No extra atlas copies or geometry change. Returns false when not decoded.
let hitCanvas;
function hitCoordinates(concrete,info,rendered,px,py,x,y,displayHeight){
 const scale=(displayHeight??info.displayHeight)/info.contentHeight;
 const anchor=mushuGroundAnchor(concrete,info,rendered.frame);
 const sx=Math.floor(anchor[0]+(px-x)/scale*(rendered.mirror?-1:1));
 const sy=Math.floor(anchor[1]+(py-y)/scale);
 if(sx<0||sx>=info.w||sy<0||sy>=info.h)return null;
 return {sx,sy};
}
export function hitFlowClip(rendered,px,py,x,y,displayHeight){
 if(!rendered?.ready||!Number.isInteger(rendered.frame))return false;
 const concrete=rendered.assetClip??outfitClip(rendered.clip);const info=manifest.get(concrete),rec=records.get(concrete);if(!info||!rec?.images)return false;
 const point=hitCoordinates(concrete,info,rendered,px,py,x,y,displayHeight);if(!point)return false;
 const {sx,sy}=point;
 const n=info.parts.findIndex(s=>rendered.frame>=s.start&&rendered.frame<s.start+s.count);
 if(n<0)return false;
 const part=info.parts[n],i=rendered.frame-part.start;
 if(!hitCanvas){const el=document.createElement('canvas');el.width=el.height=1;hitCanvas=el.getContext('2d',{willReadFrequently:true});}
 hitCanvas.clearRect(0,0,1,1);hitCanvas.drawImage(rec.images[n],(i%part.cols)*info.w+sx,Math.floor(i/part.cols)*info.h+sy,1,1,0,0,1,1);
 return hitCanvas.getImageData(0,0,1,1).data[3]>70;
}
