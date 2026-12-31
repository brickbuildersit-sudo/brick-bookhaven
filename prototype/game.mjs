import {roomLibraryHit} from './room-library.mjs';
import {roomObjectAt} from './room-hit-test.mjs';
import {createRoomActions} from './room-actions.mjs';
import {createRoomRenderer} from './room-renderer.mjs';
import {isCupVisible} from './room-visual-policy.mjs';
import {createActorDirector,MASSIEL_ANCHOR} from './actor-director.mjs';
import {createLibraryImportWorkflow} from './library-import-workflow.mjs';
import {createLibraryManagement} from './library-management.mjs';
import {createLibraryNavigation} from './library-navigation.mjs';
import {mountLibraryScreen} from './library-screen.mjs';
import {prepareRoomPack,packMotion,packSettingsProjection} from './room-pack-runtime.mjs';
import {bundledPackDescriptors} from './pack-release.mjs';
import {createRoomAudioDirector} from './room-audio-director.mjs';
import {createLibraryUseCases} from './library-use-cases.mjs';
import {storedReader} from './book-formats.mjs';
import {driveBookIndex,pendingBookIds} from './library-selectors.mjs';
import {replaceIndexMap} from './shelf-organization.mjs';
import {createLibraryRepository} from './library-repository.mjs';
import {openProductLibrary} from './product-library-bootstrap.mjs';
import {createBundledDemo} from './product-catalog-repository.mjs';
import {startProductCandidate} from './product-catalog-startup.mjs';
import {createNativeLibraryUi} from './product-native-library-ui.mjs';
import {createNativeCoverLoader} from './product-native-cover-loader.mjs';
import {createNativeReaderStorage,prepareNativeReaderOpening} from './product-native-reader-storage.mjs';
import {createNativeTranscriptPort} from './native-transcript-port.mjs';
import {createLocalImportBatch} from './library-batch.mjs';
import {roomAudio,addSoundSettings} from './sound-runtime.mjs';
import {addAboutSettings,mountAbout} from './app-about.mjs';
import {initUpdates,addUpdateSettings,mountUpdatePanel} from './private-updates-ui.mjs';
import {ARTIFACTS,DECOR_BY_ID,readDecoration,placeDecoration} from './decor-catalog.mjs';
import {createDecorEditor} from './decor-editor.mjs';
import {createDecorRuntime} from './decor-runtime.mjs';
import {mountWardrobe,readOutfit,equipOutfit} from './wardrobe.mjs';
import {setRobe} from './robe-material.mjs';
import {createSceneContextMenu} from './scene-context.mjs';
import {actionIcon} from './radial-icons.mjs';
import {loadBookStructure} from './book-content.mjs';
import {WALK_POLICY,PENDING_DIRECTIONS,walkCalibration} from './locomotion.mjs';
import {createLocalPlayer} from './local-player.mjs';
import {mountReaderV2,readAnchor,bookIdentity} from './reader-v2.mjs';
import {mountComicReader} from './comic-reader.mjs';
import {mountPreparedPdfReader} from './pdf-prepared-reader.mjs';
import {documentFromText} from './reader-document.mjs';
import {buildPackMarket} from './pack-market.mjs';
import {storeCoverWithColor,forgetAssignedCover} from './assigned-covers.mjs';
import {mountBookCovers} from './book-covers.mjs';
import {createOriginalCatalog} from './original-catalog-r49.mjs';
import {readCatalog,mergeCatalog,catalogSnapshot,typeOf,clearRemoteLibraryCache,PENDING_DRIVE_KEY} from './library-catalog-r49.mjs';
import {mountPdfReader} from './pdf-library.mjs';
import {createWindowInteraction} from './window-interaction.mjs';
import * as baseMotion from "./flow-motion.mjs";
import {depthForCat} from "./scene-world.mjs";
const $=id=>document.getElementById(id);
const cv=$('scene'), c=cv.getContext('2d'), W=480,H=570;
const roomPack=await prepareRoomPack(c,localStorage,await bundledPackDescriptors());
const ROOM_LAYOUT=roomPack.layout;
const {hasClip,clipInfo,clipDuration,pinClips,preloadClip,preloadClips,isClipReady,drawFlowClip,motionStatus,hitFlowClip}=packMotion(roomPack.alternate,baseMotion);
let outfitId=roomPack.outfit??readOutfit(localStorage);setRobe(outfitId);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const libraryRepository=await openProductLibrary({host:window,storage:localStorage,createBrowser:createLibraryRepository,createCandidate:options=>startProductCandidate({...options,host:window,container:document.querySelector('main')})}).catch(error=>{
 const main=document.querySelector('main');main.replaceChildren();const notice=document.createElement('p');notice.setAttribute('role','alert');notice.textContent=error?.message||'No se pudo confirmar la biblioteca. Tus datos se conservan.';main.append(notice);throw error;
});
const nativeAuthority=libraryRepository.nativeAuthority===true;
const nativeCoverLoader=nativeAuthority?createNativeCoverLoader(libraryRepository):undefined;
const nativeTranscript=nativeAuthority?createNativeTranscriptPort(libraryRepository.transcriptOptions):null;
const seed=libraryRepository.initial;
const baseConfig={motion:seed.motion??true,fire:seed.fire??true,window:seed.window??true,windowOpen:seed.windowOpen===true&&(seed.window??true),chair:seed.chair??true,telescope:seed.telescope??true,decorItems:readDecoration(seed.decorItems)};
const alternateConfig=seed.packSettings?.[roomPack.activeId];
const config=roomPack.alternate?{...roomPack.defaults,...Object.fromEntries(['motion','fire','window','chair','telescope','windowOpen'].filter(k=>typeof alternateConfig?.[k]==='boolean').map(k=>[k,alternateConfig[k]])),decorItems:readDecoration(Object.fromEntries(Object.entries(alternateConfig?.decorItems||{}).filter(([key])=>roomPack.items().decoration.some(item=>item.id===key))))}:baseConfig;
const packState=()=>packSettingsProjection(roomPack,baseConfig,config,seed.packSettings);
const demo=createBundledDemo();
let books=seed.books?.length?seed.books:[demo],bookIndex=clamp(seed.bookIndex||0,0,books.length-1),page=seed.page||0,bookmarks=seed.bookmarks||{},chispas=seed.chispas||0;
await libraryRepository.hydrateBook(books[bookIndex]);
const positions=seed.positions||{}, pdfPositions=seed.pdfPositions||{};
let removedProgress=seed.removedProgress||{};
let localPlayer=null, closePdf=null, closeShelf=null, activeCoverBook=null, closeActiveCover=null;
let readerReturnLibrary=false,libraryNavEpoch=0,libraryCamera=null;
let persistenceWarning=false;
function save(){
 positions[bookIndex]=page;
 return libraryRepository.persistProjection(()=>({...packState(),books,bookIndex,page,positions,pdfPositions,bookmarks,chispas,removedProgress})).then(()=>true).catch(error=>{
  if(!persistenceWarning){persistenceWarning=true;msg(error.message||'No se pudieron guardar los cambios.');}
  return false;
 });
}
const {art,sprite,shade,spriteHit,casementRenderer,roomLibrary,houseWallRenderer,loaded}=roomPack.boot;
let decorEditor=null,decorRuntime=null;
let t=0,last=0,magicStart=-100,steamBoostUntil=-1;
const ENV_KEYS=[];
const DEFAULT_KEYS=['massiel/read','mushu/idle',...ENV_KEYS];

