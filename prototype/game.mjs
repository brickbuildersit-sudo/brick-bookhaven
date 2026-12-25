import {CONTACT_CLIP,chooseContactHome,contactApproval} from './contact-r47.mjs';
import {roomAudio,addSoundSettings} from './sound-runtime.mjs';
import {addAboutSettings,mountAbout} from './app-about.mjs';
import {initUpdates,addUpdateSettings,mountUpdatePanel} from './private-updates-ui.mjs';
import {ARTIFACTS,DECOR_ASSETS,DECOR_BY_ID,readDecoration,placeDecoration,placementFor} from './decor-catalog.mjs';
import {createDecorEditor} from './decor-editor.mjs';
import {createDecorRuntime} from './decor-runtime.mjs';
import {createHouseWallRenderer} from './house-wall.mjs';
import {mountWardrobe,readOutfit,equipOutfit} from './wardrobe.mjs';
import {setRobe,getRobe} from './robe-material.mjs';
import {createSceneContextMenu} from './scene-context.mjs';
import {actionIcon} from './radial-icons.mjs';
import {storeBookText,forgetBookText,metadataOnly,hydrateBookContents,updateBookStructure,loadBookStructure} from './book-content.mjs';
import {WALK_POLICY,PENDING_DIRECTIONS,walkCalibration,walkKinematics,walkFrame,unsupportedRoute} from './locomotion.mjs';
import {readLocalBook} from './local-books.mjs';
import {createLocalPlayer} from './local-player.mjs';
import {mountReaderV2,readAnchor,bookIdentity} from './reader-v2.mjs';
import {importComic,importImageEpub,forgetComic} from './comic-library.mjs';
import {mountComicReader} from './comic-reader.mjs';
import {mountPreparedPdfReader} from './pdf-prepared-reader.mjs';
import {documentFromText} from './reader-document.mjs';
import {activePackItems} from './pack-catalog.mjs';
import {buildPackMarket} from './pack-market.mjs';
import {mountShelf} from './physical-shelf.mjs';
import {createRoomLibraryRenderer,roomLibraryHit} from './room-library.mjs';
import {storeCoverWithColor,forgetAssignedCover} from './assigned-covers.mjs';
import {mountBookCovers,persistPdfCoverPair} from './book-covers.mjs';
import {createOriginalCatalog} from './original-catalog-r49.mjs';
import {readCatalog,mergeCatalog,localShelfBooks,selectView,types,numberOf,typeOf,catalogSnapshot} from './library-catalog-r49.mjs';
import {mountDriveSelection} from './library-drive-dialog-r49.mjs';
import {themedPrompt,chooseCollection,circularIcon,mobilePrompt} from './library-organize-r495.mjs';
import {forgetPdfPreparation} from './pdf-audio.mjs';
import {mountPdfReader,storePdf,forgetPdf,getStoredPdf} from './pdf-library.mjs';
import {PROP_POINTS,spriteAttachment,clipFireplace,glowAmount,drawSteam} from './scene-effects.mjs';
import {ROOM_LAYOUT} from './scene-layout.mjs';
import {drawFire,fireState} from './flame-field.mjs';
import {drawWindowSky} from './window-sky.mjs';
import {createWindowInteraction,createCasementRenderer,drawSnitch} from './window-interaction.mjs';
import {catHeight,CAT_WALK_SCALE,CAT_REST_HEIGHT,eased} from './actor-polish.mjs';
import {hasClip,clipInfo,clipDuration,pinClips,preloadClip,preloadClips,isClipReady,drawFlowClip,motionStatus,hitFlowClip} from "./flow-motion.mjs";
import {POINTS,distance,collisionAt,segmentCollision,walkSegments,chairRoute,exitChairRoute,depthForCat,perspectiveForCat} from "./scene-world.mjs";
const $=id=>document.getElementById(id);
let outfitId=readOutfit(localStorage);setRobe(outfitId);
const cv=$('scene'), c=cv.getContext('2d'), W=480,H=570;
const files=['backgrounds/room','backgrounds/room-wall-clean','backgrounds/house-banners','backgrounds/exterior','effects/snitch_body','effects/snitch_wing_left','effects/snitch_wing_right','massiel/read','massiel/casual-read','massiel/pet','massiel/drink','massiel/close','massiel/pet2','massiel/sip','mushu/sit_front','mushu/sit_profile','mushu/stand_profile','mushu/sleep','mushu/ask_pet','mushu/sit2','mushu/nuzzle','props/chair_front','props/rug',ROOM_LAYOUT.telescope.asset,'props/table','props/mug_left','props/books_stack','props/quill','props/book_open','effects/clouds','effects/embers','effects/owl_folded','effects/owl_open','effects/magic_swirl','effects/paper_castle','effects/paper_tree'];
files.push(...DECOR_ASSETS,'props/book_closed');
const art={};const sin=Math.sin,cos=Math.cos,lerp=(a,b,k)=>a+(b-a)*k,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),smooth=k=>k*k*(3-2*k);
const seed = JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}');
const config={motion:seed.motion??true,fire:seed.fire??true,window:seed.window??true,windowOpen:seed.windowOpen===true&&(seed.window??true),chair:seed.chair??true,telescope:seed.telescope??true,decorItems:readDecoration(seed.decorItems)};
const demo={title:'El búho de la luna',content:'Una luz parpadeaba en lo alto de la torre. Massiel cerró los ojos un instante y oyó el viento acariciar los vitrales. Mushu se acomodó a su lado, tan tranquilo como si el tiempo hubiese decidido quedarse allí.\n\nUn búho cruzó el cielo y dejó caer una pluma dorada. Ella sonrió: quizá una nueva historia comenzaba esa noche.\n\nLa pluma dibujó un camino de luz hasta la biblioteca. Tras el cristal, el castillo descansaba. Mushu levantó la cabeza y siguió la luz con los ojos. Massiel volvió a abrir el libro; algunas aventuras empiezan sin salir de casa.'};
let books=seed.books?.length?seed.books:[demo],bookIndex=clamp(seed.bookIndex||0,0,books.length-1),page=seed.page||0,bookmarks=seed.bookmarks||{},chispas=seed.chispas||0;
await hydrateBookContents(books);
const positions=seed.positions||{}, pdfPositions=seed.pdfPositions||{};
let removedProgress=seed.removedProgress||{};
let localPlayer=null, closePdf=null, closeShelf=null, activeCoverBook=null, closeActiveCover=null;
let readerReturnLibrary=false,libraryMotion=null,libraryNavEpoch=0,libraryCamera=null;
function save(){positions[bookIndex]=page;localStorage.setItem('bookhaven-lab-state',JSON.stringify({...config,books:metadataOnly(books),bookIndex,page,positions,pdfPositions,bookmarks,chispas,removedProgress}));}
function cleanImage(img,path){
 const o=document.createElement('canvas');o.width=img.width;o.height=img.height;const x=o.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0);
 if(path.startsWith('backgrounds/'))return {im:o,box:[0,0,o.width,o.height]};
 const data=x.getImageData(0,0,o.width,o.height),a=data.data;let l=o.width,t=o.height,r=0,b=0;
 for(let y=0;y<o.height;y++)for(let q=0;q<o.width;q++){let k=(y*o.width+q)*4+3,alpha=a[k]; if(!path.startsWith('effects/'))a[k]=alpha<60?0:Math.min(255,Math.round((alpha-60)*255/195));if(a[k]>100){l=Math.min(l,q);r=Math.max(r,q+1);t=Math.min(t,y);b=Math.max(b,y+1);}}
 x.putImageData(data,0,0);return {im:o,box:[Math.max(0,l-2),Math.max(0,t-2),Math.min(o.width,r+2)-Math.max(0,l-2),Math.min(o.height,b+2)-Math.max(0,t-2)]};
}
await Promise.all(files.map(path=>new Promise((ok,no)=>{let img=new Image();img.onload=()=>{art[path]=cleanImage(img,path);ok();};img.onerror=()=>no(Error(path));img.src='../assets/'+path+'.png';})));
const casementRenderer=createCasementRenderer();
const roomLibrary=await createRoomLibraryRenderer();
const houseWallRenderer=createHouseWallRenderer(art['backgrounds/room'].im,art['backgrounds/room-wall-clean'].im,art['backgrounds/house-banners'].im);
function sprite(path,x,y,h,opt={}){let {im,box:[a,b,w,d]}=art[path];let sw=h*w/d;c.save();c.translate(x,y);if(opt.flip)c.scale(-1,1);if(opt.rot)c.rotate(opt.rot);c.globalAlpha=opt.alpha??1;c.drawImage(im,a,b,w,d,-sw/2,-h,sw,h);c.restore();}
function shade(x,y,rx,ry,color){c.save();c.translate(x,y);c.scale(rx,ry);const g=c.createRadialGradient(0,0,0,0,0,1);g.addColorStop(0,color);g.addColorStop(1,'transparent');c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore();}
function poly(points,w,h){c.moveTo(points[0][0]*w,points[0][1]*h);for(let i=1;i<points.length;i++)c.lineTo(points[i][0]*w,points[i][1]*h);c.closePath();}
let decorEditor=null,decorRuntime=null;
let t=0,last=0,mode='read',modeStart=0,action=null,autoAt=12,autoGesture=0,magicStart=-100,catIdle=8,catCycle=0,queuedAction=null,loadingAction=null,petRequested=false,pendingChairRemoval=false,contactAskUntil=null;
let route=null,routeSerial=0,steamBoostUntil=-1;
const MASSIEL_ANCHOR={x:183,y:458},MASSIEL_HEIGHT=250;
const petPoint={x:338,y:456};
const pairKey=()=>outfitId==='casual'?CONTACT_CLIP+'_casual':CONTACT_CLIP;
let contactHome=chooseContactHome(collisionAt,config,petPoint);
let petHome=null;
const pairAnchorCompatible=contactApproval(clipInfo(pairKey()),MASSIEL_ANCHOR,petPoint,collisionAt,config);
const pairScaleApproved=pairAnchorCompatible;
const pairApproved=()=>['gryffindor-base','ravenclaw','hufflepuff','slytherin','casual'].includes(outfitId)&&hasClip(pairKey())&&contactApproval(clipInfo(pairKey()),MASSIEL_ANCHOR,petPoint,collisionAt,config);
const cat={x:contactHome.x,y:contactHome.y,state:'rest',onChair:false,transfer:false,facing:'left',distance:0,visualY:contactHome.y,segmentStart:0,clip:'mushu/idle',phase:0};
const ENV_KEYS=[];
const DEFAULT_KEYS=['massiel/read','mushu/idle',...ENV_KEYS];
const blends={massiel:null,mushu:null};const priorActors={massiel:null,mushu:null};
const stats={frames:0,mode:'read',catState:'rest',events:[],loaded:files.length,collisions:[],missingClips:{},maxBusy:0};
function event(name,extra={}){stats.events.push({name,ms:Math.round(t*1000),...extra});stats.events=stats.events.slice(-90);roomAudio.cue(name,extra);}
const windowGame=createWindowInteraction({initialOpen:config.windowOpen,emit:name=>{
 event(name);if(name==='window:open'||name==='window:closed'){config.windowOpen=name==='window:open';save();}
 if(name==='snitch:entering')msg('¡Una snitch dorada ha entrado!');
 if(name==='snitch:inside')msg('La snitch revolotea. Libérala desde la ventana.');
 if(name==='snitch:outside')msg('La snitch volvió a la noche.');
}});
function toggleWindow(){if(!config.window||!windowGame.snapshot().canToggle)return;const before=windowGame.snapshot();windowGame.toggle();msg(before.target===1?'Cerrando la ventana.':'Abriendo la ventana al aire de la noche.');}
function releaseSnitch(){if(config.window&&windowGame.release())msg('La snitch se dirige hacia la ventana.');}
function missing(key,why='No approved Flow clip'){if(stats.missingClips[key]!==why){stats.missingClips[key]=why;event('asset:missing',{key,why});}}
function msg(s){$('speech').textContent=s;}
function activePins(extra=[]){return [...DEFAULT_KEYS,...Object.values(blends).filter(v=>v&&t-v.start<.3).map(v=>v.clip),...(action?.keys||[]),...(route?.keys||[]),...extra, ...(cat.state==='sleep'?['mushu/sleep']:[]), ...(magicStart>=0&&t-magicStart<clipDuration('effects/magic',2)?['effects/magic']:[])];}
function refreshPins(extra=[]){pinClips(activePins(extra));}
refreshPins();
await preloadClips(DEFAULT_KEYS.filter(hasClip));
function catState(s,key='mushu/idle'){if(priorActors.mushu?.ready)blends.mushu={...priorActors.mushu,start:t};cat.state=s;cat.clip=key;cat.segmentStart=t;cat.phase=0;stats.catState=s;event('mushu:'+s,{x:cat.x,y:cat.y,depth:depthForCat(cat.y,s,cat.onChair,cat.transfer)});}
function setMode(m,keys=[],duration=0,resources=[]){
 if(priorActors.massiel?.ready)blends.massiel={...priorActors.massiel,start:t};mode=m;modeStart=t;stats.mode=m;action=m==='read'?null:{id:m,start:t,end:t+duration,keys,resources};event('massiel:'+m,{resources,ready:keys.length>0});refreshPins();
}
function isActorBusy(){return !!(action||petRequested||loadingAction);}
function canStart(name){return !isActorBusy()&&!(name==='pet'&&(route||cat.transfer));}
function queueAction(name){
 if(loadingAction===name||action?.id===name||(name==='pet'&&petRequested)||queuedAction===name)return false;
 // Last deliberate request replaces the one waiting, never the active action.
 queuedAction=name;msg('Un instante, terminando el movimiento…');event('action:queued',{action:name});return true;
}
function chooseDirectional(kind,facing){
 const base='mushu/'+kind,other=base+'_'+facing;
 if(hasClip(other))return other;
 const info=clipInfo(base);if(!hasClip(base)||!info)return null;
 if((info.facing||'left')!==facing&&info.mirrorSafe===false)return null;
 return base;
}
function routePlanKeys(segments,start=cat){
 let p=start,keys=[],lastFacing=cat.facing,lastClip=null;
 for(const s of segments){
  if(s.kind==='walk'||s.kind==='jump'){
   s.facing=s.to.x>p.x+1?'right':s.to.x<p.x-1?'left':lastFacing;lastFacing=s.facing;
   s.clip=chooseDirectional(s.kind,s.facing);if(!s.clip)return null;
   keys.push(s.clip);lastClip=s.clip;
  }else if(['rise','sit','wake','rest_to_sleep'].includes(s.kind)){s.facing=s.nextFacing||lastFacing;s.clip=chooseDirectional(s.kind,s.facing);if(!s.clip)return null;keys.push(s.clip);lastFacing=s.facing;}else{s.facing=lastFacing;s.clip=chooseDirectional('land',lastFacing)||'mushu/idle';if(s.clip==='mushu/idle'&&lastClip&&clipInfo(lastClip)?.includesLanding){s.clip=lastClip;s.holdTerminal=true;}else if(s.clip==='mushu/idle')missing('mushu/land');if(hasClip(s.clip))keys.push(s.clip);}
  p=s.to;
 }
 return [...new Set(keys)];
}
async function beginRoute(segments,kind,after){
 if(route||!segments)return false;
 if(!segments.length){after?.();return true;}
 const rejected=unsupportedRoute(segments,cat,clipInfo('mushu/walk'));
 if(rejected){stats.locomotionBlocked=rejected;event('route:blocked',{kind,...rejected});msg('Mushu se queda aquí. '+rejected.why);return false;}
 // Optional authored stationary transitions, no route translation until stand finishes.
 const first=segments[0],end=segments.at(-1).to;const moving=segments.some(q=>q.kind==='walk'||q.kind==='jump');
 const startsLeft=first.to.x<cat.x-1?'left':first.to.x>cat.x+1?'right':cat.facing;
 if(moving&&(cat.state==='rest'||cat.state==='chair'||cat.state==='sleep')&&chooseDirectional('rise',startsLeft))segments=[{kind:'rise',to:{x:cat.x,y:cat.y},nextFacing:startsLeft},...segments];
 if(moving&&cat.state==='sleep'&&chooseDirectional('wake',cat.facing))segments=[{kind:'wake',to:{x:cat.x,y:cat.y}},...segments];
 if(moving&&hasClip('mushu/sit'))segments=[...segments,{kind:'sit',to:{...end}}];
 const keys=routePlanKeys(segments);if(!keys){missing(segments.some(s=>s.kind==='jump')?'mushu/jump':'mushu/walk','Locomotion clip unavailable or missing requested direction');return false;}
 if(['sleep','pet-sleep'].includes(kind)&&!keys.includes('mushu/sleep'))keys.push('mushu/sleep');
 const candidate={id:++routeSerial,kind,segments,keys,index:0,after,current:null};
 route=candidate;refreshPins(keys);
 // Pin before decode; no visible movement starts until every required atlas is ready.
 const ok=await preloadClips(keys);if(route!==candidate)return false;
 if(!ok){route=null;refreshPins();msg('Mushu espera: falta una animación de su recorrido.');event('route:blocked',{kind});return false;}
 event('route:begin',{id:candidate.id,kind,waypoints:segments.map(s=>({...s.to,kind:s.kind}))});beginSegment();
 return true;
}
function abortRoute(hit){
 const failed=route;route=null;cat.transfer=false;cat.visualY=cat.y;
 if(['pet','wake-for-contact','pet-return','pet-sleep'].includes(failed?.kind)){petRequested=false;petHome=null;contactAskUntil=null;event('contact:aborted',{kind:failed.kind});}
 if(failed?.kind==='chair-removal')pendingChairRemoval=false;
 catState(cat.onChair?'chair':'rest');event('route:blocked',{hit});refreshPins();
}
function beginSegment(){
 if(!route)return;
 if(route.index>=route.segments.length){
  const finished=route;route=null;cat.transfer=false;cat.visualY=cat.y;catIdle=t+9;
  catState(cat.onChair?'chair':'rest','mushu/idle');
  event('route:end',{id:finished.id,kind:finished.kind,onChair:cat.onChair});finished.after?.();if(!petRequested)refreshPins();return;
 }
 route.keys=[...new Set(route.segments.slice(route.index).map(s=>s.clip).filter(hasClip))];if(['sleep','pet-sleep'].includes(route.kind))route.keys.push('mushu/sleep');refreshPins();
 const s=route.segments[route.index],from={x:cat.x,y:cat.y};
 const length=distance(from,s.to);
 if(s.kind==='walk'){
  const hit=segmentCollision(from,s.to,config);if(hit){stats.collisions.push({kind:'blocked-segment',hit,from,to:s.to});abortRoute(hit);return;}
 }
 const walkPhysics=s.kind==='walk'?walkKinematics(clipInfo(s.clip),perspectiveForCat(cat.y,cat.onChair)*CAT_WALK_SCALE):null;
 if(s.kind==='walk'&&!walkPhysics){abortRoute('unverified-walk-calibration');return;}
 let duration=s.kind==='walk'?length/walkPhysics.speed:s.kind==='jump'?clipDuration(s.clip,1.05):['rise','sit','wake','rest_to_sleep'].includes(s.kind)?clipDuration(s.clip,1):s.holdTerminal?.16:s.clip==='mushu/land'?clipDuration(s.clip,.35):.16;
 if(s.kind==='jump')duration=Math.max(.65,duration);
 cat.transfer=s.kind==='jump'||(s.kind==='land'&&s.chair);
 if(s.kind==='land'){cat.onChair=!!s.chair;cat.transfer=!!s.chair;}
 cat.facing=s.facing||cat.facing;cat.distance=0;cat.phase=0;
 route.current={...s,from,start:t,duration,length};
 catState(s.kind,s.clip);if(s.holdTerminal)cat.phase=1;event('route:segment',{id:route.id,index:route.index,kind:s.kind,from,to:s.to,depth:depthForCat(cat.y,s.kind,cat.onChair,cat.transfer)});
}
function advanceRoute(dt){
 if(!route?.current)return;
 const s=route.current,q=clamp((t-s.start)/s.duration,0,1),previous={x:cat.x,y:cat.y};
 // Short acceleration/deceleration, walk cadence is distance-locked.
 let phase=q;if(s.kind==='jump'&&Array.isArray(clipInfo(s.clip)?.travel)){const [a,b]=clipInfo(s.clip).travel;if(Number.isFinite(a)&&Number.isFinite(b)&&a>=0&&b<=1&&b>a)phase=clamp((q-a)/(b-a),0,1);}
 const k=s.kind==='walk'?q:smooth(phase);
 cat.x=lerp(s.from.x,s.to.x,k);cat.y=lerp(s.from.y,s.to.y,k);
 const distanceBefore=cat.distance;cat.distance+=distance(previous,cat);
 cat.visualY=cat.y-(s.kind==='jump'?Math.sin(phase*Math.PI)*55:0);
 if(s.kind==='walk'){
  const sample=walkFrame(clipInfo(s.clip),cat.distance,perspectiveForCat(cat.y,cat.onChair)*CAT_WALK_SCALE);
  if(!sample){cat.x=previous.x;cat.y=previous.y;cat.visualY=previous.y;abortRoute('unverified-walk-calibration');return;}
  cat.phase=sample.phase;cat.visualY=cat.y; // contact row is resolved by sampleCel
  const hit=collisionAt(cat.x,cat.y,config);
  if(hit){stats.collisions.push({kind:'runtime',hit,x:cat.x,y:cat.y});cat.x=previous.x;cat.y=previous.y;cat.visualY=previous.y;abortRoute(hit);return;}
  const cadence=walkKinematics(clipInfo(s.clip),perspectiveForCat(cat.y,cat.onChair)*CAT_WALK_SCALE);if(cadence){const quarter=cadence.stride/4,step=Math.floor(cat.distance/quarter);if(step>Math.floor(distanceBefore/quarter))roomAudio.cue('mushu:step',{x:cat.x,variant:step%2});}
 }else cat.phase=s.holdTerminal?1:q;
 if(q>=1){
  cat.x=s.to.x;cat.y=s.to.y;cat.visualY=cat.y;
  if(s.kind==='jump'){cat.onChair=s.direction==='up';}
  route.index++;beginSegment();
 }
}
function routeTo(dest){return cat.onChair?exitChairRoute(dest,config):walkSegments(cat,dest,config);}
async function requestChair(){
 if(!config.chair||cat.onChair||route||petRequested||loadingAction||pendingChairRemoval)return false;
 if(!hasClip('mushu/walk')&&!hasClip('mushu/walk_right')){missing('mushu/walk');return false;}
 if(!hasClip('mushu/jump')&&!hasClip('mushu/jump_right')){missing('mushu/jump');return false;}
 const segments=chairRoute(cat,config);if(!segments)return false;
 return beginRoute(segments,'chair',()=>{msg('Mushu se acomodó en el sillón.');});
}
async function requestExit(dest='catHome',kind='exit-chair',after=null){
 if(route)return false;
 const segments=routeTo(dest);if(!segments)return false;
 return beginRoute(segments,kind,after);
}
function requestChairVisibility(visible){
 if(visible){pendingChairRemoval=false;config.chair=true;save();return true;}
 if(!cat.onChair&&!cat.transfer&&route?.kind!=='chair'){config.chair=false;save();return true;}
 pendingChairRemoval=true;msg('El sillón se retirará cuando Mushu baje con seguridad.');event('chair:removal-deferred');
 // Defer rather than moving/teleporting a seated cat along with the decoration.
 return false;
}
function petRelease(reason){
 petRequested=false;petHome=null;contactAskUntil=null;catIdle=t+12;refreshPins();event('contact:flow-end',{reason});
}
async function sleepAfterPet(){
 if(!petRequested)return;
 if(!hasClip('mushu/rest_to_sleep')||!hasClip('mushu/sleep')){msg('Mushu ha vuelto; su animación de sueño falta.');petRelease('sleep-missing');return;}
 refreshPins(['mushu/rest_to_sleep','mushu/sleep']);
 if(!await preloadClips(['mushu/rest_to_sleep','mushu/sleep'])||!petRequested){petRelease('sleep-blocked');return;}
 const ok=await beginRoute([{kind:'rest_to_sleep',to:{x:cat.x,y:cat.y}}],'pet-sleep',()=>{
  catState('sleep','mushu/sleep');event('contact:home-rest',{x:cat.x,y:cat.y});msg('Mushu vuelve a dormir.');petRelease('home-rest');
 });
 if(!ok)petRelease('sleep-route-blocked');
}
async function returnAfterPet(){
 if(!petRequested)return;
 const destination=petHome||contactHome;
 catState('rest');msg('Mushu vuelve a su rincón.');
 const path=routeTo(destination);
 if(path&&await beginRoute(path,'pet-return',sleepAfterPet))return;
 event('contact:return-blocked',{destination});msg('El regreso está bloqueado; Mushu espera aquí.');petRelease('return-blocked');
}
async function startPetContact(){
 if(!petRequested)return;
 if(distance(cat,petPoint)>1||cat.onChair||cat.transfer||route){event('contact:aborted',{reason:'not-arrived'});petRelease('not-arrived');return;}
 if(!pairApproved()){missing(pairKey(),'Falta la toma conjunta revisada: mano completa, contacto y retirada a escala.');event('contact:asset-pending',{clip:pairKey()});msg('Mushu te saludó. La caricia auténtica aún está pendiente.');await returnAfterPet();return;}
 const chosen=pairKey();refreshPins([chosen]);
 if(!await preloadClip(chosen)||chosen!==pairKey()||!pairApproved()||!petRequested){event('contact:asset-pending',{clip:pairKey()});await returnAfterPet();return;}
 setMode('pet',[pairKey()],clipDuration(pairKey(),3),['cat','hand','book','contact-zone']);action.paired=true;action.touchAt=t+clipInfo(pairKey()).contactContract.touch/24;action.contactStarted=false;
 event('contact:reach',{cat:{x:cat.x,y:cat.y},clip:pairKey()});msg('Massiel acerca su mano.');
}
async function startPetAsk(){
 if(!petRequested)return;
 if(distance(cat,petPoint)>1){petRelease('not-arrived');return;}
 event('contact:settled',{x:cat.x,y:cat.y});
 if(hasClip('mushu/ask')){
  refreshPins(['mushu/ask']);if(await preloadClip('mushu/ask')){
   if(!petRequested)return;
   catState('ask','mushu/ask');contactAskUntil=t+clipDuration('mushu/ask',1.6);msg('Mushu pide un poco de cariño.');return;
  }
 }
 missing('mushu/ask');event('mushu:call');contactAskUntil=t+.8;
}
async function startPet(){
 if(!$('sheet').hidden||decorEditor?.active)return false;
 if(!canStart('pet'))return queueAction('pet');
 if(collisionAt(petPoint.x,petPoint.y,config)){msg('El lugar de saludo está ocupado.');event('contact:blocked',{reason:'contact-obstruction'});return false;}
 contactHome=chooseContactHome(collisionAt,config,petPoint);
 if(distance(contactHome,petPoint)<1||segmentCollision(contactHome,petPoint,config)){msg('El rincón de regreso está ocupado.');event('contact:blocked',{reason:'home-obstruction'});return false;}
 petHome={...contactHome};
 petRequested=true;loadingAction='pet';event('contact:reserved',{x:petPoint.x,y:petPoint.y,home:petHome});msg('Mushu se acerca a recibir cariño.');
 loadingAction=null;
 if(distance(cat,petPoint)<=1&&!cat.onChair){
  if(cat.state==='sleep'){if(!chooseDirectional('wake',cat.facing)||!await beginRoute([{kind:'wake',to:{x:cat.x,y:cat.y}}],'wake-for-contact',startPetAsk)){petRelease('wake-missing');return false;}return true;}
  await startPetAsk();return true;
 }
 if(cat.state==='sleep'&&!chooseDirectional('wake',cat.facing)){petRelease('wake-missing');return false;}
 const path=routeTo(petPoint);
 const ok=path&&await beginRoute(path,'pet',startPetAsk);
 if(!ok){petRelease('approach-blocked');msg('Mushu espera: falta animación de su recorrido.');event('contact:blocked');}
 return !!ok;
}
async function startGesture(name){
 if(name==='pet')return startPet();
 if(name==='drink'&&!drinkApproved()){msg('Tomar café: falta una animación de recogida y devolución de la taza.');return false;}
 if(!canStart(name))return queueAction(name);
 const key='massiel/'+name;loadingAction=name;refreshPins([key]);
 const ready=hasClip(key)&&await preloadClip(key);
 if(name==='look')doMagic();
 if(!ready)missing(key);
 loadingAction=null;
 if(name==='drink'&&ready)steamBoostUntil=-1;
 setMode(name,ready?[key]:[],ready?clipDuration(key,2):1.7,name==='drink'&&ready?['hand','book','cup']:['hand','book']);
 const labels={page:'Massiel pasa una página.',drink:'Una taza caliente y una noche tranquila.',look:'Las luces del castillo siguen despiertas.',adjust:'Massiel se acomoda para seguir leyendo.'};
 const fallbackLabel={drink:'La taza humea. Aún falta animar a Massiel tomando café.',look:'El paisaje de la ventana sigue vivo. Aún falta animar la mirada de Massiel.'};
 msg(ready?(labels[name]||'Una noche tranquila.'):(fallbackLabel[name]||'La animación de '+(gestureLabels[name]||name)+' aún no está disponible.'));
 return true;
}
const pet=()=>startGesture('pet'),tea=()=>startGesture('drink'),look=()=>startGesture('look'),turnPage=()=>startGesture('page'),adjust=()=>startGesture('adjust');
function doMagic(){
 magicStart=t;event('ventana:magia');if(hasClip('effects/magic')){refreshPins(['effects/magic']);preloadClip('effects/magic');}else missing('effects/magic');
}
async function idleCat(){
 if(route||petRequested||loadingAction||pendingChairRemoval)return;
 catIdle=t+10;catCycle++;
 if(cat.onChair){await requestExit('catHome');return;}
 if(cat.state==='sleep'){if(chooseDirectional('wake',cat.facing)&&await beginRoute([{kind:'wake',to:{x:cat.x,y:cat.y}}],'wake'))return;catState('rest');refreshPins();return;}
 if(catCycle%4===1){/* R7: depth locomotion not approved; no automatic fake chair traversal. */return;}
 if(catCycle%4===2){
  if(hasClip('mushu/sleep')){refreshPins(['mushu/sleep']);await preloadClip('mushu/sleep');if(route||petRequested)return;const sleep=()=>{catState('sleep','mushu/sleep');refreshPins();};
   if(chooseDirectional('rest_to_sleep',cat.facing)&&await beginRoute([{kind:'rest_to_sleep',to:{x:cat.x,y:cat.y}}],'sleep',sleep))return;sleep();}
  else missing('mushu/sleep');
  return;
 }
 /* R47 contact is deliberate only. */
 /* R7: no automatic front/back movement using the lateral source. */
}
let nextAudioSync=0,lastWingTick=-1,lastWingAt=-Infinity;
function update(dt){
 t+=dt;windowGame.step(dt,config.window);const ws=windowGame.snapshot();if(t>=nextAudioSync){nextAudioSync=t+.10;roomAudio.setScene({fire:config.fire,window:config.window,windowAmount:Math.round(ws.amount*20)/20,snitchVisible:!!ws.flightPoint,snitchTransit:ws.transit,snitchX:ws.flightPoint?.x||240});}
 // Natural recorded multi-wing flutter, paced by the same visual wing frequency; no repeated individual clicks.
 if(config.window&&ws.flightPoint&&ws.transit>.06&&$('sheet').hidden){const speed=ws.flight==='inside'?4.2:5.5;const tick=Math.floor((ws.clock*speed+.25)/4);if(tick!==lastWingTick&&t-lastWingAt>.69){lastWingTick=tick;lastWingAt=t;roomAudio.cue('snitch:flap',{transit:ws.transit,x:ws.flightPoint.x,y:ws.flightPoint.y,variant:tick%2,durationMs:740});}}else if(lastWingTick!==-1){lastWingTick=-1;lastWingAt=-Infinity;roomAudio.cue('snitch:stop');}advanceRoute(dt);if(contactAskUntil!==null&&t>=contactAskUntil&&$('sheet').hidden&&!decorEditor?.active){contactAskUntil=null;startPetContact();}
 if(mode==='pet'&&action?.paired&&!action.contactStarted&&t>=action.touchAt){action.contactStarted=true;cat.state='pet';msg('Massiel acaricia a Mushu.');event('contact:begin',{paired:true,contactReady:true,cat:{x:cat.x,y:cat.y}});}
 if(action&&t>=action.end){
  const returning=mode==='pet';
  if(returning)event('contact:end',{paired:true});
  setMode('read');autoAt=Math.max(autoAt,t+6);
  if(returning)returnAfterPet();else msg('De vuelta al libro.');
 }
 if(pendingChairRemoval&&!route&&!cat.transfer&&!petRequested){
  if(cat.onChair){if(!loadingAction){loadingAction='chair-removal';requestExit('catHome','chair-removal',()=>{config.chair=false;pendingChairRemoval=false;save();decorEditor?.refresh();msg('Sillón retirado.');}).then(ok=>{loadingAction=null;if(!ok){pendingChairRemoval=false;msg('No se retiró el sillón: falta el descenso seguro.');}});}}
  else{config.chair=false;pendingChairRemoval=false;save();decorEditor?.refresh();}
 }
 if(queuedAction&&canStart(queuedAction)&&$('sheet').hidden&&!decorEditor?.active){const next=queuedAction;queuedAction=null;startGesture(next);}
 if(config.motion&&!$('sheet').hidden){/* Don't start ambient interactions behind a modal. */}
 else if(config.motion){
  if(t>catIdle&&!route&&!petRequested&&!loadingAction){catIdle=t+12;idleCat();}
  if(t>=autoAt&&!isActorBusy()&&!queuedAction){autoAt=t+13;const choices=['page','look','adjust'].filter(k=>hasClip('massiel/'+k)&&(k!=='look'||config.window));if(choices.length)startGesture(choices[(autoGesture++)%choices.length]);}
 }
 stats.catState=cat.state;
 $('catstatus').textContent=({rest:'tranquilo',walk:'explorando',jump:'saltando',land:'aterrizando',rise:'levantándose',sit:'sentándose',wake:'despertando',rest_to_sleep:'acomodándose para dormir',sleep:'durmiendo',chair:'en el sillón',ask:'pidiendo cariño',pet:action?.paired?'recibiendo cariño':'respondiendo'})[cat.state]||cat.state;
 stats.maxBusy=Math.max(stats.maxBusy,action?1:0);
}
function background(){
 const {image:original,theme}=houseWallRenderer.paint(outfitId),ext=art['backgrounds/exterior'].im;const room=roomLibrary.backdrop(original);
 if(stats.houseWall!==theme.id){stats.houseWall=theme.id;$('realmLabel').textContent=theme.label;}
 c.drawImage(room,0,0,1448,700,0,0,W,232);c.drawImage(room,0,700,1448,386,0,232,W,H-232);
 if(config.window){
   c.save();c.beginPath();const xs=[[760,820],[836,865],[897,945],[958,994],[1026,1073],[1085,1114],[1144,1173],[1185,1229]],ys=[[123,186],[195,255],[263,324],[332,395],[403,491]];
   for(const [x1,x2] of xs)for(const [y1,y2] of ys)c.rect(x1/1448*W,y1/1448*W,(x2-x1)/1448*W,(y2-y1)/1448*W);c.clip();
   stats.windowMotion=drawWindowSky(c,ext,t,{motion:config.motion||mode==='look'});c.restore();
   casementRenderer.draw(c,windowGame.snapshot().amount,()=>drawWindowSky(c,ext,t,{motion:config.motion||mode==='look'}));
 }
 const g=c.createLinearGradient(0,236,0,H);g.addColorStop(0,'#07070a00');g.addColorStop(1,'#100807bb');c.fillStyle=g;c.fillRect(0,236,W,H-236);
}
function roomBack(){
 const hearth=fireState(t,config.fire,config.motion);
 const flicker=glowAmount(t,config.motion)*hearth.light;
 if(flicker>.001){shade(34,200,117,113,'rgba(246,103,28,'+(.23*flicker)+')');shade(42,226,96,29,'rgba(246,112,44,'+(.15*flicker)+')');}
 c.save();clipFireplace(c,W,232);
 if(flicker>.001)shade(36,195,35,62,'rgba(251,132,42,'+(.29*flicker)+')');
 const {x,y,height}=ROOM_LAYOUT.fire;
 stats.fireMotion=drawFire(c,x,y,height,t,{enabled:config.fire,motion:config.motion,state:hearth});c.restore();
 
 sprite('props/rug',238,486,166);
}
function drawChair(){
 if(!config.chair)return;const {x,y,height}=ROOM_LAYOUT.chair;shade(x+1,y+7,height*.475,height*.114,'#0008');sprite('props/chair_front',x,y,height);
}
// Original chair artwork is re-painted through three furniture-only masks.
// The back is behind the cat; both armrests and cushion front are in front of
// the occupied seat. No alpha/mesh transformations are performed.
function chairFront(){
 if(!config.chair)return;
 const chair=ROOM_LAYOUT.chair;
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
function drinkApproved(){return hasClip('massiel/drink')&&clipInfo('massiel/drink')?.ownsCup===true;}
function cupVisible(){return !(mode==='drink'&&action?.keys.includes('massiel/drink')&&drinkApproved()&&isClipReady('massiel/drink'));}
function roomProps(){
 sprite('props/table',58,474,90);sprite('props/books_stack',54,439,43);
 stats.cupVisible=cupVisible();
 if(stats.cupVisible){
  sprite('props/mug_left',63,407,43);
  const rim=spriteAttachment(art['props/mug_left'].box,63,407,43,PROP_POINTS.mug);
  stats.steamMotion=drawSteam(c,rim.x,rim.y,t,{enabled:config.motion||t<steamBoostUntil,intensity:t<steamBoostUntil?1.5:1});
 }else stats.steamMotion={source:'suppressed-for-authored-cup',enabled:false};
}
const gestureLabels={page:'pasar página',drink:'tomar café',look:'mirar la ventana',adjust:'acomodarse',pet:'acariciar'};
const MUSHU_FALLBACK={rest:'mushu/sit_profile',sleep:'mushu/sleep',chair:'mushu/sit_profile',ask:'mushu/ask_pet',pet:'mushu/nuzzle',land:'mushu/sit_profile',walk:'mushu/stand_profile',jump:'mushu/stand_profile'};
function actorClip(actor,key,x,y,elapsed,options={}){
 const before=priorActors[actor];
 if(before?.clip!==key){
  if(before?.ready&&!before.clip.startsWith('pair/pet')&&!key.startsWith('pair/pet')&&isClipReady(before.clip)){
   blends[actor]={...before,start:t};refreshPins();
  }else blends[actor]=null;
 }
 const b=blends[actor],age=b?t-b.start:1;
 // The cup is owned by the drink atlas; avoid a double cup at its handoff.
 const seconds=(key==='massiel/drink'||b?.clip==='massiel/drink')?.12:.25;
 const transition=b&&age<seconds?{...b,weight:1-eased(age/seconds)}:null;
 const result=drawFlowClip(c,key,x,y,elapsed,{...options,transition});
 if(result)priorActors[actor]=result;
 if(b&&age>=seconds){blends[actor]=null;refreshPins();}
 return result;
}
function massiel(){
 const key=mode==='pet'&&!action?.paired&&!hasClip('massiel/pet')?'massiel/read':'massiel/'+mode;
 shade(MASSIEL_ANCHOR.x,456,114,14,'#0009');
 if(action?.paired&&mode==='pet'){
  const pair=drawFlowClip(c,action.keys[0],MASSIEL_ANCHOR.x,MASSIEL_ANCHOR.y,t-modeStart,{motion:true});
  if(pair){priorActors.massiel=priorActors.mushu=pair;stats.massielMotion=stats.mushuMotion=pair;return true;}
 }
 const flow=actorClip('massiel',key,MASSIEL_ANCHOR.x,MASSIEL_ANCHOR.y,key==='massiel/read'?t:t-modeStart,{motion:key!=='massiel/read'||config.motion,displayHeight:MASSIEL_HEIGHT});
 if(!flow){
  const idle=mode!=='read'&&drawFlowClip(c,'massiel/read',MASSIEL_ANCHOR.x,MASSIEL_ANCHOR.y,t,{motion:config.motion,displayHeight:MASSIEL_HEIGHT});
  if(!idle)sprite(outfitId==='casual'?'massiel/casual-read':'massiel/read',MASSIEL_ANCHOR.x,MASSIEL_ANCHOR.y,MASSIEL_HEIGHT);missing(key);
  stats.massielMotion={clip:key,source:'unavailable',fallback:idle?'massiel/read':'static-reference',ready:false,mesh:false};return false;
 }
 stats.massielMotion=flow;return false;
}
function mushu(){
 const behind=depthForCat(cat.y,cat.state,cat.onChair,cat.transfer)==='behind';
 const heightScale=perspectiveForCat(cat.y,cat.onChair);
 // Ground shadow is never above the seat or following vertical flying motion.
 if(!cat.transfer)shade(cat.x,cat.y+1,(cat.onChair?18:24)*heightScale,4*heightScale,cat.onChair?'#0006':'#0009');
 let key=cat.clip||'mushu/idle';
 if(cat.state==='chair')key='mushu/idle';
 if(cat.state==='pet'&&!hasClip(key))key=hasClip('mushu/ask')?'mushu/ask':'mushu/idle';
 const info=clipInfo(key),duration=t-cat.segmentStart,defaultHeight=catHeight(key);
 const flow=actorClip('mushu',key,cat.x,cat.visualY,duration,{motion:config.motion||cat.state==='walk'||cat.state==='jump'||cat.state==='land'||cat.state==='pet'||['rise','sit','wake','rest_to_sleep'].includes(cat.state),phase:cat.state==='walk'||cat.state==='jump'||['rise','sit','wake','rest_to_sleep'].includes(cat.state)||(cat.state==='land'&&route?.current?.holdTerminal)?cat.phase:null,facing:cat.facing,displayHeight:defaultHeight*heightScale});
 if(!flow){sprite(MUSHU_FALLBACK[cat.state]||'mushu/sit_profile',cat.x,cat.visualY,defaultHeight*heightScale,{flip:cat.facing==='right'});missing(key);}
 stats.mushuMotion=flow||{clip:key,source:'static-fallback',ready:false,mesh:false};stats.catDepth=behind?'behind':'front';
}
function magical(){
 const age=t-magicStart,d=clipDuration('effects/magic',2);if(age<0||age>d)return;
 const flow=drawFlowClip(c,'effects/magic',361,176,age,{motion:true});
 if(!flow){/* No animated effect is fabricated from static art. */return;}
 stats.magicMotion=flow;
}
function draw(){
 stats.layers=['background'];background();decorRuntime?.backdrop(c,W,H,t);roomLibrary.draw(c);stats.layers.push('library-cabinet');roomBack();stats.layers.push('room-back');
 decorRuntime?.draw(c,t,decorEditor?.preview);stats.layers.push('decor-artifacts');
 if(config.telescope){const {asset,x,y,height,flip}=ROOM_LAYOUT.telescope;shade(x,y-1,height*.34,height*.075,'#0006');sprite(asset,x,y,height,{flip});}
 const preview=decorEditor?.preview;
 if(preview&&!preview.installed&&preview.id==='chair')sprite('props/chair_front',ROOM_LAYOUT.chair.x,ROOM_LAYOUT.chair.y,ROOM_LAYOUT.chair.height,{alpha:.8});
 if(preview&&!preview.installed&&preview.id==='telescope'){const a=ROOM_LAYOUT.telescope;sprite(a.asset,a.x,a.y,a.height,{flip:a.flip,alpha:.8});}
 const ws=windowGame.snapshot();stats.windowInteraction=ws;
 if(config.window&&drawSnitch(c,ws,{ball:art['effects/snitch_body'].im,left:art['effects/snitch_wing_left'].im,right:art['effects/snitch_wing_right'].im}))stats.layers.push('snitch-flight');
 const depth=depthForCat(cat.y,cat.state,cat.onChair,cat.transfer);
 const paired=mode==='pet'&&action?.paired&&isClipReady(action.keys[0]);
 if(depth==='behind'&&!paired&&!cat.onChair&&!cat.transfer){mushu();stats.layers.push('mushu-rear');drawChair();stats.layers.push('chair');}
 else{
  drawChair();stats.layers.push('chair-back');
  if(depth==='behind'&&!paired){mushu();stats.layers.push('mushu-rear');if(cat.onChair||cat.transfer){chairFront();stats.layers.push('chair-front-occlusion');}}
 }
 roomProps();stats.layers.push('room-props');
 const usedPair=massiel();stats.layers.push(usedPair?'pair-contact':'massiel');
 if(depth==='front'&&!usedPair){mushu();stats.layers.push('mushu-front');}
 decorRuntime?.drawForeground(c,t);if(config.motion)magical();stats.frames++;
}
function frame(ts){if(!last)last=ts;const dt=Math.min(.05,(ts-last)/1000);last=ts;if(!document.hidden)update(dt);draw();refreshSceneContext(ts);requestAnimationFrame(frame);}requestAnimationFrame(frame);
// Resolve the actual displayed object footprint; no blanket left/right
// screen regions that can trigger actions on empty floor or hidden furniture.
function spriteHit(path,px,py,x,y,h,flip=false,tolerance=3){
 const obj=art[path];if(!obj)return false;const {im,box:[a,b,w,d]}=obj,s=h/d;
 const sx=a+w/2+(px-x)/s*(flip?-1:1),sy=b+(py-y+h)/s;
 const ctx=im.getContext('2d',{willReadFrequently:true});
 for(const [dx,dy] of [[0,0],[-tolerance,0],[tolerance,0],[0,-tolerance],[0,tolerance]]){
  const u=Math.floor(sx+dx/s),v=Math.floor(sy+dy/s);
  if(u>=a&&u<a+w&&v>=b&&v<b+d&&ctx.getImageData(u,v,1,1).data[3]>70)return true;
 }
 return false;
}
function catHit(x,y){
 const h=perspectiveForCat(cat.y,cat.onChair),rendered=stats.mushuMotion;
 const occluded=depthForCat(cat.y,cat.state,cat.onChair,cat.transfer)==='behind'&&hitFlowClip(stats.massielMotion,x,y,MASSIEL_ANCHOR.x,MASSIEL_ANCHOR.y,MASSIEL_HEIGHT);
 if(occluded)return false;
 if(rendered?.clip?.startsWith('pair/pet47'))return x>cat.x-72&&x<cat.x+102&&y>cat.y-166&&y<cat.y+6;
 const info=clipInfo(rendered?.clip);
 return hitFlowClip(rendered,x,y,cat.x,cat.visualY,catHeight(rendered?.clip)*h)||
   (!rendered?.ready&&spriteHit(MUSHU_FALLBACK[cat.state]||'mushu/sit_profile',x,y,cat.x,cat.visualY,catHeight(rendered?.clip)*h,cat.facing==='right'));
}
let contextTarget=null,contextSyncAt=-Infinity,contextBook=null,contextPageCount=0;
const contextMenu=createSceneContextMenu(cv,{
 getTheme:()=>outfitId,resolve:id=>contextSpec(id),isVisible:()=>$('sheet').hidden&&!decorEditor?.active,
 onOpen:({id,actions})=>{contextTarget=id;event('context:open',{id,actions});},
 onClose:()=>{contextTarget=null;event('context:close');}
});
function contextCanPage(){
 const current=books[bookIndex];if(contextBook!==current){contextBook=current;contextPageCount=pages().length;}
 return page<contextPageCount-1;
}
function viewLandscape(fromTelescope=false){
 if(fromTelescope&&!config.telescope||!fromTelescope&&!config.window)return false;
 const body=sheet(fromTelescope?'Observatorio':'Paisaje de la ventana');const image=el('img');image.src='../assets/backgrounds/exterior.png';image.alt='Castillo y paisaje nocturno';image.style.cssText='width:100%;border-radius:8px;object-fit:contain';
 body.append(image,el('p',fromTelescope?'Vista del paisaje desde la sala. La animación de Massiel utilizando el telescopio sigue pendiente.':'Vista del paisaje nocturno de la sala.','muted'));
 button('Volver a la sala',()=>{$('sheet').hidden=true;},body);event('context:landscape',{source:fromTelescope?'telescope':'window'});return true;
}
function warmCup(){steamBoostUntil=t+2;msg('El café todavía está caliente.');event('context:coffee-steam');}
function actionsFor(id){
 if(id==='library')return {title:'Librero',actions:[{id:'open-library',icon:'read',label:'Abrir biblioteca',run:()=>$('library').click()}]};
 if(id==='mushu')return {title:'Mushu',actions:[
  {id:'pet',icon:'pet',label:pairApproved()?'Acariciar a Mushu':'Llamar a Mushu',description:pairApproved()?'Mushu se acerca antes de que Massiel lo acaricie.':'Mushu responde con un maullido; la toma conjunta de la caricia está pendiente.',enabled:!isActorBusy()&&!route&&(hasClip('mushu/ask')||hasClip('mushu/pet')),run:pet},
  {id:'cat-info',icon:'cat',label:'Conocer a Mushu',run:()=>{const b=sheet('Mushu');const i=el('img');i.src='../assets/mushu/sit_front.png';i.alt='Mushu';i.style.cssText='width:100%;max-height:230px;object-fit:contain';b.append(i,el('p','Mushu · '+$('catstatus').textContent));button('Volver a la sala',()=>{$('sheet').hidden=true;},b);}}]};
 if(id==='coffee'&&cupVisible())return {title:'Taza de café',actions:[
  {id:'drink',icon:'drink',label:'Tomar café',enabled:drinkApproved()&&!isActorBusy(),description:drinkApproved()?'':'Animación de Massiel pendiente',run:tea},
  {id:'steam',icon:'steam',label:'Observar vapor',description:'El café aún está caliente.',run:warmCup}]};
 if(id==='telescope'&&config.telescope)return {title:'Telescopio',actions:[{id:'observe',icon:'telescope',label:'Observar',description:'Ver el paisaje nocturno.',run:()=>viewLandscape(true)},{id:'constellations',icon:'star',label:'Descubrir constelaciones',run:()=>{const b=sheet('Constelaciones');const i=el('img');i.src='../assets/backgrounds/exterior.png';i.alt='El cielo nocturno';i.style.cssText='width:100%;border-radius:9px';b.append(i,el('p','Orión · La Osa Mayor · Casiopea. Busca las formas en el cielo de la noche.','muted'));}}]};
 if(id==='window'&&config.window){
  const ws=windowGame.snapshot();
  return {title:'Ventana',actions:[
   {id:'window-toggle',icon:ws.target?'window-close':'window-open',label:ws.closePending?'Esperando que pase la snitch':ws.target?'Cerrar ventana':'Abrir ventana',description:ws.flight==='inside'&&!ws.target?'Abre el cristal; después podrás liberar la snitch.':'Abre o cierra el cristal de la sala.',enabled:ws.canToggle,run:toggleWindow},
   ...(ws.flight==='inside'?[{id:'snitch-release',icon:'snitch',label:'Liberar snitch',description:'La esfera sale solo cuando tú lo decides.',enabled:ws.canRelease,run:releaseSnitch}]:[]),
   {id:'window-look',icon:'landscape',label:'Mirar por la ventana',description:hasClip('massiel/look')?'Massiel observa el paisaje.':'Animación de Massiel pendiente; abre para ver la noche.',enabled:ws.openForView&&hasClip('massiel/look')&&!isActorBusy(),run:look}
  ]};
 }
 if(id==='fireplace')return {title:'Chimenea',actions:[{id:'fire-toggle',icon:config.fire?'extinguish':'fire',label:config.fire?'Apagar fuego':'Encender fuego',run:()=>{config.fire=!config.fire;save();event('context:fire',{enabled:config.fire});msg(config.fire?'El fuego ilumina la sala.':'La chimenea descansa.');}}]};
 if(id==='chair'&&config.chair)return {title:'Sillón',actions:[{id:'read-chair',icon:'read',label:'Leer tranquilamente',run:()=>openReader()},{id:'chair-cat',icon:'chair',label:'Invitar a Mushu al sillón',description:'Recorrido en profundidad pendiente',enabled:false}]};
 if(id==='massiel')return {title:'Massiel',actions:[
  {id:'read',icon:'read',label:'Seguir leyendo',run:()=>openReader()},
  {id:'page',icon:'page',label:'Pasar página',enabled:hasClip('massiel/page')&&!isActorBusy()&&contextCanPage(),run:()=>{if(contextCanPage()){page++;chispas++;save();meta();turnPage();}}},
  {id:'audio',icon:'audio',label:'Escuchar audiolibro',run:()=>openReader(true)},
  {id:'wardrobe',icon:'wardrobe',label:'Cambiar vestuario',run:()=>$('character').click()}
 ]};
 return null;
}
// One registry of live object anchors and configured actions. Positions are
// scene coordinates; moving Mushu follows its own projected position.
const CONTEXT_OBJECTS=['massiel','mushu','fireplace','window','telescope','chair','coffee','library',...ARTIFACTS.map(i=>i.id)];
function contextSpec(id){
 if(DECOR_BY_ID[id]&&id!=='chair'&&id!=='telescope')return decorRuntime?.spec(id)||null;
 const info=actionsFor(id);if(!info)return null;
 const tel=ROOM_LAYOUT.telescope,chair=ROOM_LAYOUT.chair;
 const anchors={
  massiel:{x:262,y:305,preferred:0,icon:'person'},
  library:{x:433,y:117,preferred:180,icon:'read'},
  mushu:{x:cat.x+12,y:cat.visualY-CAT_REST_HEIGHT*perspectiveForCat(cat.y,cat.onChair)-10,preferred:-90,icon:'cat'},
  fireplace:{x:42,y:158,preferred:0,icon:config.fire?'fire':'extinguish'},
  window:{x:315,y:101,preferred:90,icon:windowGame.snapshot().target?'window-close':'window-open'},
  telescope:{x:tel.x-7,y:tel.y-tel.height*.72,preferred:180,icon:'telescope'},
  chair:{x:chair.x-20,y:chair.y-chair.height*.68,preferred:180,icon:'chair'},
  coffee:{x:63,y:365,preferred:0,icon:'drink'}
 };
 const a=anchors[id];return a?{id,...info,...a}:null;
}
function contextObjects(){return CONTEXT_OBJECTS.map(contextSpec).filter(Boolean);}
function refreshSceneContext(ts){
 if(ts-contextSyncAt<75)return;contextSyncAt=ts;contextMenu.sync(contextObjects(),ts);
}
function openContext(id){const spec=contextSpec(id);return spec?contextMenu.open(spec):false;}
function objectAt(x,y){
 // Foreground actor masks are tested before furniture actually behind them.
 if(catHit(x,y))return 'mushu';
 if(cupVisible()&&spriteHit('props/mug_left',x,y,63,407,43))return 'coffee';
 if(hitFlowClip(stats.massielMotion,x,y,MASSIEL_ANCHOR.x,MASSIEL_ANCHOR.y,MASSIEL_HEIGHT))return 'massiel';
 const tel=ROOM_LAYOUT.telescope;if(config.telescope&&spriteHit(tel.asset,x,y,tel.x,tel.y,tel.height,tel.flip))return 'telescope';
 const chair=ROOM_LAYOUT.chair;if(config.chair&&spriteHit('props/chair_front',x,y,chair.x,chair.y,chair.height))return 'chair';
 const artifact=decorRuntime?.hit(x,y);if(artifact)return artifact;
 if(x>=4&&x<=77&&y>=115&&y<=224)return 'fireplace';
 if(config.window&&x>=250&&x<=414&&y>=39&&y<=167)return 'window';
 if(roomLibraryHit(x,y))return 'library';
 return null;
}
cv.addEventListener('pointerup',e=>{
 const r=cv.getBoundingClientRect(),x=(e.clientX-r.left)*W/r.width,y=(e.clientY-r.top)*H/r.height;
 if(!$('sheet').hidden)return;
 if(decorEditor?.active){decorEditor.hit(x,y);return;}
 const id=objectAt(x,y);if(id){openContext(id);}else contextMenu.close();
});
cv.addEventListener('keydown',e=>{
 if(decorEditor?.active)return;
 if(!['Enter',' '].includes(e.key))return;e.preventDefault();
 const objects=contextObjects();
 contextMenu.open({id:'objects',title:'Habitación',x:240,y:300,actions:objects.map(s=>({id:s.id,label:s.title,icon:s.icon,run:()=>openContext(s.id)}))},{keyboard:true});
});
$('openbook').onclick=()=>openReader();$('listen').onclick=()=>openReader(true);$('popup').onclick=story;
const backgroundRegions=[...document.querySelectorAll('.app > .room-scroll')];
const sheetInert=()=>backgroundRegions.forEach(el=>el.inert=!$('sheet').hidden);
new MutationObserver(()=>{sheetInert();if($('sheet').hidden)roomAudio.setScene({scene:'room',narrating:false});}).observe($('sheet'),{attributes:true,attributeFilter:['hidden']});
function sheet(title){
  decorEditor?.close();
  libraryNavEpoch++;libraryCamera?.cancel();libraryCamera=null;
  if(!['Lectura','Audiolibro','PDF original','Biblioteca'].includes(title))readerReturnLibrary=false;
  contextMenu.close();stopVoice();closeShelf?.();closeShelf=null;libraryMotion=null;
  const panel=$('sheet');
  panel.dataset.panel=title==='Vestuario de Massiel'?'wardrobe':title==='Biblioteca'?'library':(['Lectura','Audiolibro','PDF original'].includes(title)?'reader':'short');
  $('sheetTitle').textContent=title;$('sheetBody').replaceChildren();panel.hidden=false;sheetInert();panel.scrollTop=0;roomAudio.setScene({scene:panel.dataset.panel==='reader'?'reader':panel.dataset.panel==='library'?'library':title==='Vestuario de Massiel'?'wardrobe':'menu',narrating:false});
  return $('sheetBody');
}
function el(tag,txt,cls){let n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n;}
function button(label,fn,container){let b=el('button',label,'tile');b.onclick=fn;container.append(b);return b;}
function closeToRoom(){
 decorEditor?.close();
 libraryNavEpoch++;libraryCamera?.cancel();libraryCamera=null;readerReturnLibrary=false;librarySelection=null;
 const panel=$('sheet'),wasLibrary=!panel.hidden&&panel.dataset.panel==='library';
 panel.hidden=true;sheetInert();stopVoice();roomAudio.setScene({scene:'room',narrating:false});closeShelf?.();closeShelf=null;libraryMotion=null;
 if(wasLibrary&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&config.motion){
   libraryCamera=cv.animate([{transform:'translateX(-35%) scale(2.5)',transformOrigin:'92% 25%'},{transform:'none',transformOrigin:'92% 25%'}],{duration:450,easing:'cubic-bezier(.2,.7,.2,1)'});
 }
}
$('close').onclick=()=>{if(readerReturnLibrary&&['Lectura','Audiolibro','PDF original'].includes($('sheetTitle').textContent)){readerReturnLibrary=false;showLibrary('local');return;}closeToRoom();};
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('sheet').hidden&&!document.querySelector('.r49-drive-dialog'))$('close').click();});
$('room').onclick=closeToRoom;
function pages(){let text=books[bookIndex].content,arr=[],rest=text;while(rest.length>460){let i=rest.lastIndexOf(' ',460);if(i<100)i=460;arr.push(rest.slice(0,i));rest=rest.slice(i).trimStart();}arr.push(rest);return arr;}
function meta(){
  const current=books[bookIndex],ps=pages();roomLibrary.syncBooks(books);page=clamp(page,0,ps.length-1);
  $('booktitle').textContent=current.title;
  const anchor=readAnchor(current),block=current.structure?.blocks.find(x=>x.id===anchor?.block);
  $('bookstatus').textContent=current.comicKey?'Lectura gráfica · '+(current.metadata?.pages||0)+' páginas':block?(block.sourcePage?'Pág. '+block.sourcePage+' (original)':'Progreso: '+Math.round(100*(block.offset+(anchor.offset||0))/Math.max(1,current.structure.length))+' %'):!current.content.trim()&&current.pdfKey?'PDF · Pág. '+(pdfPositions[current.pdfKey]||1)+' / '+(current.metadata?.pages||'?'):'Continuar lectura';
  $('progress').style.width=(current.pdfKey?Math.min(100,100*(pdfPositions[current.pdfKey]||1)/Math.max(1,current.metadata?.pages||1)):(page+1)/ps.length*100)+'%';
  if(activeCoverBook!==current){
    activeCoverBook=current;closeActiveCover?.();closeActiveCover=null;
    const cover=$('activeBookCover');cover.replaceChildren();
    if(!current.format){const art=el('img');art.src='../assets/reader/demo-cover-flat-r25.png';art.alt='';cover.append(art);}
    else cover.append(el('span',current.format.toUpperCase(),'active-cover-format'));
    if(current.pdfKey||current.coverFront)closeActiveCover=mountBookCovers(cover,current);
  }
}
meta();
function stopVoice(){localPlayer?.destroy();localPlayer=null;closePdf?.();closePdf=null;}
window.addEventListener('pagehide',stopVoice);
function openReaderLegacy(audio=false){
  const current=books[bookIndex];
  if(current.textUnavailable&&!current.pdfKey){const unavailable=sheet('Lectura');unavailable.append(el('p','El texto guardado no está disponible. Vuelve a importar el archivo original.','muted'));return;}
  if(!audio&&current.pdfKey&&!current.content.trim()){openPdf();return;}
  const b=sheet(audio?'Audiolibro':'Lectura'),ps=pages();page=clamp(page,0,ps.length-1);
  b.append(el('p',books[bookIndex].title,'readerfoot'));
  const player=el('section',null,'local-player');player.setAttribute('aria-label','Reproductor local');
  const status=el('p',null,'muted');status.setAttribute('role','status');
  const controls=el('div',null,'player-controls');
  const play=button('Reproducir',()=>{},controls),pause=button('Pausar',()=>{},controls),stop=button('Detener',()=>{},controls);
  player.append(el('h3',audio?'Reproducir libro':'Narración de esta página'),controls,status);
  const paper=el('div',ps[page],'paper'),ctr=el('div',null,'pagecontrols');
  if(audio)b.append(player);
  const pageLabel=el('p','Página '+(page+1)+' / '+ps.length,'readerfoot');
  b.append(pageLabel,ctr,paper);
  if(!audio)b.append(player);
  const move=i=>{page=clamp(i,0,ps.length-1);turnPage();meta();save();openReader(audio);};
  const prev=button('‹ Anterior',()=>move(page-1),ctr),next=button('Siguiente ›',()=>{chispas++;move(page+1);},ctr);
  const updateProgress=()=>{prev.disabled=page===0;next.disabled=page===ps.length-1;};
  updateProgress();
  const tools=el('div',null,'panel-actions');b.append(tools);
  if(current.pdfKey)button('Ver PDF original',openPdf,tools);
  if(audio)button('Leer sin audiolibro',()=>openReader(false),tools);
  else button('Abrir audiolibro',()=>openReader(true),tools);
  button('Marcar página',()=>{bookmarks[bookIndex]=page;save();msg('Marcador guardado.');openReader(audio);},tools);
  if(bookmarks[bookIndex]!=null)button('Ir al marcador',()=>move(bookmarks[bookIndex]),tools);
  if(audio)b.append(el('p','Narración continua desde esta página. La exportación WAV en Android se limita a la página actual.','muted'));
  let exportButton,exportStatus;
  if(audio){
    exportStatus=el('p',null,'muted');exportStatus.setAttribute('role','status');
    exportButton=button('Exportar esta página a WAV',()=>{},player);
    player.append(exportStatus);
  }
  const onPageEnd=audio?()=>{
    if(page>=ps.length-1)return null;
    page++;chispas++;
    paper.textContent=ps[page];pageLabel.textContent='Página '+(page+1)+' / '+ps.length;
    updateProgress();turnPage();meta();
    try{save();}catch{}
    return ps[page];
  }:undefined;
  localPlayer=createLocalPlayer({play,pause,stop,status,exportButton,exportStatus,title:books[bookIndex].title,bookLanguage:current.metadata?.language,onPageEnd});
  localPlayer.setPage(ps[page]);
}
async function openReader(audio=false){
 const current=books[bookIndex];
 if(current.comicKey||current.pdfKey){
  // First opening of a legacy short PDF: map its old semantic anchor to
  // an original page without reimporting or removing its legacy text record.
  if(current.pdfKey&&current.textKey&&!pdfPositions[current.pdfKey])try{
   const anchor=readAnchor(current);if(anchor){const old=await loadBookStructure(current.textKey);const source=old?.blocks?.find(b=>b.id===anchor.block)?.sourcePage;if(source)pdfPositions[current.pdfKey]=source;}
  }catch{}
  if(books[bookIndex]!==current)return;openGraphic(current,{audio});return;
 }
 if(!current.content?.trim()||current.textUnavailable){if(current.pdfKey){openPdf();return;}openReaderLegacy(audio);return;}
 const target=sheet(audio?'Audiolibro':'Lectura');$('sheet').dataset.panel='reader-v2';
 target.append(el('p','Abriendo el libro…','readerfoot'));
 if(!current.structure&&current.textKey){try{current.structure=await loadBookStructure(current.textKey);}catch{}}
 if(!target.isConnected||$('sheet').hidden||$('sheet').dataset.panel!=='reader-v2'||books[bookIndex]!==current)return;
 current.structure ||= documentFromText(current.content,current.format);
 target.replaceChildren();
 localPlayer=mountReaderV2(target,current,current.structure,{audio,onClose:()=>$('close').click(),onPdf:current.pdfKey?()=>openGraphic(current):null,onAnchor:a=>{
  const b=current.structure.blocks.find(x=>x.id===a.block);
  if(!b)return;
  page=clamp(Math.floor((b.offset+(a.offset||0))/Math.max(1,current.structure.length)*pages().length),0,pages().length-1);
  try{save();meta();}catch{}
 }});
}
function openGraphic(current,{audio=false,pageAt=null}={}){
 const target=sheet('PDF original');$('sheet').dataset.panel='reader-v2';
 localPlayer=mountComicReader(target,current,{initialPage:pageAt??pdfPositions[current.pdfKey]??null,showAudioHint:audio,onClose:()=>$('close').click(),onPrepared:(meta,page)=>openPreparedPdf(current,meta,page),onProgress:(i,total)=>{if(current.pdfKey)pdfPositions[current.pdfKey]=i+1;try{save();}catch{}}});
}
function openPreparedPdf(current,meta,sourcePage){
 if(books[bookIndex]!==current)return;
 const target=sheet('Audiolibro');$('sheet').dataset.panel='reader-v2';
 localPlayer=mountPreparedPdfReader(target,current,meta,{page:sourcePage,audio:true,onClose:()=>$('close').click(),onOriginal:pageAt=>openGraphic(current,{pageAt}),onProgress:pageAt=>{pdfPositions[current.pdfKey]=pageAt;try{save();}catch{}}});
}
function openPdf(){
  const current=books[bookIndex];
  if(!current.pdfKey)return;
  const b=sheet('PDF original');
  b.append(el('p',current.title,'readerfoot'));
  if(current.content.trim())button('Volver al texto',()=>openReader(false),b);
  else b.append(el('p','Este PDF no contiene texto narrable. Puedes leer las páginas originales.','muted'));
  closePdf=mountPdfReader(b,current.pdfKey,{page:pdfPositions[current.pdfKey]??1,savePage:n=>{
    pdfPositions[current.pdfKey]=n;
    try{save();}catch{}
  }});
}
function story(){
  const b=sheet('Cuento desplegable'),stage=el('div',null,'story-diorama'),img=el('img');
  img.src='../assets/effects/owl_folded.png';img.alt='El búho de la luna';stage.append(img);
  const tools=el('div',null,'panel-actions');
  b.append(el('p','El búho guarda un secreto en sus alas.','story-note'),stage,tools);
  let opened=false;
  const toggle=button('Desplegar',()=>{
    opened=!opened;stage.dataset.open=String(opened);toggle.textContent=opened?'Plegar':'Desplegar';
    toggle.setAttribute('aria-expanded',String(opened));img.src='../assets/effects/owl_'+(opened?'open':'folded')+'.png';
  },tools);
  toggle.setAttribute('aria-expanded','false');
  img.onclick=()=>toggle.click();
  button('Volver a leer',()=>openReader(),tools);
}
function useBook(index,audio=false){
  readerReturnLibrary=$('sheetTitle').textContent==='Biblioteca'&&!$('sheet').hidden;
  if(bookIndex!==index){positions[bookIndex]=page;bookIndex=index;page=positions[index]??0;}
  save();meta();openReader(audio);
}
async function importBook(file,{source,progress}={}){
  if(source&&driveIndex(source.id,source.legacyId)>=0)return {...books[driveIndex(source.id,source.legacyId)],duplicate:true};
  let contentHash=null;
  // Only hash bounded imports; do not duplicate the underlying source bytes in storage.
  if(file.size<=64*1024*1024&&globalThis.crypto?.subtle){
    const digest=await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
    contentHash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
  }
  const existing=contentHash?books.find(b=>b.contentHash===contentHash):null;
  if(existing){
    if(source&&driveIndex(source.id)<0){
      const previous=existing.driveIds;
      existing.driveIds=[...new Set([...(Array.isArray(existing.driveIds)?existing.driveIds:[]),source.id])];
      try{save();}catch(error){existing.driveIds=previous;throw error;}
    }
    return {...existing,duplicate:true};
  }
  const record=/\.(cbz|cbr)$/i.test(file.name)?await importComic(file):(/\.epub$/i.test(file.name)?await importImageEpub(file):null)||await readLocalBook(file,{onProgress:progress,allowVisualOnly:true,deferPdf:true});
  if(contentHash)record.contentHash=contentHash;
  if(record.format==='pdf'){
    record.pdfKey=await storePdf(file);
    try{
      const {warnings=[],...covers}=await persistPdfCoverPair(file);
      Object.assign(record,covers);record.warnings.push(...warnings);
    }catch{record.warnings.push('No se pudieron precargar las cubiertas del PDF; se reintentará desde la copia local.');}
  }
  if(record.embeddedCover){try{const {key,color}=await storeCoverWithColor(record.embeddedCover);record.coverFront=key;record.coverFrontColor=color;record.coverFrontKind='embedded';}catch{record.warnings.push('No se pudo guardar la portada del EPUB.');}delete record.embeddedCover;}
  if(source){
    record.driveId=source.id;
    if(Array.isArray(source.path))record.collectionPath=source.path;
    if(source.title)record.title=source.title;
  }
  try{if(record.content)record.textKey=await storeBookText(record.content,record.structure);}catch(error){
    if(record.pdfKey)await forgetPdf(record.pdfKey).catch(()=>{});if(record.comicKey)await forgetComic(record.comicKey).catch(()=>{});
    for(const key of [record.coverFront,record.coverBack])if(key)await forgetAssignedCover(key).catch(()=>{});
    throw error;
  }
  const progressKeys=[record.contentHash,source?.id,source?.legacyId].filter(Boolean);
  const previous=progressKeys.map(k=>removedProgress[k]).find(Boolean);
  if(previous){record.progressIdentity=previous.identity;if(record.pdfKey&&previous.pdfPage!=null)pdfPositions[record.pdfKey]=previous.pdfPage;positions[books.length]=previous.page||0;if(previous.bookmark!=null)bookmarks[books.length]=previous.bookmark;if(Array.isArray(previous.collectionPathOverride))record.collectionPathOverride=previous.collectionPathOverride;}
  const next=[...books,record];
  positions[bookIndex]=page;
  const savedIndex=bookIndex,savedPage=page;
  try{
    localStorage.setItem('bookhaven-lab-state',JSON.stringify({...config,books:metadataOnly(next),bookIndex:savedIndex,page:savedPage,positions,pdfPositions,bookmarks,chispas,removedProgress}));
  }catch{if(record.pdfKey)await forgetPdf(record.pdfKey).catch(()=>{});if(record.comicKey)await forgetComic(record.comicKey).catch(()=>{});for(const key of [record.coverFront,record.coverBack])if(key)await forgetAssignedCover(key).catch(()=>{});if(record.textKey)await forgetBookText(record.textKey).catch(()=>{});throw Error('No hay espacio local suficiente para guardar este libro.');}
  books=next;bookIndex=savedIndex;page=savedPage;meta();
  return record;
}
const driveIndex=(id,legacyId=null)=>{const v2=remoteCatalog.find(b=>b.legacyId===id)?.id;const keys=[id,legacyId,v2].filter(Boolean);return books.findIndex(book=>keys.includes(book.driveId)||(Array.isArray(book.driveIds)&&book.driveIds.some(key=>keys.includes(key))));};
let updateUnifiedLibrary=()=>{}, updateDriveState=()=>{};
let remoteCatalog=readCatalog(localStorage);
const pendingKey='bookhaven-library-download-pending-r49';
function readPending(){try{const ids=JSON.parse(localStorage.getItem(pendingKey)||'[]');return Array.isArray(ids)?ids.filter(id=>typeof id==='string'&&id.length<=512&&!books.some(b=>b.driveId===id||b.driveIds?.includes(id))).slice(0,5000):[];}catch{return [];}}
let pendingDownloads=new Set(readPending());
function persistPending(){try{localStorage.setItem(pendingKey,JSON.stringify([...pendingDownloads]));}catch{}}

