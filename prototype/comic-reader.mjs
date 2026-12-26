import {startGraphicPageTurn} from './graphic-page-turn.mjs';
import {mountGraphicReaderGestures} from './graphic-reader-gestures.mjs';
import {createGraphicReaderSurface} from './graphic-reader-surface.mjs';
import {createGraphicReaderSession} from './graphic-reader-session.mjs';
import {emitSound} from './sound-mixer.mjs';
import {actionIcon} from './radial-icons.mjs';
import {getComic} from './comic-library.mjs';
import {getStoredPdf} from './pdf-library.mjs';
import {openPdfBlob} from './local-books.mjs';
import {getPdfPreparation,preparePdfAudio,needsLocalOcrUpgrade} from './pdf-audio.mjs';
import {readReaderRecord,storeReaderRecord,GRAPHIC_READER_KEY} from './reader-records.mjs';
import {makePageTurn} from './reader-page-turn.mjs';
import {hintSeen,markHintSeen} from './context-hints.mjs';
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
export function mountComicReader(target,book,{onClose=()=>{},onProgress=()=>{},initialPage=null,onPrepared=null,showAudioHint=false}={}){
 const pdfMode=!!book.pdfKey&&!book.comicKey;
 const stage=el('section','cr2'),top=el('div','cr2-top'),stageBody=el('div','cr2-body'),bar=el('div','cr2-bar'),status=el('div','cr2-status','Abriendo…');
 stage.dataset.pdf=String(pdfMode);stage.append(top,stageBody,status,bar);target.append(stage);let pages=[],doc=null,task=null,pdfOpened=null,pdfFile=null,pdfTotal=0,preparation=null,preparing=false,reopening=false,prepareController=null,dead=false,chrome=true,turning=null,foldLoading=false;
 const max=()=>doc?.numPages||pdfTotal||pages.length;
 const panoramic=i=>pages[i]&&pages[i].width>pages[i].height*1.18;
 const readerSession=createGraphicReaderSession({pdfMode,direction:book.metadata?.direction,record:readReaderRecord(localStorage,GRAPHIC_READER_KEY,book),initialPage,getTotal:max,isPanoramic:panoramic,
  persist:value=>storeReaderRecord(localStorage,GRAPHIC_READER_KEY,book,value),onProgress});
 const p=readerSession.view,save=readerSession.save,indicesAt=readerSession.indicesAt,targetIndex=readerSession.targetIndex;
 const btn=(name,label,fn)=>{const b=el('button','rv2-icon');b.type='button';b.title=label;b.setAttribute('aria-label',label);b.append(actionIcon(name));b.onclick=e=>{e.stopPropagation();if((turning||foldLoading)&&!label.startsWith('Cerrar'))return;fn();};return b;};
 const textBtn=(text,label,fn)=>{const b=btn('info',label,fn);b.textContent=text;return b;};
 const prev=btn('left','Página anterior',()=>step(-1)),next=btn('right','Página siguiente',()=>step(1));
 const direction=textBtn('LTR','Modo de lectura',()=>{readerSession.cycleMode();save();render();});
 const spread=btn('read','Páginas dobles',()=>{readerSession.toggleSpread();save();render();});
 const guide=btn('catalog','Modo viñetas (detección o cuadrantes)',()=>{readerSession.togglePanel();render();});
 const zoomIn=textBtn('+','Ampliar',()=>{readerSession.setZoom(Math.min(4,p.zoom+.5));render();}),zoomOut=textBtn('−','Reducir',()=>{readerSession.setZoom(Math.max(1,p.zoom-.5));render();});
 const brightness=el('input');brightness.type='range';brightness.min='.45';brightness.max='1';brightness.step='.05';brightness.value=p.brightness;brightness.setAttribute('aria-label','Luminosidad');brightness.oninput=()=>{readerSession.setBrightness(Number(brightness.value));stage.style.filter='brightness('+p.brightness+')';save();};
 const scrub=el('input');scrub.type='range';scrub.min='0';scrub.value=String(p.index);scrub.setAttribute('aria-label','Ir a página');scrub.onchange=()=>{if(preparing||reopening||turning||surface.isRendering()||foldLoading){scrub.value=String(p.index);return;}readerSession.setIndex(Number(scrub.value));readerSession.setPanel(-1);readerSession.setZoom(1);save();render();};
 const audioButton=btn('audio','Preparar audiolibro',()=>activateAudio()),prepPanel=el('section','pdf-preparation'),prepText=el('p',null,''),prepProgress=el('progress'),cancel=btn('close','Pausar preparación',()=>prepareController?.abort()),dismiss=btn('close','Cerrar aviso de preparación',()=>{markHintSeen('pdf-audio-prepare');prepPanel.hidden=true;});
 prepText.setAttribute('role','status');prepText.setAttribute('aria-live','polite');prepProgress.setAttribute('aria-label','Progreso de preparación por páginas');const prepTrack=el('div','pdf-preparation-track');prepTrack.append(prepText,prepProgress);
 prepPanel.append(prepTrack,cancel,dismiss);prepPanel.hidden=true;top.after(prepPanel);
 let prepMessageTimer=0;
 function updateAudio(meta){preparation=meta||null;const phase=preparing?'preparing':needsLocalOcrUpgrade(meta)?'paused':meta?.status==='preparing'?'paused':meta?.status==='no-text'?'needs-ocr':meta?.status||'unprepared';audioButton.dataset.audioState=phase;audioButton.setAttribute('aria-pressed','false');audioButton.setAttribute('aria-label',phase==='ready'?'Audiolibro preparado':phase==='preparing'?'Preparando audiolibro':needsLocalOcrUpgrade(meta)?'Completar audiolibro con OCR local':phase==='paused'||phase==='error'?'Continuar preparación del audiolibro':phase==='needs-ocr'?'Audiolibro no disponible: OCR local no detectó texto':'Preparar audiolibro');audioButton.title=audioButton.getAttribute('aria-label');audioButton.disabled=preparing||reopening||!pdfFile;
   if(preparing){clearTimeout(prepMessageTimer);prepPanel.dataset.status='preparing';prepPanel.hidden=false;prepProgress.hidden=false;cancel.hidden=false;dismiss.hidden=true;prepProgress.max=Math.max(1,meta?.total||max()||1);prepProgress.value=meta?.done||0;prepText.textContent=meta?.processingPage?'OCR local · página '+meta.processingPage+' · '+(meta.done||0)+' / '+meta.total+' guardadas. Puedes pausar.':'Preparando el texto · '+(meta?.done||0)+' / '+(meta?.total||max()||'…')+' páginas. OCR local si falta texto. Puedes pausar.';}
 }
 function showPrepMessage(message,{ready=false,brief=false}={}){clearTimeout(prepMessageTimer);prepPanel.dataset.status=ready?'ready':'notice';prepPanel.hidden=false;prepText.textContent=message;prepProgress.hidden=true;cancel.hidden=true;dismiss.hidden=false;if(brief)prepMessageTimer=setTimeout(()=>{if(!dead&&!preparing)prepPanel.hidden=true;},5000);}
 async function openVisualPdf(){if(dead||!pdfFile)return;const opened=await openPdfBlob(pdfFile);pdfOpened=opened;task=opened.task;doc=await task.promise;if(dead){await opened.dispose();return;}pdfTotal=doc.numPages;}
 async function activateAudio(){
  if(dead||preparing||reopening||turning||foldLoading||!pdfFile)return;
  markHintSeen('pdf-audio-prepare');clearTimeout(prepMessageTimer);prepPanel.hidden=true;
  if(preparation?.status==='ready'&&!needsLocalOcrUpgrade(preparation)){onPrepared?.(preparation,p.index+1);return;}
  if(preparation?.status==='no-text'){showPrepMessage('El OCR local no detectó texto narrable. Puedes consultar el PDF original. Las imágenes borrosas o manuscritos pueden necesitar otra preparación.');return;}
  preparing=true;surface.invalidate();prepareController=new AbortController();[prev,next,scrub,zoomIn,zoomOut].forEach(x=>x.disabled=true);updateAudio(preparation);
  try{
   // Release the rendering worker before starting transcription to avoid two
   // PDF documents in memory; keep the last rendered canvas visible.
   await pdfOpened?.dispose();pdfOpened=null;task=null;doc=null;
   const meta=await preparePdfAudio(book.pdfKey,pdfFile,{signal:prepareController.signal,onProgress:m=>{if(!dead)updateAudio(m);}});
   if(dead)return;preparing=false;updateAudio(meta);
   if(meta.status==='ready')showPrepMessage('Audiolibro preparado. '+meta.textPages.length+' de '+meta.total+' páginas narrables.'+(meta.emptyPages?' '+meta.emptyPages+(meta.emptyPages===1?' página':' páginas')+' sin texto: consulta el PDF original.':'')+((meta.ocrPages||[]).length?' '+meta.ocrPages.length+' páginas reconocidas con OCR; puede haber errores.':'')+(meta.ocrLowConfidencePages?' '+meta.ocrLowConfidencePages+' páginas de confianza baja; revisa el PDF original.':'')+' Pulsa los auriculares verdes.',{ready:true,brief:!meta.emptyPages&&!(meta.ocrPages||[]).length});
   else showPrepMessage('El OCR local no detectó texto narrable. Consulta el PDF original.');
  }catch(error){if(!dead){preparing=false;try{updateAudio(await getPdfPreparation(book.pdfKey));}catch{updateAudio(null);}showPrepMessage(error.message||'No se pudo preparar el audiolibro. Puedes reintentar.');}}
  finally{if(!dead){preparing=false;reopening=true;updateAudio(preparation);try{await openVisualPdf();if(!dead)await render();}catch{if(!dead)status.textContent='No se pudo reabrir el PDF original.';}finally{reopening=false;if(!dead){updateAudio(preparation);[prev,next,scrub,zoomIn,zoomOut].forEach(x=>x.disabled=false);}}}}
 }
 if(pdfMode){const graphic=btn('catalog','Modo gráfico del PDF',()=>{if(preparing||reopening)return;readerSession.toggleGraphic();graphic.setAttribute('aria-pressed',String(p.graphic));[direction,spread,guide].forEach(x=>x.hidden=!p.graphic);save();render();});graphic.setAttribute('aria-pressed',String(p.graphic));[direction,spread,guide].forEach(x=>x.hidden=!p.graphic);top.append(btn('left','Cerrar PDF',onClose),audioButton,graphic,direction,spread,guide,zoomOut,zoomIn);audioButton.disabled=true;audioButton.dataset.audioState='unprepared';}
 else top.append(btn('left','Cerrar cómic',onClose),direction,spread,guide,zoomOut,zoomIn);
 bar.append(prev,scrub,next,brightness);
 const surface=createGraphicReaderSurface({stage,stageBody,status,direction,spread,guide,scrub,readerSession,max,getDocument:()=>doc,getPages:()=>pages,getChrome:()=>chrome,
  isDead:()=>dead,isPreparing:()=>preparing,canRender:()=>!dead&&!preparing&&!turning,beforeRender:()=>gestures.beforeRender(),onScrollAdjustment:value=>gestures.scrollAdjusted(value)});
 const {clear,display,render}=surface;

 const motionEnabled=()=>{try{return JSON.parse(localStorage.getItem('bookhaven.reader.options.v2')||'{}').motion!==false&&!matchMedia('(prefers-reduced-motion: reduce)').matches;}catch{return !matchMedia('(prefers-reduced-motion: reduce)').matches;}};
 const canFold=()=>pdfMode&&doc&&!preparing&&!reopening&&!surface.isRendering()&&!turning&&!foldLoading&&p.panel<0&&p.zoom===1&&p.mode!=='vertical'&&motionEnabled()&&stageBody.querySelector('canvas');

 function startPdfCurl(dir){
  const index=targetIndex(dir);if(!canFold()||index===p.index)return null;
  const token=surface.token();
  return startGraphicPageTurn({stage,stageBody,surface,index,currentIndex:p.index,physical:dir*(p.mode==='rtl'?-1:1),token,indicesAt,isActive:()=>!dead&&token===surface.token(),
   makeEffect:(anchor,old,next,physical,complete)=>makePageTurn(stage,anchor,old,next,physical,complete),
   onStart:proxy=>{turning=proxy;foldLoading=true;stage.dataset.turning='true';},
   onFinish:()=>{turning=null;foldLoading=false;stage.dataset.turning='false';},
   onCommit:(at,buffer)=>{readerSession.setIndex(at);readerSession.setZoom(1);clear();stageBody.append(...buffer.children);display();save();},
   onFallback:at=>{emitSound('reader:page');readerSession.setIndex(at);readerSession.setZoom(1);save();render();},
   onSound:()=>emitSound('reader:page'),onPrepared:proxy=>{if(!turning||turning===proxy)foldLoading=false;}});
 }
 function step(dir){if(preparing||reopening||surface.isRendering()||turning||foldLoading)return;if(p.panel>=0&&p.panel+dir>=0&&p.panel+dir<surface.panelCount()){readerSession.setPanel(p.panel+dir);render();return;}const index=targetIndex(dir);if(index===p.index)return;if(p.panel<0){const fold=startPdfCurl(dir);if(fold){fold.release(0,0,true);return;}}if(p.panel>=0)readerSession.setPanel(dir>0?0:3);emitSound('reader:page');readerSession.setIndex(index);readerSession.setZoom(1);save();render();}
 const gestures=mountGraphicReaderGestures({stageBody,p,pdfMode,surface,isPreparing:()=>preparing,isReopening:()=>reopening,isFoldLoading:()=>foldLoading,isDead:()=>dead,getTurn:()=>turning,startPdfCurl,
  setZoom:readerSession.setZoom,step,toggleChrome:()=>{chrome=!chrome;stage.dataset.chrome=String(chrome);},max,
  onPageVisible:(i,shouldRender)=>{readerSession.setIndex(i);save();status.textContent='Página '+(i+1)+' / '+max();scrub.value=i;if(shouldRender)render();}});

 (async()=>{try{if(book.comicKey)pages=await getComic(book.comicKey)||[];else if(book.pdfKey){pdfFile=await getStoredPdf(book.pdfKey);if(!pdfFile)throw Error();await openVisualPdf();if(dead)return;try{updateAudio(await getPdfPreparation(book.pdfKey));}catch{updateAudio(null);}if(showAudioHint&&preparation?.status==='ready'&&!needsLocalOcrUpgrade(preparation)){onPrepared?.(preparation,p.index+1);return;}if(showAudioHint&&preparation?.status==='no-text')showPrepMessage('El OCR local no detectó texto narrable. Consulta el PDF original.');else if(needsLocalOcrUpgrade(preparation))showPrepMessage('Toca los auriculares grises para completar las páginas escaneadas con OCR local.');else if(showAudioHint||(!hintSeen('pdf-audio-prepare')&&!preparation))showPrepMessage('✦ Toca los auriculares grises para preparar el audiolibro localmente, incluso PDFs escaneados.');}if(dead){task?.destroy();return;}if(!max())throw Error();await render();}catch{if(!dead)status.textContent=pdfMode?'No se pudo abrir el PDF original.':'No se pudo abrir el archivo gráfico.';}})();
 return {destroy(){dead=true;surface.invalidate();turning?.cancel();prepareController?.abort();gestures.destroy();clearTimeout(prepMessageTimer);clear();if(pdfOpened)pdfOpened.dispose();else task?.destroy();stage.remove();}};
}
