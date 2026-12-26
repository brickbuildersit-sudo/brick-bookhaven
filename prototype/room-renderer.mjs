import {MASSIEL_ANCHOR,MASSIEL_HEIGHT} from './actor-director.mjs';
import {composeActorLayers} from './actor-layer-compositor.mjs';
import {createActorBlendDirector} from './actor-blend-director.mjs';
import {PROP_POINTS,spriteAttachment,clipFireplace,glowAmount,drawSteam} from './scene-effects.mjs';
import {drawFire,fireState} from './flame-field.mjs';
import {drawWindowSky} from './window-sky.mjs';
import {drawSnitch} from './window-interaction.mjs';
import {catHeight,eased} from './actor-polish.mjs';
import {depthForCat,perspectiveForCat} from './scene-world.mjs';
import {MUSHU_FALLBACK,isCupVisible} from './room-visual-policy.mjs';
// Canvas adapter: consumes one detached scene snapshot per frame. Owns blend
// state and frame metrics, never actor coordinates or room configuration.
export function createRoomRenderer({c,W,H,layout,art,sprite,shade,casementRenderer,roomLibrary,houseWallRenderer,hasClip,clipInfo,clipDuration,isClipReady,drawFlowClip,drinkApproved,missing,refreshPins,onTheme=()=>{}}){
 const stats={frames:0},blends={massiel:null,mushu:null},priorActors={massiel:null,mushu:null};
 let actors,config,outfitId,t,windowState,decorRuntime,preview,steamBoostUntil,magicStart;
function background(){const {mode}=actors;
 const {image:original,theme}=houseWallRenderer.paint(outfitId),ext=art['backgrounds/exterior'].im;const room=roomLibrary.backdrop(original);
 if(stats.houseWall!==theme.id){stats.houseWall=theme.id;onTheme(theme.label);}
 c.drawImage(room,0,0,1448,700,0,0,W,232);c.drawImage(room,0,700,1448,386,0,232,W,H-232);
 if(config.window){
   c.save();c.beginPath();const xs=[[760,820],[836,865],[897,945],[958,994],[1026,1073],[1085,1114],[1144,1173],[1185,1229]],ys=[[123,186],[195,255],[263,324],[332,395],[403,491]];
   for(const [x1,x2] of xs)for(const [y1,y2] of ys)c.rect(x1/1448*W,y1/1448*W,(x2-x1)/1448*W,(y2-y1)/1448*W);c.clip();
   stats.windowMotion=drawWindowSky(c,ext,t,{motion:config.motion||mode==='look'});c.restore();
   casementRenderer.draw(c,windowState.amount,()=>drawWindowSky(c,ext,t,{motion:config.motion||mode==='look'}));
 }
 const g=c.createLinearGradient(0,236,0,H);g.addColorStop(0,'#07070a00');g.addColorStop(1,'#100807bb');c.fillStyle=g;c.fillRect(0,236,W,H-236);
}
function roomBack(){
 const hearth=fireState(t,config.fire,config.motion);
 const flicker=glowAmount(t,config.motion)*hearth.light;
 if(flicker>.001){shade(34,200,117,113,'rgba(246,103,28,'+(.23*flicker)+')');shade(42,226,96,29,'rgba(246,112,44,'+(.15*flicker)+')');}
 c.save();clipFireplace(c,W,232);
 if(flicker>.001)shade(36,195,35,62,'rgba(251,132,42,'+(.29*flicker)+')');
 const {x,y,height}=layout.fire;
 stats.fireMotion=drawFire(c,x,y,height,t,{enabled:config.fire,motion:config.motion,state:hearth});c.restore();

 sprite('props/rug',238,486,166);
}
function drawChair(){
 if(!config.chair)return;const {x,y,height}=layout.chair;shade(x+1,y+7,height*.475,height*.114,'#0008');sprite('props/chair_front',x,y,height);
}
// Original chair artwork is re-painted through three furniture-only masks.
// The back is behind the cat; both armrests and cushion front are in front of
// the occupied seat. No alpha/mesh transformations are performed.
function chairFront(){
 if(!config.chair)return;
 const chair=layout.chair;
 const {box:[sx,sy,sw,sh]}=art['props/chair_front'],s=chair.height/sh,x=chair.x-sw*s/2,y=chair.y-chair.height;
 const polys=[
  [[56,171],[97,160],[127,172],[142,189],[151,214],[153,305],[83,318],[76,274],[65,246],[58,218]],
  [[250,170],[286,155],[326,163],[347,182],[350,213],[334,245],[320,280],[304,308],[283,311],[280,247],[267,223]],
  [[148,239],[289,231],[299,257],[293,300],[149,304]]
 ];
 c.save();c.beginPath();
 for(const p of polys){c.moveTo(x+(p[0][0]-sx)*s,y+(p[0][1]-sy)*s);for(const [a,b] of p.slice(1))c.lineTo(x+(a-sx)*s,y+(b-sy)*s);c.closePath();}
 c.clip();sprite('props/chair_front',chair.x,chair.y,chair.height);c.restore();
}
function cupVisible(){return isCupVisible(actors,drinkApproved,isClipReady);}
function roomProps(){
 sprite('props/table',58,474,90);sprite('props/books_stack',54,439,43);
 stats.cupVisible=cupVisible();
 if(stats.cupVisible){
  sprite('props/mug_left',63,407,43);
  const rim=spriteAttachment(art['props/mug_left'].box,63,407,43,PROP_POINTS.mug);
  stats.steamMotion=drawSteam(c,rim.x,rim.y,t,{enabled:config.motion||t<steamBoostUntil,intensity:t<steamBoostUntil?1.5:1});
 }else stats.steamMotion={source:'suppressed-for-authored-cup',enabled:false};
}
const actorClip=createActorBlendDirector({blends,priorActors,clock:()=>t,ready:isClipReady,
 renderClip:(key,x,y,elapsed,options)=>drawFlowClip(c,key,x,y,elapsed,options),ease:eased,refreshPins});
function drawPairedMassiel(action,mode,modeStart){
 if(action?.paired&&mode==='pet'){
  const pair=drawFlowClip(c,action.keys[0],MASSIEL_ANCHOR.x,MASSIEL_ANCHOR.y,t-modeStart,{motion:true});
  if(pair){priorActors.massiel=priorActors.mushu=pair;stats.massielMotion=stats.mushuMotion=pair;return true;}
 }
 return false;
}
function massiel(){const {mode,modeStart,action}=actors;
 const key=mode==='pet'&&!action?.paired&&!hasClip('massiel/pet')?'massiel/read':'massiel/'+mode;
 shade(MASSIEL_ANCHOR.x,456,114,14,'#0009');
 if(drawPairedMassiel(action,mode,modeStart))return true;
 const flow=actorClip('massiel',key,MASSIEL_ANCHOR.x,MASSIEL_ANCHOR.y,key==='massiel/read'?t:t-modeStart,{motion:key!=='massiel/read'||config.motion,displayHeight:MASSIEL_HEIGHT});
 if(!flow){
  const idle=mode!=='read'&&drawFlowClip(c,'massiel/read',MASSIEL_ANCHOR.x,MASSIEL_ANCHOR.y,t,{motion:config.motion,displayHeight:MASSIEL_HEIGHT});
  if(!idle)sprite(outfitId==='casual'?'massiel/casual-read':'massiel/read',MASSIEL_ANCHOR.x,MASSIEL_ANCHOR.y,MASSIEL_HEIGHT);missing(key);
  stats.massielMotion={clip:key,source:'unavailable',fallback:idle?'massiel/read':'static-reference',ready:false,mesh:false};return false;
 }
 stats.massielMotion=flow;return false;
}
function mushuClipKey(cat){
 let key=cat.clip||'mushu/idle';
 if(cat.state==='chair')key='mushu/idle';
 if(cat.state==='pet'&&!hasClip(key))key=hasClip('mushu/ask')?'mushu/ask':'mushu/idle';
 return key;
}
function mushuClipOptions(cat,route,defaultHeight,heightScale){
 const transition=['rise','sit','wake','rest_to_sleep'].includes(cat.state);
 const moving=['walk','jump'].includes(cat.state);
 const alwaysAnimate=moving||transition||cat.state==='land'||cat.state==='pet';
 const controlled=moving||transition||(cat.state==='land'&&route?.current?.holdTerminal);
 return {motion:config.motion||alwaysAnimate,phase:controlled?cat.phase:null,facing:cat.facing,displayHeight:defaultHeight*heightScale};
}
function mushu(){const {cat,route}=actors;
 const behind=depthForCat(cat.y,cat.state,cat.onChair,cat.transfer)==='behind';
 const heightScale=perspectiveForCat(cat.y,cat.onChair);
 // Ground shadow is never above the seat or following vertical flying motion.
 if(!cat.transfer)shade(cat.x,cat.y+1,(cat.onChair?18:24)*heightScale,4*heightScale,cat.onChair?'#0006':'#0009');
 const key=mushuClipKey(cat);
 const duration=t-cat.segmentStart,defaultHeight=catHeight(key);
 const flow=actorClip('mushu',key,cat.x,cat.visualY,duration,mushuClipOptions(cat,route,defaultHeight,heightScale));
 if(!flow){sprite(MUSHU_FALLBACK[cat.state]||'mushu/sit_profile',cat.x,cat.visualY,defaultHeight*heightScale,{flip:cat.facing==='right'});missing(key);}
 stats.mushuMotion=flow||{clip:key,source:'static-fallback',ready:false,mesh:false};stats.catDepth=behind?'behind':'front';
}
function magical(){
 const age=t-magicStart,d=clipDuration('effects/magic',2);if(age<0||age>d)return;
 const flow=drawFlowClip(c,'effects/magic',361,176,age,{motion:true});
 if(!flow){/* No animated effect is fabricated from static art. */return;}
 stats.magicMotion=flow;
}
function drawDecorPreview(){
 if(config.telescope){const {asset,x,y,height,flip}=layout.telescope;shade(x,y-1,height*.34,height*.075,'#0006');sprite(asset,x,y,height,{flip});}
  if(preview&&!preview.installed&&preview.id==='chair')sprite('props/chair_front',layout.chair.x,layout.chair.y,layout.chair.height,{alpha:.8});
 if(preview&&!preview.installed&&preview.id==='telescope'){const a=layout.telescope;sprite(a.asset,a.x,a.y,a.height,{flip:a.flip,alpha:.8});}
}
function draw(){const {cat,mode,action}=actors;
 stats.layers=['background'];background();decorRuntime?.backdrop(c,W,H,t);roomLibrary.draw(c);stats.layers.push('library-cabinet');roomBack();stats.layers.push('room-back');
 decorRuntime?.draw(c,t,preview);stats.layers.push('decor-artifacts');
 drawDecorPreview();
 const ws=windowState;stats.windowInteraction=ws;
 if(config.window&&drawSnitch(c,ws,{ball:art['effects/snitch_body'].im,left:art['effects/snitch_wing_left'].im,right:art['effects/snitch_wing_right'].im}))stats.layers.push('snitch-flight');
 const depth=depthForCat(cat.y,cat.state,cat.onChair,cat.transfer);
 const paired=mode==='pet'&&action?.paired&&isClipReady(action.keys[0]);
 composeActorLayers({depth,paired,onChair:cat.onChair,transfer:cat.transfer},{
  mushu,chair:drawChair,chairFront,props:roomProps,massiel,layer:name=>stats.layers.push(name)
 });
 decorRuntime?.drawForeground(c,t);if(config.motion)magical();stats.frames++;
}

 return Object.freeze({
  render(scene){({actors,config,outfitId,t,windowState,decorRuntime,preview,steamBoostUntil,magicStart}=scene);draw();return {...stats};},
  transition(name,time){if(priorActors[name]?.ready)blends[name]={...priorActors[name],start:time};},
  resetOutfit(){priorActors.massiel=null;blends.massiel=null;},
  activeBlendKeys(time){return Object.values(blends).filter(v=>v&&time-v.start<.3).map(v=>v.clip);}
 });
}