const stats={frames:0,mode:'read',catState:'rest',events:[],loaded,collisions:[],missingClips:{},maxBusy:0};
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
function activePins(extra=[]){return [...DEFAULT_KEYS,...renderer.activeBlendKeys(t),...actor.activeKeys(extra),...(magicStart>=0&&t-magicStart<clipDuration('effects/magic',2)?['effects/magic']:[])];}
function refreshPins(extra=[]){pinClips(activePins(extra));}
const actor=createActorDirector({getConfig:()=>config,getOutfit:()=>outfitId,hasClip,clipInfo,clipDuration,preloadClip,preloadClips,missing,msg,event,refreshPins,
 onTransition:(name,time)=>renderer.transition(name,time),
 report:(key,value)=>{stats[key]=value;},onCollision:value=>stats.collisions.push(value),cue:(name,value)=>roomAudio.cue(name,value),doMagic,onDrink:()=>{steamBoostUntil=-1;},
 isRoomVisible:()=>$('sheet').hidden,isDecorActive:()=>Boolean(decorEditor?.active),refreshDecor:()=>decorEditor?.refresh(),setChair:value=>{config.chair=value;},save,onCatStatus:value=>{$('catstatus').textContent=value;}});
const {pairKey,pairApproved,drinkApproved,isActorBusy,requestChair,requestExit,requestChairVisibility}=actor;
const pet=()=>actor.startGesture('pet'),tea=()=>actor.startGesture('drink'),look=()=>actor.startGesture('look'),turnPage=()=>actor.startGesture('page'),adjust=()=>actor.startGesture('adjust');
function doMagic(){
 magicStart=t;event('ventana:magia');if(hasClip('effects/magic')){refreshPins(['effects/magic']);preloadClip('effects/magic');}else missing('effects/magic');
}
const roomAudioDirector=createRoomAudioDirector(roomAudio);
function update(dt){t+=dt;windowGame.step(dt,config.window);roomAudioDirector.update(t,windowGame.snapshot(),config,$('sheet').hidden);actor.update(t,dt);}
const renderer=createRoomRenderer({c,W,H,layout:ROOM_LAYOUT,art,sprite,shade,casementRenderer,roomLibrary,houseWallRenderer,hasClip,clipInfo,clipDuration,isClipReady,drawFlowClip,drinkApproved,missing,refreshPins,onTheme:label=>{$('realmLabel').textContent=label;}});
function cupVisible(){return isCupVisible(actor.snapshot(),drinkApproved,isClipReady);}
function draw(){Object.assign(stats,renderer.render({actors:actor.snapshot(),config,outfitId,t,windowState:windowGame.snapshot(),decorRuntime,preview:decorEditor?.preview,steamBoostUntil,magicStart}));}
refreshPins();
await preloadClips(DEFAULT_KEYS.filter(hasClip));
function frame(ts){if(!last)last=ts;const dt=Math.min(.05,(ts-last)/1000);last=ts;if(!document.hidden){update(dt);draw();refreshSceneContext(ts);}requestAnimationFrame(frame);}requestAnimationFrame(frame);
// Resolve the actual displayed object footprint; no blanket left/right
// screen regions that can trigger actions on empty floor or hidden furniture.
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
 const body=sheet(fromTelescope?'Observatorio':'Paisaje de la ventana');const image=el('img');image.src=roomPack.assetUrl('backgrounds/exterior');image.alt='Castillo y paisaje nocturno';image.style.cssText='width:100%;border-radius:8px;object-fit:contain';
 body.append(image,el('p',fromTelescope?'Vista del paisaje desde la sala. La animación de Massiel utilizando el telescopio sigue pendiente.':'Vista del paisaje nocturno de la sala.','muted'));
 button('Volver a la sala',()=>{$('sheet').hidden=true;},body);event('context:landscape',{source:fromTelescope?'telescope':'window'});return true;
}
function warmCup(){steamBoostUntil=t+2;msg('El café todavía está caliente.');event('context:coffee-steam');}
const roomActions=createRoomActions({layout:ROOM_LAYOUT,getConfig:()=>config,getActors:()=>actor.snapshot(),getWindow:()=>windowGame.snapshot(),hasClip,pairApproved,drinkApproved,isActorBusy,cupVisible,contextCanPage,decorSpec:id=>decorRuntime?.spec(id),commands:{
 openLibrary:()=>$('library').click(),pet,tea,warmCup,observe:()=>viewLandscape(true),toggleWindow,releaseSnitch,look,
 read:()=>openReader(),audio:()=>openReader(true),wardrobe:()=>$('character').click(),
 page:()=>{if(contextCanPage()){page++;chispas++;save();meta();turnPage();}},
 toggleFire:()=>{config.fire=!config.fire;save();event('context:fire',{enabled:config.fire});msg(config.fire?'El fuego ilumina la sala.':'La chimenea descansa.');},
 catInfo:()=>{const b=sheet('Mushu');const i=el('img');i.src=roomPack.assetUrl('mushu/sit_front');i.alt='Mushu';i.style.cssText='width:100%;max-height:230px;object-fit:contain';b.append(i,el('p','Mushu · '+$('catstatus').textContent));button('Volver a la sala',()=>{$('sheet').hidden=true;},b);},
 constellations:()=>{const b=sheet('Constelaciones');const i=el('img');i.src=roomPack.assetUrl('backgrounds/exterior');i.alt='El cielo nocturno';i.style.cssText='width:100%;border-radius:9px';b.append(i,el('p','Orión · La Osa Mayor · Casiopea. Busca las formas en el cielo de la noche.','muted'));}
}});
const {contextSpec,contextObjects}=roomActions;
function refreshSceneContext(ts){
 if(ts-contextSyncAt<75)return;contextSyncAt=ts;contextMenu.sync(contextObjects(),ts);
}
function openContext(id){const spec=contextSpec(id);return spec?contextMenu.open(spec):false;}
function objectAt(x,y){return roomObjectAt(x,y,{actors:actor.snapshot(),stats,config,layout:ROOM_LAYOUT,cupVisible,spriteHit,hitFlowClip,decorHit:(a,b)=>decorRuntime?.hit(a,b),libraryHit:roomLibraryHit});}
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
const dock=document.querySelector('.app > nav');
const sheetInert=()=>{const panel=$('sheet');backgroundRegions.forEach(el=>el.inert=!panel.hidden);dock.inert=!panel.hidden&&['reader','reader-v2'].includes(panel.dataset.panel);};
dock.addEventListener('click',e=>{if(dock.inert){e.preventDefault();e.stopImmediatePropagation();}},true);
let sheetReturnFocus=null;
function rememberSheetOpener(){
 const panel=$('sheet'),focused=document.activeElement;
 if(panel.hidden||!panel.contains(focused)&&focused!==document.body)sheetReturnFocus=focused;
}
function restoreSheetOpener(){
 const panel=$('sheet'),focused=document.activeElement,opener=sheetReturnFocus;
 sheetReturnFocus=null;
 if(!opener||focused!==document.body&&!panel.contains(focused))return;
 (opener!==document.body&&opener.isConnected&&!opener.closest('[hidden],[inert]')?opener:cv).focus({preventScroll:true});
}
new MutationObserver(()=>{sheetInert();if($('sheet').hidden){roomAudio.setScene({scene:'room',narrating:false});restoreSheetOpener();}}).observe($('sheet'),{attributes:true,attributeFilter:['hidden']});
function sheet(title){
  rememberSheetOpener();decorEditor?.close();
  libraryNavEpoch++;libraryCamera?.cancel();libraryCamera=null;
  if(!['Lectura','Audiolibro','PDF original','Biblioteca'].includes(title))readerReturnLibrary=false;
  contextMenu.close();stopVoice();closeShelf?.();closeShelf=null;
  const panel=$('sheet');
  panel.dataset.panel=title==='Vestuario de Massiel'?'wardrobe':title==='Biblioteca'?'library':(['Lectura','Audiolibro','PDF original'].includes(title)?'reader':'short');
  $('sheetTitle').textContent=title;$('sheetBody').replaceChildren();panel.hidden=false;sheetInert();panel.scrollTop=0;panel.focus({preventScroll:true});roomAudio.setScene({scene:panel.dataset.panel==='reader'?'reader':panel.dataset.panel==='library'?'library':title==='Vestuario de Massiel'?'wardrobe':'menu',narrating:false});
  return $('sheetBody');
}
function el(tag,txt,cls){let n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n;}
function button(label,fn,container){let b=el('button',label,'tile');b.onclick=fn;container.append(b);return b;}
function closeToRoom(){
 decorEditor?.close();
 libraryNavEpoch++;libraryCamera?.cancel();libraryCamera=null;readerReturnLibrary=false;libraryNavigation.select(null);
 const panel=$('sheet'),wasLibrary=!panel.hidden&&panel.dataset.panel==='library';
 panel.hidden=true;sheetInert();stopVoice();roomAudio.setScene({scene:'room',narrating:false});closeShelf?.();closeShelf=null;
 if(wasLibrary&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&config.motion){
   libraryCamera=cv.animate([{transform:'translateX(-35%) scale(2.5)',transformOrigin:'92% 25%'},{transform:'none',transformOrigin:'92% 25%'}],{duration:450,easing:'cubic-bezier(.2,.7,.2,1)'});
 }
}
function closeCurrentSheet(){if(readerReturnLibrary&&['Lectura','Audiolibro','PDF original'].includes($('sheetTitle').textContent)){readerReturnLibrary=false;showLibrary('local');return;}closeToRoom();}
async function closeAfterReaderAck(close){const player=localPlayer;if(player?.flush){const completion=player.flush(),wasPending=player.hasPending?.();const ack=await completion.catch(()=>false);if(player!==localPlayer||!ack&&wasPending)return;if(!ack)msg('No se confirmó el progreso. Vuelve a abrir el libro para reintentar.');}close();}
$('close').onclick=()=>closeAfterReaderAck(closeCurrentSheet);
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('sheet').hidden&&!document.querySelector('.r49-drive-dialog'))$('close').click();});
$('room').onclick=()=>closeAfterReaderAck(closeToRoom);
function pages(){let text=books[bookIndex].content||'',arr=[],rest=text;while(rest.length>460){let i=rest.lastIndexOf(' ',460);if(i<100)i=460;arr.push(rest.slice(0,i));rest=rest.slice(i).trimStart();}arr.push(rest);return arr;}
function readingStatus(current){
  const anchor=readAnchor(current),block=current.structure?.blocks.find(x=>x.id===anchor?.block);
  if(current.comicKey)return 'Lectura gráfica · '+(current.metadata?.pages||0)+' páginas';
  if(block?.sourcePage)return 'Pág. '+block.sourcePage+' (original)';
  if(block)return 'Progreso: '+Math.round(100*(block.offset+(anchor.offset||0))/Math.max(1,current.structure.length))+' %';
  if(!current.content?.trim()&&current.pdfKey)return 'PDF · Pág. '+(pdfPositions[current.pdfKey]||1)+' / '+(current.metadata?.pages||'?');
  return 'Continuar lectura';
}
function syncActiveCover(current){
  if(activeCoverBook!==current){
    activeCoverBook=current;closeActiveCover?.();closeActiveCover=null;
    const cover=$('activeBookCover');cover.replaceChildren();
    if(!current.format){const art=el('img');art.src='../assets/reader/demo-cover-flat-r25.png';art.alt='';cover.append(art);}
    else cover.append(el('span',current.format.toUpperCase(),'active-cover-format'));
    if(current.pdfKey||current.coverFront||current.entryId&&current.format==='epub'&&current.representation==='ORIGINAL')closeActiveCover=mountBookCovers(cover,current,{loader:current.entryId?nativeCoverLoader:undefined});
  }
}
function meta(){
  const current=books[bookIndex],ps=pages();roomLibrary.syncBooks(books);page=clamp(page,0,ps.length-1);
  $('booktitle').textContent=current.title;
  $('bookstatus').textContent=readingStatus(current);
  $('progress').style.width=(current.pdfKey?Math.min(100,100*(pdfPositions[current.pdfKey]||1)/Math.max(1,current.metadata?.pages||1)):(page+1)/ps.length*100)+'%';
  syncActiveCover(current);
}
meta();
function stopVoice(){localPlayer?.destroy();localPlayer=null;closePdf?.();closePdf=null;}
window.addEventListener('pagehide',stopVoice);
function legacyReaderTools(b,current,audio,move){
  const tools=el('div',null,'panel-actions');b.append(tools);
  if(current.pdfKey)button('Ver PDF original',openPdf,tools);
  if(audio)button('Leer sin audiolibro',()=>openReader(false),tools);
  else button('Abrir audiolibro',()=>openReader(true),tools);
  button('Marcar página',async()=>{const index=bookIndex,before=bookmarks[index];bookmarks[index]=page;
    if(await save())msg('Marcador guardado.');else if(before===undefined)delete bookmarks[index];else bookmarks[index]=before;openReader(audio);},tools);
  if(bookmarks[bookIndex]!=null)button('Ir al marcador',()=>move(bookmarks[bookIndex]),tools);
  if(audio)b.append(el('p','Narración continua desde esta página. La exportación WAV en Android se limita a la página actual.','muted'));
}
function legacyExportControls(player,audio){
  let exportButton,exportStatus;
  if(audio){
    exportStatus=el('p',null,'muted');exportStatus.setAttribute('role','status');
    exportButton=button('Exportar esta página a WAV',()=>{},player);
    player.append(exportStatus);
  }
  return {exportButton,exportStatus};
}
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
  legacyReaderTools(b,current,audio,move);
  const {exportButton,exportStatus}=legacyExportControls(player,audio);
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
function legacyPdfAnchor(current){
 // Only legacy short PDFs without an original page need this mapping.
 try{return current.pdfKey&&current.textKey&&!pdfPositions[current.pdfKey]?readAnchor(current):null;}
 catch{return null;}
}
function applyLegacyPdfAnchor(current,structure,anchor){
 if(!books.includes(current))return;
 const source=structure?.blocks?.find(b=>b.id===anchor.block)?.sourcePage;
 if(source)pdfPositions[current.pdfKey]=source;
}
function needsReaderStructure(current){return !current.structure&&current.textKey;}
function needsLegacyReader(current){return !current.content?.trim()||current.textUnavailable;}
function activeReaderTarget(target,current){
 return target.isConnected&&!$('sheet').hidden&&$('sheet').dataset.panel==='reader-v2'&&books[bookIndex]===current;
}
async function openSelectedGraphic(current,audio,readerStorage){
 const anchor=nativeAuthority?null:legacyPdfAnchor(current);
 if(anchor)try{applyLegacyPdfAnchor(current,await loadBookStructure(current.textKey),anchor);}catch{}
 if(books[bookIndex]===current)return openGraphic(current,{audio,readerStorage});return false;
}
function updateReaderAnchor(target,current,a){
 if(!activeReaderTarget(target,current))return;
 const block=current.structure.blocks.find(x=>x.id===a.block);if(!block)return;
 page=clamp(Math.floor((block.offset+(a.offset||0))/Math.max(1,current.structure.length)*pages().length),0,pages().length-1);
 try{save();meta();}catch{}
}
async function openReflowReader(current,audio,readerStorage){
 const target=sheet(audio?'Audiolibro':'Lectura');$('sheet').dataset.panel='reader-v2';target.append(el('p','Abriendo el libro…','readerfoot'));
 if(!nativeAuthority&&needsReaderStructure(current))try{current.structure=await loadBookStructure(current.textKey);}catch{}
 if(!activeReaderTarget(target,current))return;
 current.structure ||= documentFromText(current.content,current.format);
 if(!activeReaderTarget(target,current))return false;target.replaceChildren();
 localPlayer=mountReaderV2(target,current,current.structure,{audio,readerStorage,onClose:()=>$('close').click(),onPdf:current.pdfKey?()=>openGraphic(current):null,onAnchor:a=>updateReaderAnchor(target,current,a)});return true;
}
const readerFailures={CONTENT_DENIED:'No se pudo confirmar el contenido del libro.',RECORD_DENIED:'No se pudo confirmar el registro de lectura.',OPEN_DENIED:'No se pudo abrir el lector de forma segura.',TEXT_UNAVAILABLE:'El texto nativo no está disponible.'};
function showReaderOpenFailure(status){
 const message=readerFailures[status];if(!message)return;
 if($('sheet').hidden){msg(message);return;}
 const body=$('sheetBody'),alert=body.querySelector('[data-reader-open-failure]')||el('p',null,'readerfoot');
 alert.dataset.readerOpenFailure='true';alert.setAttribute('role','alert');alert.textContent=message;body.prepend(alert);
}
function openProjectedReader(current,audio,readerStorage){
 if(storedReader(current)==='graphic')return openSelectedGraphic(current,audio,readerStorage);
 if(needsLegacyReader(current)){
  if(nativeAuthority&&current.entryId){showReaderOpenFailure('TEXT_UNAVAILABLE');return false;}
  if(current.pdfKey){openPdf();return true;}openReaderLegacy(audio);return true;
 }
 return openReflowReader(current,audio,readerStorage);
}
let readerOpenEpoch=0;
async function openReader(audio=false,readerStorage){
 const current=books[bookIndex],epoch=++readerOpenEpoch,nav=libraryNavEpoch;
 const owns=()=>epoch===readerOpenEpoch&&books[bookIndex]===current;
 const beforeOpen=()=>owns()&&nav===libraryNavEpoch;
 try{
  if(nativeAuthority&&!readerStorage){
   const prepared=await prepareNativeReaderOpening(libraryRepository,current,{current:beforeOpen,hydrate:false,notify:msg});
   if(prepared.status!=='READY'){if(beforeOpen())showReaderOpenFailure(prepared.status);return false;}
   readerStorage=prepared.storage;
  }
  if(!beforeOpen())return false;
  return await openProjectedReader(current,audio,readerStorage);
 }catch(error){
  if(!nativeAuthority)throw error;
  if(owns()&&nav===libraryNavEpoch)showReaderOpenFailure('OPEN_DENIED');
  else if(owns()&&nav+1===libraryNavEpoch&&$('sheet').dataset.panel==='reader-v2'){
   // A failed synchronous renderer may have appended partial controls.
   $('sheetBody').replaceChildren();showReaderOpenFailure('OPEN_DENIED');
  }
  return false;
 }
}
async function openGraphic(current,{audio=false,pageAt=null,readerStorage}={}){
 if(!books.includes(current))return;
 const target=sheet('PDF original');$('sheet').dataset.panel='reader-v2';
 if(nativeAuthority&&!readerStorage)readerStorage=await createNativeReaderStorage(libraryRepository,current,{notify:msg});
 if(!activeReaderTarget(target,current))return false;
 const documentPorts=nativeAuthority?{getComic:key=>libraryRepository.openComic(key),getPdf:nativeTranscript.descriptor,openPdf:nativeTranscript.openPdf,getPreparation:nativeTranscript.getPreparation,prepare:nativeTranscript.prepare}:undefined;
 localPlayer=mountComicReader(target,current,{readerStorage,documentPorts,initialPage:pageAt??pdfPositions[current.pdfKey]??null,showAudioHint:audio,onClose:()=>$('close').click(),onPrepared:(meta,page)=>openPreparedPdf(current,meta,page),onProgress:(i,total)=>{if(!books.includes(current))return;if(current.pdfKey)pdfPositions[current.pdfKey]=i+1;try{save();}catch{}}});return true;
}
async function openPreparedPdf(current,meta,sourcePage){
 if(books[bookIndex]!==current)return;
 const target=sheet('Audiolibro');$('sheet').dataset.panel='reader-v2';
 let nativePage=sourcePage;const readerStorage=nativeAuthority?await createNativeReaderStorage(libraryRepository,current,{notify:msg,pageForText:()=>nativePage}):undefined;
 if(!activeReaderTarget(target,current))return;
 localPlayer=mountPreparedPdfReader(target,current,meta,{readerStorage,preparedPagePorts:nativeTranscript?.preparedPorts,page:sourcePage,audio:true,onClose:()=>$('close').click(),onOriginal:pageAt=>openGraphic(current,{pageAt}),onProgress:pageAt=>{if(!books.includes(current))return;nativePage=pageAt;pdfPositions[current.pdfKey]=pageAt;try{save();}catch{}}});
}
function openPdf(){
  const current=books[bookIndex];
  if(!current.pdfKey)return;
  const b=sheet('PDF original');
  b.append(el('p',current.title,'readerfoot'));
  if(current.content.trim())button('Volver al texto',()=>openReader(false),b);
  else b.append(el('p','Este PDF no contiene texto narrable. Puedes leer las páginas originales.','muted'));
  closePdf=mountPdfReader(b,current.pdfKey,{page:pdfPositions[current.pdfKey]??1,savePage:n=>{
    if(!books.includes(current))return;
    pdfPositions[current.pdfKey]=n;
    try{save();}catch{}
  }});
}
function story(){
  const b=sheet('Cuento desplegable'),stage=el('div',null,'story-diorama'),img=el('img');
  img.src=roomPack.assetUrl('effects/owl_folded');img.alt='El búho de la luna';stage.append(img);
  const tools=el('div',null,'panel-actions');
  b.append(el('p','El búho guarda un secreto en sus alas.','story-note'),stage,tools);
  let opened=false;
  const toggle=button('Desplegar',()=>{
    opened=!opened;stage.dataset.open=String(opened);toggle.textContent=opened?'Plegar':'Desplegar';
    toggle.setAttribute('aria-expanded',String(opened));img.src=roomPack.assetUrl('effects/owl_'+(opened?'open':'folded'));
  },tools);
  toggle.setAttribute('aria-expanded','false');
  img.onclick=()=>toggle.click();
  button('Volver a leer',()=>openReader(),tools);
}
async function preflightBookSelection(selected,current){
 if(!nativeAuthority){await libraryRepository.hydrateBook(selected);return {status:'READY'};}
 const prepared=await prepareNativeReaderOpening(libraryRepository,selected,{current,notify:msg});
 if(prepared.status==='READY'&&storedReader(selected)!=='graphic'&&selected.entryId&&needsLegacyReader(selected))return {status:'TEXT_UNAVAILABLE'};
 return prepared;
}
function selectReaderBook(index){
 const previous={index:bookIndex,page,position:positions[bookIndex]};
 if(bookIndex!==index){positions[bookIndex]=page;bookIndex=index;page=positions[index]??0;}
 return previous;
}
function restoreReaderSelection(previous){
 bookIndex=previous.index;page=previous.page;
 if(previous.position===undefined)delete positions[bookIndex];else positions[bookIndex]=previous.position;
 meta();
}
let bookSelectionEpoch=0;
async function useBook(index,audio=false){
  const selected=books[index],request=++bookSelectionEpoch,nav=libraryNavEpoch;
  if(!selected)return;
  const current=()=>request===bookSelectionEpoch&&nav===libraryNavEpoch&&books.includes(selected);
  const prepared=await preflightBookSelection(selected,current);
  if(!current())return;
  if(prepared.status!=='READY'){showReaderOpenFailure(prepared.status);return;}
  index=books.indexOf(selected);
  readerReturnLibrary=$('sheetTitle').textContent==='Biblioteca'&&!$('sheet').hidden;
  const previous=selectReaderBook(index);
  if(!nativeAuthority){save();meta();return openReader(audio);}
  const opened=await openReader(audio,prepared.storage);
  if(request!==bookSelectionEpoch||books[bookIndex]!==selected||libraryNavEpoch>nav+1)return;
  if(opened){save();meta();return;}
  // Do not persist a selection/position on an unconfirmed reader open.
  restoreReaderSelection(previous);
}
const getLibraryState=()=>({...packState(),books,bookIndex,page,positions,pdfPositions,bookmarks,chispas,removedProgress});
function applyLibraryState(next){
 ({books,bookIndex,page,removedProgress}=next);
 replaceIndexMap(positions,next.positions);replaceIndexMap(bookmarks,next.bookmarks);replaceIndexMap(pdfPositions,next.pdfPositions);
}
function replaceNativeBooks(next){
 const previous=books[bookIndex],owned=new Map(books.filter(b=>b.entryId).map(b=>[b.entryId,b]));
 books=next.length?next.map(row=>{const old=owned.get(row.entryId);if(!old||old.incarnation!==row.incarnation)return row;return Object.assign(old,row);}):[demo];
 bookIndex=Math.max(0,books.findIndex(b=>b===previous));
 const projection=libraryRepository.initial;replaceIndexMap(positions,projection.positions);replaceIndexMap(bookmarks,projection.bookmarks);replaceIndexMap(pdfPositions,projection.pdfPositions);page=positions[bookIndex]??0;
}
const nativeLibrary=nativeAuthority?createNativeLibraryUi({repository:libraryRepository,replaceBooks:replaceNativeBooks,notify:msg,changed:async()=>{await libraryRepository.hydrateBook(books[bookIndex]);meta();}}):null;
const libraryUseCases=nativeLibrary?.useCases??createLibraryUseCases({repository:libraryRepository,getState:getLibraryState,applyState:applyLibraryState,
 identity:bookIdentity,demo,media:{storeCover:storeCoverWithColor,forgetCover:forgetAssignedCover},onChanged:async()=>{await libraryRepository.hydrateBook(books[bookIndex]);meta();}});
