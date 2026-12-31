import {createGraphicDocumentSession} from './graphic-document-session.mjs';
import {startGraphicPageTurn} from './graphic-page-turn.mjs';
import {mountGraphicReaderGestures} from './graphic-reader-gestures.mjs';
import {createGraphicReaderSurface} from './graphic-reader-surface.mjs';
import {createGraphicReaderSession} from './graphic-reader-session.mjs';
import {emitSound} from './sound-mixer.mjs';
import {actionIcon} from './radial-icons.mjs';
import {graphicDocumentPorts,needsLocalOcrUpgrade} from './graphic-document-platform.mjs';
import {browserReaderStorage} from './reader-storage-port.mjs';
import {makePageTurn} from './reader-page-turn.mjs';
import {hintSeen,markHintSeen} from './context-hints.mjs';
import {mountAccessibleReaderControls} from './reader-accessibility-controls.mjs';
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
export function mountComicReader(target,book,{onClose=()=>{},onProgress=()=>{},initialPage=null,onPrepared=null,showAudioHint=false,documentPorts=graphicDocumentPorts,readerStorage}={}){
 const storage=readerStorage??browserReaderStorage();const pdfMode=!!book.pdfKey&&!book.comicKey;
 const stage=el('section','cr2'),top=el('div','cr2-top'),stageBody=el('div','cr2-body'),bar=el('div','cr2-bar'),status=el('div','cr2-status','Abriendo…');
 stage.dataset.pdf=String(pdfMode);stage.append(top,stageBody,status,bar);target.append(stage);let dead=false,chrome=true,turning=null,foldLoading=false;
 const source=createGraphicDocumentSession({comicKey:book.comicKey,pdfKey:book.pdfKey,ports:documentPorts,hooks:{onState:updateAudio,onLock:locked=>{if(locked)surface.invalidate();[prev,next,scrub,zoomIn,zoomOut].forEach(x=>x.disabled=locked);},onResult:showPreparationResult,onError:error=>showPrepMessage(error.message||'No se pudo preparar el audiolibro. Puedes reintentar.'),onReopen:()=>render(),onReopenError:()=>{status.textContent='No se pudo reabrir el PDF original.';}}});
 const view=source.view,max=source.max;
 const panoramic=i=>view.pages[i]&&view.pages[i].width>view.pages[i].height*1.18;
 const readerSession=createGraphicReaderSession({pdfMode,direction:book.metadata?.direction,record:storage.graphic(book),initialPage,getTotal:max,isPanoramic:panoramic,
  persist:value=>storage.saveGraphic(book,value),onProgress});
 const p=readerSession.view,indicesAt=readerSession.indicesAt,targetIndex=readerSession.targetIndex;
 const native=typeof storage.flush==='function',saveStatus=el('div','cr2-save-status');saveStatus.setAttribute('role','status');saveStatus.setAttribute('aria-live','polite');saveStatus.hidden=true;status.after(saveStatus);
 let pending=null,saveFailed=false,lockedTop=null;const saving=()=>!!pending||saveFailed;
 function lockScroll(){if(p.mode!=='vertical')return;lockedTop=stageBody.scrollTop;stage.dataset.progressLock='true';}
 function unlockScroll(){lockedTop=null;delete stage.dataset.progressLock;}
 stageBody.addEventListener('scroll',()=>{if(lockedTop!==null&&stageBody.scrollTop!==lockedTop)stageBody.scrollTop=lockedTop;});
 function commit(after=()=>{}){
  if(!native){readerSession.save();after();return;}if(saving())return;
  lockScroll();saveStatus.hidden=false;saveStatus.textContent='Guardando progreso…';
  pending=Promise.resolve().then(readerSession.save).catch(()=>false).then(ack=>{
   pending=null;if(dead)return ack===true;saveFailed=ack!==true;saveStatus.hidden=!saveFailed;
   if(saveFailed){saveStatus.textContent='No se confirmó el progreso. Cierra y vuelve a abrir para reintentar.';return false;}
   unlockScroll();after();gestures.captureVisible();return true;
  });
 }
 async function flush(){if(!saving())gestures.captureVisible();while(pending){if(!await pending)return false;}return !saveFailed;}
 const requestClose=()=>{if(!native){onClose();return;}const ack=flush(),waiting=!!pending;void ack.then(ok=>{if(!dead&&(ok||!waiting))onClose();});};
 const btn=(name,label,fn)=>{const b=el('button','rv2-icon'),face=el('span','rv2-icon-face');b.type='button';b.title=label;b.setAttribute('aria-label',label);face.setAttribute('aria-hidden','true');face.append(actionIcon(name));b.append(face);b.onclick=e=>{e.stopPropagation();if((turning||foldLoading||saving())&&!label.startsWith('Cerrar'))return;fn();};return b;};
 const textBtn=(text,label,fn)=>{const b=btn('info',label,fn);b.querySelector('.rv2-icon-face').textContent=text;return b;};
 const prev=btn('left','Página anterior',()=>step(-1)),next=btn('right','Página siguiente',()=>step(1));
 const direction=textBtn('LTR','Modo de lectura',()=>{readerSession.cycleMode();commit(render);});
 const spread=btn('read','Páginas dobles',()=>{readerSession.toggleSpread();commit(render);});
 const guide=btn('catalog','Modo viñetas (detección o cuadrantes)',()=>{readerSession.togglePanel();render();});
 const zoomIn=textBtn('+','Ampliar',()=>{readerSession.setZoom(Math.min(4,p.zoom+.5));render();}),zoomOut=textBtn('−','Reducir',()=>{readerSession.setZoom(Math.max(1,p.zoom-.5));render();});
 const brightness=el('input');brightness.type='range';brightness.min='.45';brightness.max='1';brightness.step='.05';brightness.value=p.brightness;brightness.setAttribute('aria-label','Luminosidad');brightness.oninput=()=>{if(saving()){brightness.value=p.brightness;return;}readerSession.setBrightness(Number(brightness.value));commit(()=>{stage.style.filter='brightness('+p.brightness+')';});};
 const scrub=el('input');scrub.type='range';scrub.min='0';scrub.value=String(p.index);scrub.setAttribute('aria-label','Ir a página');scrub.onchange=()=>{if(view.preparing||view.reopening||turning||surface.isRendering()||foldLoading||saving()){scrub.value=String(p.index);return;}readerSession.setIndex(Number(scrub.value));readerSession.setPanel(-1);readerSession.setZoom(1);commit(render);};
 const audioButton=btn('audio','Preparar audiolibro',()=>activateAudio()),prepPanel=el('section','pdf-preparation'),prepText=el('p',null,''),prepProgress=el('progress'),cancel=btn('close','Pausar preparación',()=>source.pause()),dismiss=btn('close','Cerrar aviso de preparación',()=>{markHintSeen('pdf-audio-prepare');prepPanel.hidden=true;});
 prepText.setAttribute('role','status');prepText.setAttribute('aria-live','polite');prepProgress.setAttribute('aria-label','Progreso de preparación por páginas');const prepTrack=el('div','pdf-preparation-track');prepTrack.append(prepText,prepProgress);
 prepPanel.append(prepTrack,cancel,dismiss);prepPanel.hidden=true;top.after(prepPanel);
 let prepMessageTimer=0;
 function preparationPhase(meta){
  return view.preparing?'preparing':needsLocalOcrUpgrade(meta)?'paused':meta?.status==='preparing'?'paused':meta?.status==='no-text'?'needs-ocr':meta?.status||'unprepared';
 }
 function preparationLabel(phase,meta){
  return phase==='ready'?'Audiolibro preparado':phase==='preparing'?'Preparando audiolibro':needsLocalOcrUpgrade(meta)?'Completar audiolibro con OCR local':phase==='paused'||phase==='error'?'Continuar preparación del audiolibro':phase==='needs-ocr'?'Audiolibro no disponible: OCR local no detectó texto':'Preparar audiolibro';
 }
 function showActivePreparation(meta){
  clearTimeout(prepMessageTimer);prepPanel.dataset.status='preparing';prepPanel.hidden=false;
  prepProgress.hidden=false;cancel.hidden=false;dismiss.hidden=true;
  prepProgress.max=Math.max(1,meta?.total||max()||1);prepProgress.value=meta?.done||0;prepText.textContent=meta?.processingPage?'OCR local · página '+meta.processingPage+' · '+(meta.done||0)+' / '+meta.total+' guardadas. Puedes pausar.':'Preparando el texto · '+(meta?.done||0)+' / '+(meta?.total||max()||'…')+' páginas. OCR local si falta texto. Puedes pausar.';
 }
 function updateAudio(meta){
  if(!view.available&&view.document){audioButton.disabled=true;audioButton.setAttribute('aria-label','Preparación de audiolibro no disponible en esta prueba');audioButton.title=audioButton.getAttribute('aria-label');return;}
  const phase=preparationPhase(meta);
  audioButton.dataset.audioState=phase;audioButton.setAttribute('aria-pressed','false');
  audioButton.setAttribute('aria-label',preparationLabel(phase,meta));
  audioButton.title=audioButton.getAttribute('aria-label');audioButton.disabled=view.preparing||view.reopening||!view.available;
  if(view.preparing)showActivePreparation(meta);
 }
 function showPrepMessage(message,{ready=false,brief=false}={}){clearTimeout(prepMessageTimer);prepPanel.dataset.status=ready?'ready':'notice';prepPanel.hidden=false;prepText.textContent=message;prepProgress.hidden=true;cancel.hidden=true;dismiss.hidden=false;if(brief)prepMessageTimer=setTimeout(()=>{if(!dead&&!view.preparing)prepPanel.hidden=true;},5000);}
 function showPreparationResult(meta){   if(meta.status==='ready')showPrepMessage('Audiolibro preparado. '+meta.textPages.length+' de '+meta.total+' páginas narrables.'+(meta.emptyPages?' '+meta.emptyPages+(meta.emptyPages===1?' página':' páginas')+' sin texto: consulta el PDF original.':'')+((meta.ocrPages||[]).length?' '+meta.ocrPages.length+' páginas reconocidas con OCR; puede haber errores.':'')+(meta.ocrLowConfidencePages?' '+meta.ocrLowConfidencePages+' páginas de confianza baja; revisa el PDF original.':'')+' Pulsa los auriculares verdes.',{ready:true,brief:!meta.emptyPages&&!(meta.ocrPages||[]).length});
   else showPrepMessage('El OCR local no detectó texto narrable. Consulta el PDF original.');
 }
 async function activateAudio(){
  if(dead||view.preparing||view.reopening||turning||foldLoading||saving()||!view.available)return;
  markHintSeen('pdf-audio-prepare');clearTimeout(prepMessageTimer);prepPanel.hidden=true;
  const preparation=view.preparation;
  if(preparation?.status==='ready'&&!needsLocalOcrUpgrade(preparation)){onPrepared?.(preparation,p.index+1);return;}
  if(preparation?.status==='no-text'){showPrepMessage('El OCR local no detectó texto narrable. Puedes consultar el PDF original. Las imágenes borrosas o manuscritos pueden necesitar otra preparación.');return;}
  await source.prepare();
 }
 if(pdfMode){const graphic=btn('catalog','Modo gráfico del PDF',()=>{if(view.preparing||view.reopening)return;readerSession.toggleGraphic();graphic.setAttribute('aria-pressed',String(p.graphic));[direction,spread,guide].forEach(x=>x.hidden=!p.graphic);commit(render);});graphic.setAttribute('aria-pressed',String(p.graphic));[direction,spread,guide].forEach(x=>x.hidden=!p.graphic);top.append(btn('left','Cerrar PDF',requestClose),audioButton,graphic,direction,spread,guide,zoomOut,zoomIn);audioButton.disabled=true;audioButton.dataset.audioState='unprepared';}
 else top.append(btn('left','Cerrar cómic',requestClose),direction,spread,guide,zoomOut,zoomIn);
 bar.append(prev,scrub,next,brightness);
 const access=mountAccessibleReaderControls({host:stage,onChange:enabled=>{if(enabled)setChrome(true);}});
 function setChrome(value){chrome=access.resolveChromeVisibility(value,[top,bar]);stage.dataset.chrome=String(chrome);}
 setChrome(chrome);
 const surface=createGraphicReaderSurface({stage,stageBody,status,direction,spread,guide,scrub,readerSession,max,getDocument:()=>view.document,getPages:()=>view.pages,getPage:source.getPage,isLazy:()=>view.lazy,getChrome:()=>chrome,
  isDead:()=>dead,isPreparing:()=>view.preparing,canRender:()=>!dead&&!view.preparing&&!turning,beforeRender:()=>gestures.beforeRender(),onScrollAdjustment:value=>gestures.scrollAdjusted(value)});
 const {clear,display,render}=surface;

 const motionEnabled=()=>storage.motion()&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
 const canFold=()=>!saving()&&pdfMode&&view.document&&!view.preparing&&!view.reopening&&!surface.isRendering()&&!turning&&!foldLoading&&p.panel<0&&p.zoom===1&&p.mode!=='vertical'&&motionEnabled()&&stageBody.querySelector('canvas');

 function startPdfCurl(dir){
  const index=targetIndex(dir);if(!canFold()||index===p.index)return null;
  const token=surface.token();
  return startGraphicPageTurn({stage,stageBody,surface,index,currentIndex:p.index,physical:dir*(p.mode==='rtl'?-1:1),token,indicesAt,isActive:()=>!dead&&token===surface.token(),
   makeEffect:(anchor,old,next,physical,complete)=>makePageTurn(stage,anchor,old,next,physical,complete),
   onStart:proxy=>{turning=proxy;foldLoading=true;stage.dataset.turning='true';},
   onFinish:()=>{turning=null;foldLoading=false;stage.dataset.turning='false';},
   onCommit:(at,buffer)=>{readerSession.setIndex(at);readerSession.setZoom(1);if(native)commit(render);else{clear();stageBody.append(...buffer.children);display();readerSession.save();}},
   onFallback:at=>{emitSound('reader:page');readerSession.setIndex(at);readerSession.setZoom(1);commit(render);},
   onSound:()=>emitSound('reader:page'),onPrepared:proxy=>{if(!turning||turning===proxy)foldLoading=false;}});
 }
 function step(dir){if(view.preparing||view.reopening||surface.isRendering()||turning||foldLoading||saving())return;if(p.panel>=0&&p.panel+dir>=0&&p.panel+dir<surface.panelCount()){readerSession.setPanel(p.panel+dir);render();return;}const index=targetIndex(dir);if(index===p.index)return;if(p.panel<0){const fold=startPdfCurl(dir);if(fold){fold.release(0,0,true);return;}}if(p.panel>=0)readerSession.setPanel(dir>0?0:3);emitSound('reader:page');readerSession.setIndex(index);readerSession.setZoom(1);commit(render);}
 const gestures=mountGraphicReaderGestures({stageBody,p,pdfMode,surface,isPreparing:()=>view.preparing,isReopening:()=>view.reopening,isFoldLoading:()=>foldLoading||saving(),isDead:()=>dead,getTurn:()=>turning,startPdfCurl,
  setZoom:readerSession.setZoom,step,toggleChrome:()=>setChrome(!chrome),max,
  onPageVisible:(i,shouldRender)=>{if(saving())return;readerSession.setIndex(i);commit(()=>{status.textContent='Página '+(i+1)+' / '+max();scrub.value=i;if(shouldRender||view.lazy&&p.mode==="vertical"&&i>0&&i<max()-1)render();});}});

 function showPreparedHint(preparation){
 if(!view.available&&view.document){showPrepMessage('La preparación de audiolibros para este PDF por rangos aún no está habilitada en el laboratorio.');return false;}
 if(showAudioHint&&preparation?.status==='ready'&&!needsLocalOcrUpgrade(preparation)){onPrepared?.(preparation,p.index+1);return true;}if(showAudioHint&&preparation?.status==='no-text')showPrepMessage('El OCR local no detectó texto narrable. Consulta el PDF original.');else if(needsLocalOcrUpgrade(preparation))showPrepMessage('Toca los auriculares grises para completar las páginas escaneadas con OCR local.');else if(showAudioHint||(!hintSeen('pdf-audio-prepare')&&!preparation))showPrepMessage('✦ Toca los auriculares grises para preparar el audiolibro localmente, incluso PDFs escaneados.');
 return false;
 }
 (async()=>{try{if(!await source.open()||dead)return;if(pdfMode&&showPreparedHint(view.preparation))return;await render();}catch{if(!dead)status.textContent=pdfMode?'No se pudo abrir el PDF original.':'No se pudo abrir el archivo gráfico.';}})();
 return {flush:native?flush:undefined,hasPending:()=>!!pending,destroy(){dead=true;surface.invalidate();turning?.cancel();source.destroy();gestures.destroy();clearTimeout(prepMessageTimer);clear();stage.remove();}};
}