const driveLibrary=createOriginalCatalog({
  importBook:async(file,source)=>importBook(file,{source}),
  alreadyImported:(id,book)=>driveIndex(id,book?.legacyId)>=0,
  onImported:async(record,source)=>{pendingDownloads.delete(source.id);persistPending();await updateUnifiedLibrary(record,source);},
  onBatchComplete:()=>updateDriveState(),
  onCatalogComplete:entries=>{remoteCatalog=catalogSnapshot(localStorage,entries);},
  onStateChange:()=>updateDriveState(),
});
let localBatch={busy:false,total:0,done:0,imported:0,failed:0,duplicates:0,paused:false,pauseRequested:false,cancelRequested:false,cancelled:0,currentTitle:'',message:'',queue:[]},localRunning=false,lastSource='drive';
const localState=()=>localBatch;
const driveState=()=>driveLibrary.getState?.()??{connected:false,busy:false,total:0,done:0};
function localStart(files){
 if(!files.length||localBatch.busy||driveState().busy)return;
 lastSource='local';
 localBatch={busy:true,total:files.length,done:0,imported:0,failed:0,duplicates:0,paused:false,pauseRequested:false,cancelRequested:false,cancelled:0,currentTitle:'',message:'',queue:files.slice()};
 updateDriveState();void localNext();
}
function localFinish(){
 const s=localBatch;s.cancelled=s.queue.length;s.queue=[];s.busy=false;s.paused=false;s.pauseRequested=false;s.cancelRequested=false;s.currentTitle='';
 s.message=s.imported+' nuevo(s)'+(s.duplicates?' · '+s.duplicates+' ya existente(s)':'')+(s.failed?' · '+s.failed+' con error':'')+(s.cancelled?' · '+s.cancelled+' cancelado(s)':'');
 updateDriveState();
}
async function localNext(){
 const s=localBatch;if(localRunning||!s.busy)return;
 if(s.cancelRequested||!s.queue.length){localFinish();return;}
 if(s.pauseRequested){s.paused=true;updateDriveState();return;}
 const file=s.queue.shift();localRunning=true;s.currentTitle=file.name;updateDriveState();
 try{const record=await importBook(file);if(record.duplicate)s.duplicates++;else s.imported++;await updateUnifiedLibrary(record,null);}
 catch(error){s.failed++;s.lastError=String(error.message||error).slice(0,220);}
 finally{s.done++;localRunning=false;s.currentTitle='';updateDriveState();queueMicrotask(localNext);}
}
function localPause(){if(localBatch.busy){localBatch.pauseRequested=true;if(!localRunning)localBatch.paused=true;updateDriveState();}}
function localResume(){if(localBatch.busy){localBatch.pauseRequested=false;localBatch.paused=false;updateDriveState();void localNext();}}
function localCancel(){if(localBatch.busy){localBatch.cancelRequested=true;localBatch.paused=false;localBatch.pauseRequested=false;updateDriveState();void localNext();}}
let libraryQuery='',librarySelection=null,libraryType='Todos',libraryPath=[],libraryCrumbs=[],librarySort='number';
let lastLibraryProgressKey='',lastLibraryProgressAt=0;
// Local-only organization, with atomic shelf metadata update before GC.
async function removeLocalBook(actual){
 const i=books.indexOf(actual);if(i<0||!actual.format)throw Error('Este ejemplar no se puede quitar.');
 const previous={books,bookIndex,page,positions:{...positions},bookmarks:{...bookmarks},pdfPositions:{...pdfPositions},removedProgress};
 positions[bookIndex]=page;
 const record={identity:bookIdentity(actual),page:positions[i]||0,bookmark:bookmarks[i],pdfPage:pdfPositions[actual.pdfKey],collectionPathOverride:actual.collectionPathOverride};
 const keys=[actual.contentHash,actual.driveId,...(actual.driveIds||[])].filter(Boolean);
 removedProgress={...removedProgress};for(const k of keys)removedProgress[k]=record;
 // Bound retained metadata; content is never retained in this registry.
 for(const k of Object.keys(removedProgress).slice(0,Math.max(0,Object.keys(removedProgress).length-5000)))delete removedProgress[k];
 const remap=o=>{const copy={...o};for(const k of Object.keys(o))delete o[k];for(const [k,v] of Object.entries(copy)){const n=Number(k);if(Number.isInteger(n)&&n!==i)o[n>i?n-1:n]=v;}};
 remap(positions);remap(bookmarks);if(actual.pdfKey)delete pdfPositions[actual.pdfKey];
 books=books.filter(b=>b!==actual);if(!books.length)books=[demo];
 bookIndex=previous.bookIndex===i?Math.max(0,Math.min(i,books.length-1)):previous.bookIndex>i?previous.bookIndex-1:previous.bookIndex;
 page=positions[bookIndex]??0;
 try{save();}catch(e){books=previous.books;bookIndex=previous.bookIndex;page=previous.page;removedProgress=previous.removedProgress;for(const [dest,src] of [[positions,previous.positions],[bookmarks,previous.bookmarks],[pdfPositions,previous.pdfPositions]]){for(const k of Object.keys(dest))delete dest[k];Object.assign(dest,src);}throw Error('No se pudo actualizar el librero. No se borró el libro.');}
 meta();
 const jobs=[];const exclusive=(field)=>actual[field]&&!books.some(b=>b[field]===actual[field]);
 if(exclusive('pdfKey'))jobs.push(forgetPdf(actual.pdfKey),forgetPdfPreparation(actual.pdfKey));
 if(exclusive('comicKey'))jobs.push(forgetComic(actual.comicKey));
 if(exclusive('textKey'))jobs.push(forgetBookText(actual.textKey));
 for(const k of [actual.coverFront,actual.coverBack])if(k&&!books.some(b=>b.coverFront===k||b.coverBack===k))jobs.push(forgetAssignedCover(k));
 const results=await Promise.allSettled(jobs);
 return results.every(r=>r.status==='fulfilled');
}
function showLibrary(){
  const b=sheet('Biblioteca');
  const head=$('sheet').querySelector('.sheethead'),close=$('close');
  const oldSearch=head.querySelector('.r49-library-search-button');oldSearch?.remove();
  const searchHead=el('button',null,'r49-library-search-button');searchHead.type='button';searchHead.setAttribute('aria-label','Buscar en la biblioteca');searchHead.append(actionIcon('search'));head.insertBefore(searchHead,close);
  const nav=el('div',null,'r49-library-nav'),crumb=el('div',null,'r49-library-crumb'),tabs=el('div',null,'r49-library-tabs'),sortBar=el('div',null,'r49-library-sort');nav.append(crumb,tabs,sortBar);b.append(nav);
  const tools=el('div',null,'library-tools library-tools-r26');tools.hidden=!libraryQuery;
  const search=el('input',null,'library-search');search.type='search';search.placeholder='Buscar en mis libros';search.setAttribute('aria-label','Buscar un libro');search.value=libraryQuery;
  const clearSearch=el('button',null,'library-search-clear');clearSearch.type='button';clearSearch.setAttribute('aria-label','Cerrar búsqueda');clearSearch.append(actionIcon('close'));
  tools.append(search,clearSearch);b.append(tools);
  const input=el('input',null,'file-control r26-file-input');input.id='local-book-input';input.type='file';/* The local provider may label CBZ/CBR as opaque binary. Show all files; import validates format and contents. */input.multiple=true;input.setAttribute('aria-label','Seleccionar archivo de libro');b.append(input);
  const badge=el('span',null,'library-drive-badge');badge.setAttribute('role','status');crumb.append(badge);
  const strip=el('section',null,'library-sync-strip');strip.hidden=true;strip.setAttribute('aria-label','Progreso de importación');
  const sourceIcon=el('span',null,'library-sync-source'),track=el('div',null,'library-sync-track'),line=el('div',null,'library-sync-line'),status=el('p',null,'library-sync-title'),sub=el('p',null,'library-sync-detail'),bar=el('progress',null,'library-sync-progress'),percent=el('span',null,'library-sync-percent'),controls=el('div',null,'library-sync-controls');
  status.setAttribute('role','status');status.setAttribute('aria-live','polite');bar.setAttribute('aria-label','Archivos procesados');line.append(status,percent);track.append(line,bar,sub);strip.append(sourceIcon,track,controls);b.append(strip);
  const shelfHost=el('div',null,'library-cabinet-host');b.append(shelfHost);
  let unmountLocal,active=true,iconSource='',controlSignature='',progressTimer=0,dialog=null,viewKind=null;
  const state=()=>localState().busy?{...localState(),source:'local'}:driveState().busy?{...driveState(),source:'drive'}:lastSource==='local'?{...localState(),source:'local'}:{...driveState(),source:'drive'};
  const busy=()=>localState().busy||driveState().busy;
  function clearFilter(){libraryQuery='';librarySelection=null;search.value='';tools.hidden=true;}
  const sourceFor=id=>driveLibrary.getCatalog().find(b=>b.id===id)||remoteCatalog.find(b=>b.id===id);
  const hasLocal=id=>driveIndex(id,sourceFor(id)?.legacyId)>=0;
  function runDrive(forceRefresh=false){
    if(dialog||localState().busy||driveState().busy)return;
    lastSource='drive';
    const cached=driveState().connected&&['complete','legacy'].includes(driveState().catalogStatus);
    const liveCatalog=()=>driveLibrary.getCatalog();
    dialog=mountDriveSelection($('sheet'),{getCatalog:()=>{const d=driveState();if(d.connected&&!d.busy&&['complete','legacy'].includes(d.catalogStatus))return liveCatalog();const map=new Map(remoteCatalog.map(b=>[b.id,b]));for(const b of liveCatalog())map.set(b.id,b);return [...map.values()];},getFolders:()=>driveLibrary.getFolders(),getState:()=>driveState(),alreadyLocal:hasLocal,canDownload:driveLibrary.canDownload,getLiveIds:()=>new Set(liveCatalog().map(b=>b.id)),getConstraints:driveLibrary.constraints,getPending:()=>[...pendingDownloads],
      onConfirm:(selected,{wifiOnly,allowMobile})=>{
        if(!selected.length)return false;
        const eligible=selected.filter(b=>driveLibrary.canDownload(b)&&driveIndex(b.id,b.legacyId)<0);
        if(!eligible.length)throw Error('No hay libros nuevos seleccionados.');
        remoteCatalog=mergeCatalog(localStorage,remoteCatalog,selected);
        // Navigate to the first target so the physical arrival is visible.
        const path=selected[0].path||[],same=path.length>0&&selected.every(b=>JSON.stringify((b.path||[]).map(p=>p.id))===JSON.stringify(path.map(p=>p.id)));
        if(same){const type=typeOf(selected[0]);libraryType=selected.every(b=>typeOf(b)===type)?type:'Todos';libraryPath=path.map(p=>p.id);libraryCrumbs=path.map(p=>p.title);clearFilter();}
        if(!driveLibrary.download(eligible,{wifiOnly,allowMobile}))throw Error(driveState().message||'No se inició la descarga. Revisa conexión y espacio.');
        for(const book of eligible)pendingDownloads.add(book.id);persistPending();return true;
      },
      onClose:()=>{dialog=null;if(['connecting','refreshing'].includes(driveState().phase))driveLibrary.cancel();nav.inert=false;shelfHost.inert=false;tools.inert=false;drawShelf();},
      onCancel:()=>driveLibrary.cancel(),onRetry:()=>{if(!busy())driveLibrary.startSync();}});
    nav.inert=true;shelfHost.inert=true;tools.inert=true;if(forceRefresh||!cached)driveLibrary.startSync();dialog?.render();
  }
  function resumeDrive(){
    const d=driveState(),gate=driveLibrary.constraints();
    if(d.networkPaused&&gate.network!=='wifi'){
      if(gate.network==='offline'){msg('Sin conexión.');return;}
      if(d.wifiOnly){msg('Conéctate a Wi-Fi para continuar.');return;}
      mobilePrompt($('sheet'),d.remaining,d.pendingBytes,()=>driveLibrary.resume({allowMobile:true}));
    }else driveLibrary.resume();
  }
  function moveLocal(book){
    if(busy())return;const actual=books[book.index];if(!actual?.format)return;
    chooseCollection($('sheet'),book,localShelfBooks(books,remoteCatalog),async path=>{
      const previous=actual.collectionPathOverride;actual.collectionPathOverride=path;
      try{save();}catch(e){actual.collectionPathOverride=previous;throw Error('No se pudo guardar la colección.');}
      await unmountLocal?.returnBook({focus:false});librarySelection=null;drawShelf();msg('Libro movido a '+(path.map(p=>p.title).join(' / ')||'Sin colección')+'.');
    });
  }
  function removeLocal(book){
    if(busy())return;const actual=books[book.index];if(!actual?.format)return;
    const fromDrive=!!(actual.driveId||actual.driveIds?.length);
    themedPrompt($('sheet'),{title:'Quitar del librero',detail:actual.title+'. '+(fromDrive?'Se eliminará la copia descargada; el archivo en Drive queda intacto.':'Se eliminará la copia de BookHaven. El archivo original no se modifica.')+' Se conserva el progreso cuando se reconoce el libro al reimportarlo.',icon:'remove',confirmIcon:'remove',confirmLabel:'Quitar copia local',onConfirm:async()=>{
      await unmountLocal?.returnBook({focus:false});const complete=await removeLocalBook(actual);librarySelection=null;drawShelf();msg(complete?'Libro retirado del librero.':'Libro retirado; queda una limpieza de archivos locales pendiente.');
    }});
  }
  function searchToggle(){tools.hidden=!tools.hidden;if(!tools.hidden)search.focus();else{clearFilter();drawShelf();}}
  searchHead.onclick=searchToggle;
  function currentView(){return selectView(localShelfBooks(books,remoteCatalog),{type:libraryType,path:libraryPath,query:libraryQuery,sort:librarySort});}
  function updateNav(view){
    crumb.replaceChildren();const back=el('button');back.type='button';back.setAttribute('aria-label','Volver a colección anterior');back.append(actionIcon('left'));back.disabled=!libraryPath.length&&!libraryQuery;back.onclick=()=>{if(libraryQuery)clearFilter();else{libraryPath.pop();libraryCrumbs.pop();librarySelection=null;}drawShelf();};
    crumb.append(back,el('span',libraryQuery?'Resultados de búsqueda':libraryPath.length?[libraryType==='Todos'?'Colecciones':libraryType,...libraryCrumbs].join(' / '):'Colecciones'),badge);
    tabs.replaceChildren();tabs.hidden=libraryPath.length>0;
    for(const type of types){const x=el('button');x.type='button';x.setAttribute('aria-label',type);x.title=type;x.append(actionIcon({'Todos':'library','Libros':'read','Cómics':'cover','Manuales':'page'}[type]));x.setAttribute('aria-pressed',String(type===libraryType));x.onclick=()=>{if(type===libraryType)return;libraryType=type;libraryPath=[];libraryCrumbs=[];clearFilter();drawShelf();};tabs.append(x);}
    sortBar.replaceChildren();sortBar.hidden=!libraryPath.length&&!libraryQuery;
    if(!sortBar.hidden){const count=el('span',view.count+' descargados');const order=circularIcon(librarySort==='number'?'sortnumber':'sorttitle',librarySort==='number'?'Ordenar por título':'Ordenar por número',()=>{librarySort=librarySort==='number'?'title':'number';librarySelection=null;drawShelf();});order.setAttribute('aria-label',librarySort==='number'?'Orden: número. Cambiar a título':'Orden: título. Cambiar a número');sortBar.append(count,order);}
    tabs.hidden=!sortBar.hidden;
  }

  function displayProgress(){
    const d=driveState(),s=state();
    badge.hidden=!d.connected;badge.textContent='';if(d.connected){badge.append(actionIcon('drive'));badge.title=d.version===1?'Drive conectado · solo PDF':'Drive conectado';badge.setAttribute('aria-label',badge.title);}
    const key=[s.source,s.busy,s.total,s.done,s.message,s.failed,s.cancelled,s.lastError].join('|');
    if(key!==lastLibraryProgressKey){lastLibraryProgressKey=key;lastLibraryProgressAt=Date.now();clearTimeout(progressTimer);progressTimer=0;}
    const success=!s.busy&&!s.failed&&!s.cancelled&&s.total>0&&s.done>=s.total;
    strip.hidden=(s.source==='drive'&&!s.total)||(!s.busy&&!s.message&&!s.total)||(success&&Date.now()-lastLibraryProgressAt>=3000);
    strip.dataset.complete=String(success);
    if(success&&!strip.hidden&&!progressTimer)progressTimer=setTimeout(()=>{progressTimer=0;if(active)displayProgress();},Math.max(1,3000-(Date.now()-lastLibraryProgressAt)));
    const icon=s.source==='local'?'local':'drive';
    if(icon!==iconSource){iconSource=icon;sourceIcon.replaceChildren(actionIcon(icon));}
    let label=s.busy?(s.cancelRequested?'Finalizando importación…':s.paused?(s.networkPaused?s.message:'Importación en pausa'):s.pauseRequested?'Pausando después de este libro…':s.phase==='connecting'?'Conectando Drive…':s.phase==='refreshing'?'Buscando libros nuevos…':s.total?'Importando '+s.done+' de '+s.total:'Preparando biblioteca…'):(s.message||'Sin libros nuevos');
    status.textContent=label;
    const n=s.total?Math.floor(100*s.done/s.total):0;bar.max=Math.max(1,s.total||0);if(s.total)bar.value=Math.min(s.done,s.total);else if(s.busy)bar.removeAttribute('value');else bar.value=0;
    percent.textContent=s.total&&!success?n+'%':'';bar.hidden=success;
    sub.textContent=s.busy?(s.currentTitle||'Sin duplicados'):(s.failed&&s.lastError?s.lastError:'');sub.title=sub.textContent;
    const sig=[s.source,!!s.busy,!!s.paused,!!s.pauseRequested,!!s.cancelRequested,s.phase].join('|');
    if(controlSignature!==sig){
      controlSignature=sig;controls.replaceChildren();
      if(s.busy&&s.total>0){
        const make=(label,icon,fn,disabled=false)=>{const x=el('button',null,'library-sync-icon');x.type='button';x.setAttribute('aria-label',label);x.title=label;x.disabled=disabled;x.append(actionIcon(icon));x.onclick=fn;return x;};
        const local=s.source==='local',stop=!!s.cancelRequested;
        controls.append(make(s.paused?'Reanudar importación':'Pausar importación',s.paused?'play':'pause',()=>local?(s.paused?localResume():localPause()):(s.paused?resumeDrive():driveLibrary.pause?.()),stop||(!s.paused&&s.pauseRequested)),
          make('Cancelar importación','stop',()=>local?localCancel():driveLibrary.cancel?.(),stop));
      }
    }
  }
  function placeholderState(){const s=state();return {importing:!!s.busy&&!s.paused&&!s.pauseRequested&&!s.cancelRequested&&!libraryQuery,pendingCount:libraryQuery?0:Math.max(0,(s.total||0)-(s.done||0))};}
  async function refreshShelf(record=null,source=null){
    if(!active)return;displayProgress();dialog?.render();
    const view=currentView();if(view.kind===viewKind&&unmountLocal?.updateBooks){unmountLocal.updateBooks(view.entries,placeholderState());if(!dialog)updateNav(view);}else drawShelf();
    if(record&&!dialog){
      const index=source?driveIndex(source.id,source.legacyId):books.findIndex(b=>b===record||record.contentHash&&b.contentHash===record.contentHash);
      const item=localShelfBooks(books,remoteCatalog).find(b=>b.availability==='local'&&b.index===index);
      if(item&&!record.duplicate&&unmountLocal?.animateArrival){
       if(!currentView().entries.some(b=>b.id===item.id)&&!unmountLocal.getState?.().selectedId){libraryType=item.type;libraryPath=(item.path||[]).map(p=>p.id);libraryCrumbs=(item.path||[]).map(p=>p.title);clearFilter();drawShelf();}
       await unmountLocal.animateArrival(item.id);
      }
    }
  }
  function drawShelf(){
    if(!active)return;
    const initialOpen=unmountLocal?.getState?.().doorsOpen??false;
    const view=currentView();viewKind=view.kind;updateNav(view);
    unmountLocal?.();shelfHost.replaceChildren();displayProgress();
    unmountLocal=mountShelf(shelfHost,view.entries,{
      ...placeholderState(),label:'Librero local',radial:true,theme:outfitId,getTheme:()=>outfitId,initialId:librarySelection,initialOpen,keepDoorsOpen:initialOpen,onSelect:id=>{librarySelection=id;},
      collectionMode:view.kind==='collections',faceForward:view.kind==='issues'&&(libraryPath.length>0||libraryType==='Cómics'),rangePager:view.kind==='issues',localOnlyPager:true,issueNumber:numberOf,
      onCollection:group=>{libraryPath.push(group.collectionId);libraryCrumbs.push(group.title);librarySelection=null;drawShelf();},
      cabinetActions:()=>[
        {id:'import-local',label:'Importar desde dispositivo',icon:'local',run:()=>{if(!busy())input.click();},disabled:busy()},
        {id:'import-drive',label:'Importar desde Drive',icon:'drive',run:()=>runDrive(),disabled:busy()},
        {id:'search',label:'Buscar un libro',icon:'search',run:searchToggle},
        {id:'refresh',label:'Actualizar catálogo Drive',icon:'refresh',run:()=>runDrive(true),visible:driveState().connected,disabled:busy()}
      ],
      describe:book=>{
        const kind=book.demo?'Cuento de Bookhaven':book.format?.toUpperCase()||'Archivo';
        const author=book.metadata?.author;
        return kind+(book.metadata?.series?' · '+book.metadata.series+(book.metadata.number?' #'+book.metadata.number:''):'')+(author?' · '+author:'')+(book.driveId||book.driveIds?.length?' · Copia local de Drive':'');
      },
      hasRear:book=>!!(book.coverBack && ['assigned','pdf-back-cover'].includes(book.coverBackKind)),
      onAssignCover:async(book,side,file)=>{
        if(!['front','back'].includes(side))throw Error('Lado de cubierta inválido.');
        const actual=books[book.index];if(!actual)throw Error('Libro no disponible.');
        const {key,color}=await storeCoverWithColor(file),field=side==='front'?'coverFront':'coverBack',kind=field+'Kind',colorField=field+'Color',old=actual[field],oldKind=actual[kind],oldColor=actual[colorField];
        actual[field]=key;actual[kind]='assigned';actual[colorField]=color;try{save();}catch(err){actual[field]=old;actual[kind]=oldKind;actual[colorField]=oldColor;await forgetAssignedCover(key).catch(()=>{});throw Error('No hay espacio local para guardar la cubierta.');}
        book[field]=key;book[kind]='assigned';book[colorField]=color;activeCoverBook=null;meta();
        if(old&&old!==key)await forgetAssignedCover(old).catch(()=>{});
      },
      actions:book=>[
       {id:'read',icon:'read',label:'Leer',run:()=>useBook(book.index),primary:true},
       ...(book.demo?[]:[{id:'move',icon:'move',label:'Mover a colección',run:()=>moveLocal(book),disabled:busy()},{id:'remove',icon:'remove',label:'Quitar del librero',run:()=>removeLocal(book),disabled:busy()}])
      ],
    });libraryMotion=unmountLocal;
  }
  search.addEventListener('input',()=>{libraryQuery=search.value;librarySelection=null;drawShelf();});
  clearSearch.onclick=()=>{clearFilter();drawShelf();};
  updateUnifiedLibrary=refreshShelf;updateDriveState=refreshShelf;drawShelf();
  closeShelf=()=>{active=false;dialog?.close();searchHead.remove();clearTimeout(progressTimer);updateUnifiedLibrary=()=>{};updateDriveState=()=>{};unmountLocal?.();unmountLocal=null;};
  input.onchange=()=>{const files=Array.from(input.files||[]);input.value='';if(files.length)localStart(files);};
}
$('library').onclick=async()=>{
 decorEditor?.close();
 if(!$('sheet').hidden){if($('sheetTitle').textContent!=='Biblioteca')libraryQuery='';showLibrary();return;}
 libraryQuery='';libraryPath=[];libraryCrumbs=[];libraryType='Todos';contextMenu.close();const epoch=++libraryNavEpoch;
 if(config.motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
   libraryCamera?.cancel();libraryCamera=cv.animate([{transform:'none',transformOrigin:'92% 25%'},{transform:'translateX(-35%) scale(2.5)',transformOrigin:'92% 25%'}],{duration:480,easing:'cubic-bezier(.2,.7,.2,1)',fill:'forwards'});
   try{await libraryCamera.finished;}catch{return;}
 }
 if(epoch===libraryNavEpoch&&$('sheet').hidden)showLibrary();
};
function themeItems(){let storage;try{storage=window.localStorage;}catch{}return activePackItems(storage);}
const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
decorRuntime=createDecorRuntime({config,art,save,notify:msg,event,getTime:()=>t,getActors:()=>({massiel:MASSIEL_ANCHOR,mushu:cat}),getReading:()=>({title:books[bookIndex].title,position:'Página '+(page+1)}),onLibrary:()=>$('library').click(),onWardrobe:()=>$('character').click(),onRead:()=>openReader(),sheet,isReduced:reducedMotion});
decorEditor=createDecorEditor({app:document.querySelector('.app'),world:cv.closest('.world'),config,
 items:()=>themeItems().decoration,thumbnail:id=>decorRuntime.thumbnail(id),notify:()=>{},reduced:reducedMotion,
 onOpen:()=>{contextMenu.close();event('decor:open');},
 onClose:()=>{event('decor:close');},
 commit:(id,anchor)=>{if(id==='chair')requestChairVisibility(true);else if(id==='telescope')config.telescope=true;else if(!placeDecoration(id,anchor,config.decorItems))return false;save();event('decor:placed',{id,anchor});return true;},
 remove:id=>{if(id==='chair'){if(!requestChairVisibility(false))return false;}else if(id==='telescope')config.telescope=false;else{delete config.decorItems[id];decorRuntime.clear(id);}save();contextMenu.close();event('decor:removed',{id});return true;}
});
$('decorate').onclick=()=>{if(decorEditor.active){decorEditor.close();$('room').click();return;}closeToRoom();libraryCamera?.cancel();libraryCamera=null;decorEditor.open();};
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&decorEditor.active){decorEditor.close();$('room').click();}});
$('character').onclick=()=>{
 const b=sheet('Vestuario de Massiel'),{wardrobe}=themeItems();event('wardrobe:open');
 mountWardrobe(b,{wardrobe,activeId:readOutfit(localStorage,wardrobe),onEquip:async id=>{
   if(isActorBusy())return {ok:false,reason:'action-in-progress'};
   if(!await preloadClip('massiel/read',id))return {ok:false,reason:'missing-animation'};
   if(isActorBusy())return {ok:false,reason:'action-in-progress'};
   const result=equipOutfit(id,localStorage,wardrobe);
   if(result.ok){outfitId=id;setRobe(id);mode='read';modeStart=t;priorActors.massiel=null;blends.massiel=null;refreshPins();event('wardrobe:equip',{id});msg(id==='casual'?'Una noche de lectura sin uniforme.':'Un nuevo encanto en tu atuendo.');}
   return result;
 }});
};
$('shop').onclick=()=>sheet('Mercado de packs').append(buildPackMarket(()=>$('room').click()));
const openUpdates=()=>mountUpdatePanel(sheet('Actualizaciones'));
initUpdates(openUpdates);
$('settings').onclick=()=>{
  const b=sheet('Ajustes');
  addSoundSettings(b);
  addUpdateSettings(b,openUpdates);
  addAboutSettings(b,()=>mountAbout(sheet('Acerca de BookHaven'),()=> $('settings').click()));
  b.append(el('p','Ambiente de la sala','theme-label'));
  for(const [key,label,description] of [['motion','Movimiento ambiental','Animaciones del entorno'],['fire','Chimenea','Resplandor y llamas'],['window','Paisaje de ventana','Ambiente del exterior']]){
    const row=el('label',null,'setting-row'),text=el('span'),toggle=el('input');
    toggle.type='checkbox';toggle.checked=config[key];toggle.onchange=()=>{config[key]=toggle.checked;if(key==='window'&&!config.window){config.windowOpen=false;windowGame.step(0,false);}save();};
    text.append(el('strong',label),el('small',description));row.append(text,toggle);b.append(row);
  }
};
window.bookhavenQA={snapshot:()=>({...stats,t,wardrobeId:outfitId,contextTarget,steamBoostActive:t<steamBoostUntil,roomLayout:ROOM_LAYOUT,locomotionPolicy:WALK_POLICY,pendingDirections:PENDING_DIRECTIONS,walkCalibration:walkCalibration(clipInfo('mushu/walk')),cat:{x:cat.x,y:cat.y,visualY:cat.visualY,state:cat.state,distance:cat.distance,onChair:cat.onChair,transfer:cat.transfer,depth:depthForCat(cat.y,cat.state,cat.onChair,cat.transfer),facing:cat.facing,route:route?{id:route.id,kind:route.kind,index:route.index,waypoints:route.segments.map(s=>({...s.to,kind:s.kind}))}:null},mode,action:action?{id:action.id,start:action.start,end:action.end,resources:action.resources,paired:!!action.paired}:null,pendingAction:queuedAction||loadingAction,petRequested,pendingChairRemoval,contactAskUntil,petPoint,contactHome,petHome,pairAnchorCompatible,pairScaleApproved,contactApproved:pairApproved(),config:{...config},decoration:decorRuntime?.snapshot(),decorEditorActive:decorEditor?.active,page,motion:motionStatus(),requiredMissing:['massiel/read','massiel/page','massiel/drink','massiel/look','massiel/adjust','mushu/idle','mushu/walk','mushu/jump','mushu/land','mushu/ask','mushu/sleep',...ENV_KEYS,...(pairApproved()?[]:[pairKey()])].filter(k=>!hasClip(k)&&!(k==='mushu/land'&&clipInfo('mushu/jump')?.includesLanding))}),interact:{pet,tea,look,page:turnPage,adjust,chair:requestChair,exitChair:()=>requestExit('catHome'),magic:doMagic,window:toggleWindow,releaseSnitch},ready:true};

const routePanel=new URLSearchParams(window.location.search).get('panel');
if(routePanel==='biblioteca')$('library').click();
else if(routePanel==='decorar')$('decorate').click();
else if(routePanel==='vestuario')$('character').click();