const libraryImporter=nativeAuthority?null:libraryRepository.createImporter({
 getBooks:()=>books,driveIndex:(...args)=>driveIndex(...args),save:token=>libraryRepository.persist(getLibraryState(),token),commit:libraryUseCases.commitImport
});
if(libraryRepository.recoveryRequired)msg(libraryRepository.recoveryRequired);
else if(libraryImporter&&!libraryRepository.damaged)void libraryImporter.recover(books);
async function importBook(file,options){
 if(!libraryImporter)throw Error('La biblioteca requiere una selección nativa.');
 const result=await libraryImporter.importBook(file,options);
 if(!result.duplicate)meta();
 return result;
}
const driveIndex=(id,legacyId=null)=>driveBookIndex(books,remoteCatalog,id,legacyId);
let updateUnifiedLibrary=()=>{}, updateDriveState=()=>{};
let remoteCatalog=readCatalog(localStorage);
const pendingKey=PENDING_DRIVE_KEY;
function readPending(){try{return pendingBookIds(JSON.parse(localStorage.getItem(pendingKey)||'[]'),books);}catch{return [];}}
let pendingDownloads=new Set(readPending());
function persistPending(){try{localStorage.setItem(pendingKey,JSON.stringify([...pendingDownloads]));}catch{}}

