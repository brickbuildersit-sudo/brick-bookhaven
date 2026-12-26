import {CONTACT_CLIP,chooseContactHome,contactApproval} from './contact-r47.mjs';
import {directionalClip,routeClipKeys} from './actor-route-plan.mjs';
import {walkKinematics,walkFrame,unsupportedRoute} from './locomotion.mjs';
import {CAT_WALK_SCALE} from './actor-polish.mjs';
import {distance,collisionAt,segmentCollision,walkSegments,chairRoute,exitChairRoute,depthForCat,perspectiveForCat} from './scene-world.mjs';
export const MASSIEL_ANCHOR=Object.freeze({x:183,y:458}),MASSIEL_HEIGHT=250;
export const PET_POINT=Object.freeze({x:338,y:456});
const lerp=(a,b,k)=>a+(b-a)*k,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),smooth=k=>k*k*(3-2*k);
const gestureLabels={page:'pasar página',drink:'tomar café',look:'mirar la ventana',adjust:'acomodarse',pet:'acariciar'};
// Own all mutable actor/route/action state. Room presentation, persistence,
// asset IO, audio, and clock are explicit ports; snapshots are detached.
export function createActorDirector({getConfig,getOutfit,hasClip,clipInfo,clipDuration,preloadClip,preloadClips,missing,msg,event,refreshPins,onTransition=()=>{},report=()=>{},onCollision=()=>{},cue=()=>{},doMagic=()=>{},onDrink=()=>{},isRoomVisible=()=>true,isDecorActive=()=>false,refreshDecor=()=>{},setChair=()=>{},save=()=>{},onCatStatus=()=>{}}){
 let t=0,mode='read',modeStart=0,action=null,autoAt=12,autoGesture=0,catIdle=8,catCycle=0,queuedAction=null,loadingAction=null,petRequested=false,pendingChairRemoval=false,contactAskUntil=null;
 let route=null,routeSerial=0,maxBusy=0;
 const petPoint=PET_POINT,pairKey=()=>getOutfit()==='casual'?CONTACT_CLIP+'_casual':CONTACT_CLIP;
 let contactHome=chooseContactHome(collisionAt,getConfig(),petPoint),petHome=null;
 const pairAnchorCompatible=contactApproval(clipInfo(pairKey()),MASSIEL_ANCHOR,petPoint,collisionAt,getConfig()),pairScaleApproved=pairAnchorCompatible;
 const pairApproved=()=>['gryffindor-base','ravenclaw','hufflepuff','slytherin','casual'].includes(getOutfit())&&hasClip(pairKey())&&contactApproval(clipInfo(pairKey()),MASSIEL_ANCHOR,petPoint,collisionAt,getConfig());
 const cat={x:contactHome.x,y:contactHome.y,state:'rest',onChair:false,transfer:false,facing:'left',distance:0,visualY:contactHome.y,segmentStart:0,clip:'mushu/idle',phase:0};
 const drinkApproved=()=>hasClip('massiel/drink')&&clipInfo('massiel/drink')?.ownsCup===true;
function catState(s,key='mushu/idle'){onTransition('mushu',t);cat.state=s;cat.clip=key;cat.segmentStart=t;cat.phase=0;report('catState',s);event('mushu:'+s,{x:cat.x,y:cat.y,depth:depthForCat(cat.y,s,cat.onChair,cat.transfer)});}
function setMode(m,keys=[],duration=0,resources=[]){
 onTransition('massiel',t);mode=m;modeStart=t;report('mode',m);action=m==='read'?null:{id:m,start:t,end:t+duration,keys,resources};event('massiel:'+m,{resources,ready:keys.length>0});refreshPins();
}
function isActorBusy(){return !!(action||petRequested||loadingAction);}
function canStart(name){return !isActorBusy()&&!(name==='pet'&&(route||cat.transfer));}
function queueAction(name){
 if(loadingAction===name||action?.id===name||(name==='pet'&&petRequested)||queuedAction===name)return false;
 // Last deliberate request replaces the one waiting, never the active action.
 queuedAction=name;msg('Un instante, terminando el movimiento…');event('action:queued',{action:name});return true;
}
const chooseDirectional=(kind,facing)=>directionalClip(kind,facing,hasClip,clipInfo);
const routePlanKeys=(segments,start=cat)=>routeClipKeys(segments,start,{hasClip,clipInfo,missing});
function addStationaryTransitions(segments){
 // Optional authored stationary transitions, no route translation until stand finishes.
 const first=segments[0],end=segments.at(-1).to;const moving=segments.some(q=>q.kind==='walk'||q.kind==='jump');
 const startsLeft=first.to.x<cat.x-1?'left':first.to.x>cat.x+1?'right':cat.facing;
 if(moving&&(cat.state==='rest'||cat.state==='chair'||cat.state==='sleep')&&chooseDirectional('rise',startsLeft))segments=[{kind:'rise',to:{x:cat.x,y:cat.y},nextFacing:startsLeft},...segments];
 if(moving&&cat.state==='sleep'&&chooseDirectional('wake',cat.facing))segments=[{kind:'wake',to:{x:cat.x,y:cat.y}},...segments];
 if(moving&&hasClip('mushu/sit'))segments=[...segments,{kind:'sit',to:{...end}}];
 return segments;
}
async function beginRoute(segments,kind,after){
 if(route||!segments)return false;
 if(!segments.length){after?.();return true;}
 const rejected=unsupportedRoute(segments,cat,clipInfo('mushu/walk'));
 if(rejected){report('locomotionBlocked',rejected);event('route:blocked',{kind,...rejected});msg('Mushu se queda aquí. '+rejected.why);return false;}
 segments=addStationaryTransitions(segments);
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
function finishRoute(){
  const finished=route;route=null;cat.transfer=false;cat.visualY=cat.y;catIdle=t+9;
  catState(cat.onChair?'chair':'rest','mushu/idle');
  event('route:end',{id:finished.id,kind:finished.kind,onChair:cat.onChair});finished.after?.();if(!petRequested)refreshPins();
}
function segmentDuration(s,length,walkPhysics){
 let duration=s.kind==='walk'?length/walkPhysics.speed:s.kind==='jump'?clipDuration(s.clip,1.05):['rise','sit','wake','rest_to_sleep'].includes(s.kind)?clipDuration(s.clip,1):s.holdTerminal?.16:s.clip==='mushu/land'?clipDuration(s.clip,.35):.16;
 if(s.kind==='jump')duration=Math.max(.65,duration);
 return duration;
}
function validateWalkSegment(s,from){
 if(s.kind!=='walk')return {ok:true,physics:null};
 const hit=segmentCollision(from,s.to,getConfig());
 if(hit){onCollision({kind:'blocked-segment',hit,from,to:s.to});abortRoute(hit);return {ok:false};}
 const physics=walkKinematics(clipInfo(s.clip),perspectiveForCat(cat.y,cat.onChair)*CAT_WALK_SCALE);
 if(!physics){abortRoute('unverified-walk-calibration');return {ok:false};}
 return {ok:true,physics};
}
function beginSegment(){
 if(!route)return;
 if(route.index>=route.segments.length){
  finishRoute();return;
 }
 route.keys=[...new Set(route.segments.slice(route.index).map(s=>s.clip).filter(hasClip))];if(['sleep','pet-sleep'].includes(route.kind))route.keys.push('mushu/sleep');refreshPins();
 const s=route.segments[route.index],from={x:cat.x,y:cat.y};
 const length=distance(from,s.to);
 const walk=validateWalkSegment(s,from);if(!walk.ok)return;
 const duration=segmentDuration(s,length,walk.physics);
 cat.transfer=s.kind==='jump'||(s.kind==='land'&&s.chair);
 if(s.kind==='land'){cat.onChair=!!s.chair;cat.transfer=!!s.chair;}
 cat.facing=s.facing||cat.facing;cat.distance=0;cat.phase=0;
 route.current={...s,from,start:t,duration,length};
 catState(s.kind,s.clip);if(s.holdTerminal)cat.phase=1;event('route:segment',{id:route.id,index:route.index,kind:s.kind,from,to:s.to,depth:depthForCat(cat.y,s.kind,cat.onChair,cat.transfer)});
}
function travelPhase(s,q){
 let phase=q;if(s.kind==='jump'&&Array.isArray(clipInfo(s.clip)?.travel)){const [a,b]=clipInfo(s.clip).travel;if(Number.isFinite(a)&&Number.isFinite(b)&&a>=0&&b<=1&&b>a)phase=clamp((q-a)/(b-a),0,1);}
 return phase;
}
function sampleWalking(s,previous,distanceBefore){
 const sample=walkFrame(clipInfo(s.clip),cat.distance,perspectiveForCat(cat.y,cat.onChair)*CAT_WALK_SCALE);
 if(!sample){restoreWalkPosition(previous);abortRoute('unverified-walk-calibration');return false;}
 cat.phase=sample.phase;cat.visualY=cat.y;
 const hit=collisionAt(cat.x,cat.y,getConfig());
 if(hit){onCollision({kind:'runtime',hit,x:cat.x,y:cat.y});restoreWalkPosition(previous);abortRoute(hit);return false;}
 const cadence=walkKinematics(clipInfo(s.clip),perspectiveForCat(cat.y,cat.onChair)*CAT_WALK_SCALE);
 if(cadence){const quarter=cadence.stride/4,step=Math.floor(cat.distance/quarter);if(step>Math.floor(distanceBefore/quarter))cue('mushu:step',{x:cat.x,variant:step%2});}
 return true;
}
function restoreWalkPosition(previous){cat.x=previous.x;cat.y=previous.y;cat.visualY=previous.y;}
function advanceRoute(){
 if(!route?.current)return;
 const s=route.current,q=clamp((t-s.start)/s.duration,0,1),previous={x:cat.x,y:cat.y};
 // Short acceleration/deceleration, walk cadence is distance-locked.
 const phase=travelPhase(s,q);
 const k=s.kind==='walk'?q:smooth(phase);
 cat.x=lerp(s.from.x,s.to.x,k);cat.y=lerp(s.from.y,s.to.y,k);
 const distanceBefore=cat.distance;cat.distance+=distance(previous,cat);
 cat.visualY=cat.y-(s.kind==='jump'?Math.sin(phase*Math.PI)*55:0);
 if(s.kind==='walk'){if(!sampleWalking(s,previous,distanceBefore))return;
 }else cat.phase=s.holdTerminal?1:q;
 if(q>=1){
  cat.x=s.to.x;cat.y=s.to.y;cat.visualY=cat.y;
  if(s.kind==='jump'){cat.onChair=s.direction==='up';}
  route.index++;beginSegment();
 }
}
function routeTo(dest){return cat.onChair?exitChairRoute(dest,getConfig()):walkSegments(cat,dest,getConfig());}
async function requestChair(){
 if(!getConfig().chair||cat.onChair||route||petRequested||loadingAction||pendingChairRemoval)return false;
 if(!hasClip('mushu/walk')&&!hasClip('mushu/walk_right')){missing('mushu/walk');return false;}
 if(!hasClip('mushu/jump')&&!hasClip('mushu/jump_right')){missing('mushu/jump');return false;}
 const segments=chairRoute(cat,getConfig());if(!segments)return false;
 return beginRoute(segments,'chair',()=>{msg('Mushu se acomodó en el sillón.');});
}
async function requestExit(dest='catHome',kind='exit-chair',after=null){
 if(route)return false;
 const segments=routeTo(dest);if(!segments)return false;
 return beginRoute(segments,kind,after);
}
function requestChairVisibility(visible){
 if(visible){pendingChairRemoval=false;setChair(true);save();return true;}
 if(!cat.onChair&&!cat.transfer&&route?.kind!=='chair'){setChair(false);save();return true;}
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
function reservePetContact(){
 if(collisionAt(petPoint.x,petPoint.y,getConfig())){msg('El lugar de saludo está ocupado.');event('contact:blocked',{reason:'contact-obstruction'});return false;}
 contactHome=chooseContactHome(collisionAt,getConfig(),petPoint);
 if(distance(contactHome,petPoint)<1||segmentCollision(contactHome,petPoint,getConfig())){msg('El rincón de regreso está ocupado.');event('contact:blocked',{reason:'home-obstruction'});return false;}
 petHome={...contactHome};
 petRequested=true;loadingAction='pet';event('contact:reserved',{x:petPoint.x,y:petPoint.y,home:petHome});msg('Mushu se acerca a recibir cariño.');
 loadingAction=null;
 return true;
}
async function startPet(){
 if(!isRoomVisible()||isDecorActive())return false;
 if(!canStart('pet'))return queueAction('pet');
 if(!reservePetContact())return false;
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
function announceGesture(name,ready){
 const labels={page:'Massiel pasa una página.',drink:'Una taza caliente y una noche tranquila.',look:'Las luces del castillo siguen despiertas.',adjust:'Massiel se acomoda para seguir leyendo.'};
 const fallbackLabel={drink:'La taza humea. Aún falta animar a Massiel tomando café.',look:'El paisaje de la ventana sigue vivo. Aún falta animar la mirada de Massiel.'};
 msg(ready?(labels[name]||'Una noche tranquila.'):(fallbackLabel[name]||'La animación de '+(gestureLabels[name]||name)+' aún no está disponible.'));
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
 if(name==='drink'&&ready)onDrink();
 setMode(name,ready?[key]:[],ready?clipDuration(key,2):1.7,name==='drink'&&ready?['hand','book','cup']:['hand','book']);
 announceGesture(name,ready);
 return true;
}
async function idleSleep(){
  if(hasClip('mushu/sleep')){refreshPins(['mushu/sleep']);await preloadClip('mushu/sleep');if(route||petRequested)return;const sleep=()=>{catState('sleep','mushu/sleep');refreshPins();};
   if(chooseDirectional('rest_to_sleep',cat.facing)&&await beginRoute([{kind:'rest_to_sleep',to:{x:cat.x,y:cat.y}}],'sleep',sleep))return;sleep();}
  else missing('mushu/sleep');
}
async function idleCat(){
 if(route||petRequested||loadingAction||pendingChairRemoval)return;
 catIdle=t+10;catCycle++;
 if(cat.onChair){await requestExit('catHome');return;}
 if(cat.state==='sleep'){if(chooseDirectional('wake',cat.facing)&&await beginRoute([{kind:'wake',to:{x:cat.x,y:cat.y}}],'wake'))return;catState('rest');refreshPins();return;}
 if(catCycle%4===1){/* R7: depth locomotion not approved; no automatic fake chair traversal. */return;}
 if(catCycle%4===2)return idleSleep();
 /* R47 contact is deliberate only. */
 /* R7: no automatic front/back movement using the lateral source. */
}

function advanceContactAndAction(){
 if(contactAskUntil!==null&&t>=contactAskUntil&&isRoomVisible()&&!isDecorActive()){contactAskUntil=null;startPetContact();}
 if(mode==='pet'&&action?.paired&&!action.contactStarted&&t>=action.touchAt){action.contactStarted=true;cat.state='pet';msg('Massiel acaricia a Mushu.');event('contact:begin',{paired:true,contactReady:true,cat:{x:cat.x,y:cat.y}});}
 if(action&&t>=action.end){
  const returning=mode==='pet';
  if(returning)event('contact:end',{paired:true});
  setMode('read');autoAt=Math.max(autoAt,t+6);
  if(returning)returnAfterPet();else msg('De vuelta al libro.');
 }
}
function advanceChairRemoval(){
 if(pendingChairRemoval&&!route&&!cat.transfer&&!petRequested){
  if(cat.onChair){if(!loadingAction){loadingAction='chair-removal';requestExit('catHome','chair-removal',()=>{setChair(false);pendingChairRemoval=false;save();refreshDecor();msg('Sillón retirado.');}).then(ok=>{loadingAction=null;if(!ok){pendingChairRemoval=false;msg('No se retiró el sillón: falta el descenso seguro.');}});}}
  else{setChair(false);pendingChairRemoval=false;save();refreshDecor();}
 }
}
function advanceQueuedGesture(){
 if(queuedAction&&canStart(queuedAction)&&isRoomVisible()&&!isDecorActive()){const next=queuedAction;queuedAction=null;startGesture(next);}
}
function advanceAmbient(){
 if(getConfig().motion&&!isRoomVisible()){/* Don't start ambient interactions behind a modal. */}
 else if(getConfig().motion){
  if(t>catIdle&&!route&&!petRequested&&!loadingAction){catIdle=t+12;idleCat();}
  if(t>=autoAt&&!isActorBusy()&&!queuedAction){autoAt=t+13;const choices=['page','look','adjust'].filter(k=>hasClip('massiel/'+k)&&(k!=='look'||getConfig().window));if(choices.length)startGesture(choices[(autoGesture++)%choices.length]);}
 }
}
function reportActorStatus(){
 report('catState',cat.state);
 onCatStatus(({rest:'tranquilo',walk:'explorando',jump:'saltando',land:'aterrizando',rise:'levantándose',sit:'sentándose',wake:'despertando',rest_to_sleep:'acomodándose para dormir',sleep:'durmiendo',chair:'en el sillón',ask:'pidiendo cariño',pet:action?.paired?'recibiendo cariño':'respondiendo'})[cat.state]||cat.state);
 maxBusy=Math.max(maxBusy,action?1:0);report('maxBusy',maxBusy);
}

function update(time,dt){
 t=time;
 advanceRoute();
 advanceContactAndAction();
 advanceChairRemoval();
 advanceQueuedGesture();
 advanceAmbient();
 reportActorStatus();
}

 function snapshot(){
  const copyPoint=p=>p?{...p}:null;
  return {t,mode,modeStart,cat:{...cat},action:action?{...action,keys:[...action.keys],resources:[...action.resources]}:null,
   route:route?{id:route.id,kind:route.kind,index:route.index,segments:route.segments.map(s=>({...s,to:{...s.to}})),current:route.current?{...route.current,to:{...route.current.to},from:{...route.current.from}}:null}:null,
   queuedAction,loadingAction,petRequested,pendingChairRemoval,contactAskUntil,petPoint:{...petPoint},contactHome:copyPoint(contactHome),petHome:copyPoint(petHome),pairAnchorCompatible,pairScaleApproved};
 }
 function activeKeys(extra=[]){return [...(action?.keys||[]),...(route?.keys||[]),...extra,...(cat.state==='sleep'?['mushu/sleep']:[])];}
 function resetOutfit(){mode='read';modeStart=t;}
 return Object.freeze({snapshot,activeKeys,pairKey,pairApproved,drinkApproved,isActorBusy,startGesture,requestChair,requestExit,requestChairVisibility,resetOutfit,update,
  // Explicit safety command: no external mutation of route/cat state.
  cancelRoute:()=>{if(route)abortRoute('cancelled');}});
}