const driveLibrary=createOriginalCatalog({
  importBook:async(file,source)=>importBook(file,{source}),
  ...(nativeLibrary?{importNative:(receipt,generation)=>nativeLibrary.importReceipt('drive',receipt,generation)}:{}),
  alreadyImported:(id,book)=>driveIndex(id,book?.legacyId)>=0,
  onImported:async(record,source)=>{pendingDownloads.delete(source.id);persistPending();await updateUnifiedLibrary(record,source);},
  onBatchComplete:()=>updateDriveState(),
  onCatalogComplete:entries=>{remoteCatalog=catalogSnapshot(localStorage,entries);},
  onRemoteSessionCleared:()=>{remoteCatalog=[];pendingDownloads.clear();if(!clearRemoteLibraryCache(localStorage))msg('No se pudo eliminar la caché remota.');},
  onStateChange:()=>updateDriveState(),
});
let lastSource='drive';
const driveState=()=>driveLibrary.getState?.()??{connected:false,busy:false,total:0,done:0};
const importFromDevice=nativeLibrary?async file=>{const selected=await libraryRepository.stageLocal(file.selection,file.generation);return nativeLibrary.importReceipt('saf',selected.receipt,selected.generation);}:importBook;
const chooseNativeLocal=nativeLibrary?async()=>{const selection=await libraryRepository.pickLocal();return selection.files.map(file=>({...file,generation:selection.generation}));}:undefined;
const localImport=createLocalImportBatch({importBook:importFromDevice,driveState,onStateChange:()=>updateDriveState(),onImported:(record,source)=>updateUnifiedLibrary(record,source),onSource:()=>{lastSource='local';}});
const {getState:localState,start:localStart,pause:localPause,resume:localResume,cancel:localCancel}=localImport;
const libraryNavigation=createLibraryNavigation({getBooks:()=>books,getCatalog:()=>remoteCatalog});
const libraryProgressHistory={key:'',at:0};
const libraryWorkflow=createLibraryImportWorkflow({drive:driveLibrary,getDriveState:driveState,
  local:{getState:localState,start:localStart,pause:localPause,resume:localResume,cancel:localCancel},driveIndex,
  getCatalog:()=>remoteCatalog,mergeSelection:selected=>{remoteCatalog=mergeCatalog(localStorage,remoteCatalog,selected);},
  getPending:()=>[...pendingDownloads],recordPending:ids=>{for(const id of ids)pendingDownloads.add(id);persistPending();},
  typeOf,navigation:libraryNavigation,getSource:()=>lastSource,setSource:value=>{lastSource=value;}});
const libraryManagement=createLibraryManagement({resolve:libraryNavigation.resolve,useCases:libraryUseCases,busy:libraryWorkflow.busy,
  read:book=>{const actual=libraryNavigation.resolve(book);if(actual)useBook(books.indexOf(actual));},
  onCoverChanged:()=>{activeCoverBook=null;meta();}});
function showLibrary(){
  const body=sheet('Biblioteca');
  const screen=mountLibraryScreen({body,panel:$('sheet'),close:$('close'),navigation:libraryNavigation.view,
    workflow:libraryWorkflow,management:libraryManagement,history:libraryProgressHistory,getTheme:()=>outfitId,notify:msg,chooseLocal:chooseNativeLocal,coverLoader:nativeCoverLoader,nativeCoverAssignment:nativeLibrary?.assignCover,
    onClose:()=>{updateUnifiedLibrary=()=>{};updateDriveState=()=>{};}});
  updateUnifiedLibrary=screen.refresh;updateDriveState=screen.refresh;closeShelf=screen.destroy;
}
$('library').onclick=async()=>{
 decorEditor?.close();
 if(!$('sheet').hidden){if($('sheetTitle').textContent!=='Biblioteca')libraryNavigation.setQuery('');showLibrary();return;}
 libraryNavigation.reset();contextMenu.close();const epoch=++libraryNavEpoch;
 if(config.motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
   libraryCamera?.cancel();libraryCamera=cv.animate([{transform:'none',transformOrigin:'92% 25%'},{transform:'translateX(-35%) scale(2.5)',transformOrigin:'92% 25%'}],{duration:480,easing:'cubic-bezier(.2,.7,.2,1)',fill:'forwards'});
   try{await libraryCamera.finished;}catch{return;}
 }
 if(epoch===libraryNavEpoch&&$('sheet').hidden)showLibrary();
};
function themeItems(){return roomPack.items();}
const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
decorRuntime=createDecorRuntime({config,art,save,notify:msg,event,getTime:()=>t,getActors:()=>({massiel:MASSIEL_ANCHOR,mushu:actor.snapshot().cat}),getReading:()=>({title:books[bookIndex].title,position:'Página '+(page+1)}),onLibrary:()=>$('library').click(),onWardrobe:()=>$('character').click(),onRead:()=>openReader(),sheet,isReduced:reducedMotion});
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
 mountWardrobe(b,{wardrobe,activeId:roomPack.outfit??readOutfit(localStorage,wardrobe),onEquip:async id=>{
   if(isActorBusy())return {ok:false,reason:'action-in-progress'};
   if(!await preloadClip('massiel/read',id))return {ok:false,reason:'missing-animation'};
   if(isActorBusy())return {ok:false,reason:'action-in-progress'};
   const result=equipOutfit(id,localStorage,wardrobe);
   if(result.ok){outfitId=id;setRobe(id);actor.resetOutfit();renderer.resetOutfit();refreshPins();event('wardrobe:equip',{id});msg(id==='casual'?'Una noche de lectura sin uniforme.':'Un nuevo encanto en tu atuendo.');}
   return result;
 }});
};
$('shop').onclick=()=>sheet('Mercado de packs').append(buildPackMarket(()=>$('room').click(),{release:roomPack.options,select:id=>{const result=roomPack.select(id);if(result.ok&&!result.unchanged)location.reload();return result;}}));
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
window.bookhavenQA={snapshot:()=>{const {cat,route,mode,action,queuedAction,loadingAction,petRequested,pendingChairRemoval,contactAskUntil,petPoint,contactHome,petHome,pairAnchorCompatible,pairScaleApproved}=actor.snapshot();return {...stats,t,wardrobeId:outfitId,contextTarget,steamBoostActive:t<steamBoostUntil,roomLayout:ROOM_LAYOUT,locomotionPolicy:WALK_POLICY,pendingDirections:PENDING_DIRECTIONS,walkCalibration:walkCalibration(clipInfo('mushu/walk')),cat:{x:cat.x,y:cat.y,visualY:cat.visualY,state:cat.state,distance:cat.distance,onChair:cat.onChair,transfer:cat.transfer,depth:depthForCat(cat.y,cat.state,cat.onChair,cat.transfer),facing:cat.facing,route:route?{id:route.id,kind:route.kind,index:route.index,waypoints:route.segments.map(s=>({...s.to,kind:s.kind}))}:null},mode,action:action?{id:action.id,start:action.start,end:action.end,resources:action.resources,paired:!!action.paired}:null,pendingAction:queuedAction||loadingAction,petRequested,pendingChairRemoval,contactAskUntil,petPoint,contactHome,petHome,pairAnchorCompatible,pairScaleApproved,contactApproved:pairApproved(),config:{...config},decoration:decorRuntime?.snapshot(),decorEditorActive:decorEditor?.active,page,motion:motionStatus(),requiredMissing:['massiel/read','massiel/page','massiel/drink','massiel/look','massiel/adjust','mushu/idle','mushu/walk','mushu/jump','mushu/land','mushu/ask','mushu/sleep',...ENV_KEYS,...(pairApproved()?[]:[pairKey()])].filter(k=>!hasClip(k)&&!(k==='mushu/land'&&clipInfo('mushu/jump')?.includesLanding))};},interact:{pet,tea,look,page:turnPage,adjust,chair:requestChair,exitChair:()=>requestExit('catHome'),magic:doMagic,window:toggleWindow,releaseSnitch},ready:true};

const routePanel=new URLSearchParams(window.location.search).get('panel');
if(routePanel==='biblioteca')$('library').click();
else if(routePanel==='decorar')$('decorate').click();
else if(routePanel==='vestuario')$('character').click();
