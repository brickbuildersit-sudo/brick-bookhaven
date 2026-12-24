import {actionIcon} from './radial-icons.mjs';
import {getComic} from './comic-library.mjs';
import {getStoredPdf} from './pdf-library.mjs';
import {openPdfBlob} from './local-books.mjs';
import {getPdfPreparation,preparePdfAudio} from './pdf-audio.mjs';
import {bookIdentity} from './reader-v2.mjs';
import {panelsForImage} from './comic-panels.mjs';
const key='bookhaven.comic.reader.v1';
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
function read(){try{return JSON.parse(localStorage.getItem(key)||'{}')}catch{return{}}}
export function mountComicReader(target,book,{onClose=()=>{},onProgress=()=>{},initialPage=null,onPrepared=null,showAudioHint=false}={}){
 const pdfMode=!!book.pdfKey&&!book.comicKey;const state=read(),id=bookIdentity(book),p={index:0,mode:book.metadata?.direction==='rtl'?'rtl':'ltr',double:false,brightness:1,margin:false,...state[id]};if(pdfMode){p.graphic=p.graphic===true;if(!p.graphic){p.mode='ltr';p.double=false;}if(Number.isFinite(initialPage))p.index=Math.max(0,initialPage-1);}
 const stage=el('section','cr2'),top=el('div','cr2-top'),stageBody=el('div','cr2-body'),bar=el('div','cr2-bar'),status=el('div','cr2-status','Abriendo…');
 stage.append(top,stageBody,bar,status);target.append(stage);let pages=[],doc=null,task=null,pdfOpened=null,pdfFile=null,pdfTotal=0,preparation=null,preparing=false,reopening=false,prepareController=null,dead=false,urls=new Set(),generation=0,zoom=1,panel=-1,chrome=true,detected=[],pinch=null;
 const max=()=>doc?.numPages||pdfTotal||pages.length;
 const panoramic=i=>pages[i]&&pages[i].width>pages[i].height*1.18;
 const pairing=i=>p.double&&p.mode!=='vertical'&&panel<0&&i+1<max()&&!panoramic(i)&&!panoramic(i+1);
 const save=()=>{state[id]={...p};try{localStorage.setItem(key,JSON.stringify(state));}catch{}onProgress(p.index,max());};
 const btn=(name,label,fn)=>{const b=el('button','rv2-icon');b.type='button';b.title=label;b.setAttribute('aria-label',label);b.append(actionIcon(name));b.onclick=e=>{e.stopPropagation();fn();};return b;};
 const textBtn=(text,label,fn)=>{const b=btn('info',label,fn);b.textContent=text;return b;};
 const prev=btn('left','Página anterior',()=>step(-1)),next=btn('right','Página siguiente',()=>step(1));
 const direction=textBtn('LTR','Modo de lectura',()=>{p.mode=p.mode==='ltr'?'rtl':p.mode==='rtl'?'vertical':'ltr';panel=-1;save();render();});
 const spread=btn('read','Páginas dobles',()=>{p.double=!p.double;panel=-1;save();render();});
 const guide=btn('catalog','Modo viñetas (detección o cuadrantes)',()=>{panel=panel<0?0:-1;render();});
 const zoomIn=textBtn('+','Ampliar',()=>{zoom=Math.min(4,zoom+.5);render();}),zoomOut=textBtn('−','Reducir',()=>{zoom=Math.max(1,zoom-.5);render();});
 const brightness=el('input');brightness.type='range';brightness.min='.45';brightness.max='1';brightness.step='.05';brightness.value=p.brightness;brightness.setAttribute('aria-label','Luminosidad');brightness.oninput=()=>{p.brightness=Number(brightness.value);stage.style.filter='brightness('+p.brightness+')';save();};
 const scrub=el('input');scrub.type='range';scrub.min='0';scrub.value=String(p.index);scrub.setAttribute('aria-label','Ir a página');scrub.onchange=()=>{if(preparing)return;p.index=Number(scrub.value);panel=-1;zoom=1;save();render();};
 const audioButton=btn('audio','Preparar audiolibro',()=>activateAudio()),prepPanel=el('section','pdf-preparation'),prepText=el('p',null,''),prepProgress=el('progress'),cancel=btn('close','Pausar preparación',()=>prepareController?.abort()),dismiss=btn('close','Cerrar aviso de preparación',()=>{prepPanel.hidden=true;});
 prepText.setAttribute('role','status');prepText.setAttribute('aria-live','polite');prepProgress.setAttribute('aria-label','Progreso de preparación por páginas');prepPanel.append(prepText,prepProgress,cancel,dismiss);prepPanel.hidden=true;stage.append(prepPanel);
 function updateAudio(meta){preparation=meta||null;const phase=preparing?'preparing':meta?.status==='preparing'?'paused':meta?.status||'unprepared';audioButton.dataset.audioState=phase;audioButton.setAttribute('aria-pressed','false');audioButton.setAttribute('aria-label',phase==='ready'?'Audiolibro preparado':phase==='preparing'?'Preparando audiolibro':phase==='paused'||phase==='error'?'Continuar preparación del audiolibro':phase==='needs-ocr'?'Audiolibro no disponible: PDF sin texto extraíble':'Preparar audiolibro');audioButton.title=audioButton.getAttribute('aria-label');audioButton.disabled=preparing||reopening||!pdfFile;
   if(preparing){prepPanel.hidden=false;prepProgress.hidden=false;cancel.hidden=false;dismiss.hidden=true;prepProgress.max=Math.max(1,meta?.total||max()||1);prepProgress.value=meta?.done||0;prepText.textContent='Preparando el texto · '+(meta?.done||0)+' / '+(meta?.total||max()||'…')+' páginas. Se guarda localmente; puedes pausar y continuar.';}
 }
 function showPrepMessage(message){prepPanel.hidden=false;prepText.textContent=message;prepProgress.hidden=true;cancel.hidden=true;dismiss.hidden=false;}
 async function openVisualPdf(){if(dead||!pdfFile)return;const opened=await openPdfBlob(pdfFile);pdfOpened=opened;task=opened.task;doc=await task.promise;if(dead){await opened.dispose();return;}pdfTotal=doc.numPages;}
 async function activateAudio(){
  if(dead||preparing||reopening||!pdfFile)return;
  if(preparation?.status==='ready'){onPrepared?.(preparation,p.index+1);return;}
  if(preparation?.status==='needs-ocr'){showPrepMessage('Este PDF no contiene texto extraíble. Necesita OCR previamente; no se ha generado un audiolibro. Puedes seguir leyendo sus páginas originales.');return;}
  preparing=true;generation++;prepareController=new AbortController();[prev,next,scrub,zoomIn,zoomOut].forEach(x=>x.disabled=true);updateAudio(preparation);
  try{
   // Release the rendering worker before starting transcription to avoid two
   // PDF documents in memory; keep the last rendered canvas visible.
   await pdfOpened?.dispose();pdfOpened=null;task=null;doc=null;
   const meta=await preparePdfAudio(book.pdfKey,pdfFile,{signal:prepareController.signal,onProgress:m=>{if(!dead)updateAudio(m);}});
   if(dead)return;preparing=false;updateAudio(meta);
   if(meta.status==='ready')showPrepMessage('Audiolibro preparado. '+meta.textPages.length+' de '+meta.total+' páginas tienen texto narrable.'+(meta.emptyPages?' '+meta.emptyPages+' páginas sin texto; consúltalas en el PDF original.':'')+' Pulsa el botón verde para escuchar.');
   else showPrepMessage('Este PDF no contiene texto extraíble. Necesita OCR antes de poder narrarlo.');
  }catch(error){if(!dead){preparing=false;try{updateAudio(await getPdfPreparation(book.pdfKey));}catch{updateAudio(null);}showPrepMessage(error.message||'No se pudo preparar el audiolibro. Puedes reintentar.');}}
  finally{if(!dead){preparing=false;reopening=true;updateAudio(preparation);try{await openVisualPdf();if(!dead)await render();}catch{if(!dead)status.textContent='No se pudo reabrir el PDF original.';}finally{reopening=false;if(!dead){updateAudio(preparation);[prev,next,scrub,zoomIn,zoomOut].forEach(x=>x.disabled=false);}}}}
 }
 if(pdfMode){const graphic=btn('catalog','Modo gráfico del PDF',()=>{if(preparing||reopening)return;p.graphic=!p.graphic;graphic.setAttribute('aria-pressed',String(p.graphic));[direction,spread,guide].forEach(x=>x.hidden=!p.graphic);if(!p.graphic){p.mode='ltr';p.double=false;panel=-1;zoom=1;}save();render();});graphic.setAttribute('aria-pressed',String(p.graphic));[direction,spread,guide].forEach(x=>x.hidden=!p.graphic);top.append(btn('left','Cerrar PDF',onClose),audioButton,graphic,direction,spread,guide,zoomOut,zoomIn);audioButton.disabled=true;audioButton.dataset.audioState='unprepared';}
 else top.append(btn('left','Cerrar cómic',onClose),direction,spread,guide,zoomOut,zoomIn);
 bar.append(prev,scrub,next,brightness);
 const clear=()=>{for(const u of urls)URL.revokeObjectURL(u);urls.clear();stageBody.replaceChildren();};
 async function draw(i,container,token){
  if(i<0||i>=max())return;
  const wrap=el('div','cr2-page');wrap.dataset.index=String(i);container.append(wrap);
  if(doc){const source=await doc.getPage(i+1);if(dead||token!==generation){source.cleanup();return;}const base=source.getViewport({scale:1});const scale=Math.min(2.8,1400/base.width,2200/base.height);const v=source.getViewport({scale});const c=el('canvas');c.width=Math.ceil(v.width);c.height=Math.ceil(v.height);c.setAttribute('aria-label','Página '+(i+1));wrap.append(c);try{await source.render({canvas:c,viewport:v}).promise;}catch(error){if(!dead&&!preparing&&token===generation)status.textContent='No se pudo mostrar esta página.';}finally{source.cleanup();}}
  else{const info=pages[i],u=URL.createObjectURL(info.blob);urls.add(u);const img=el('img');img.src=u;img.alt='Página '+(i+1);img.width=info.width;img.height=info.height;img.draggable=false;wrap.append(img);}
  if(panel>=0){const visual=wrap.querySelector('img,canvas');if(visual?.tagName==='IMG')try{await visual.decode();}catch{}
   detected=visual?panelsForImage(visual,p.mode==='rtl'):[];const count=detected.length||4;panel=Math.min(panel,count-1);
   const region=detected[panel]||{x:p.mode==='rtl'?(panel%2===0?.5:0):(panel%2)*.5,y:panel<2?0:.5,w:.5,h:.5};
   if(visual&&token===generation&&!dead){
    const width=visual.naturalWidth||visual.width,height=visual.naturalHeight||visual.height;
    const sx=Math.floor(region.x*width),sy=Math.floor(region.y*height),sw=Math.max(1,Math.floor(region.w*width)),sh=Math.max(1,Math.floor(region.h*height));
    const crop=el('canvas');crop.width=sw;crop.height=sh;crop.getContext('2d').drawImage(visual,sx,sy,sw,sh,0,0,sw,sh);crop.setAttribute('aria-label','Viñeta ampliada de página '+(i+1));wrap.replaceChildren(crop);
   }
   wrap.dataset.panel='crop';status.textContent='Página '+(p.index+1)+' / '+max()+' · '+(detected.length?'Viñeta ':'Cuadrante ')+(panel+1)+' / '+count;
  }
  else if(zoom>1){wrap.style.setProperty('--scale',String(zoom));wrap.dataset.zoom='true';}
 }
 async function render(){
  if(dead||preparing)return;const token=++generation;clear();stage.dataset.mode=p.mode;stage.dataset.double=String(p.double&&p.mode!=='vertical'&&panel<0);stage.dataset.chrome=String(chrome);
  direction.textContent=p.mode==='vertical'?'↕':p.mode.toUpperCase();spread.setAttribute('aria-pressed',String(p.double));guide.setAttribute('aria-pressed',String(panel>=0));stage.style.filter='brightness('+p.brightness+')';
  p.index=Math.max(0,Math.min(max()-1,p.index));status.textContent=max()?('Página '+(p.index+1)+' / '+max()+(panel>=0?' · Cuadrante '+(panel+1)+' / 4':'')):'Sin páginas';scrub.max=String(Math.max(0,max()-1));scrub.value=p.index;
  if(p.mode==='vertical'){
   // Bounded window around current page, not a full eager decode.
   const start=Math.max(0,p.index-1),end=Math.min(max()-1,p.index+3);
   for(let i=start;i<=end;i++){if(token!==generation||dead)return;await draw(i,stageBody,token);}
   const current=stageBody.querySelector('[data-index="'+p.index+'"]');if(current)stageBody.scrollTop=current.offsetTop-stageBody.offsetTop;
  }else{
   const indices=pairing(p.index)?[p.index,p.index+1]:[p.index];if(p.mode==='rtl'&&indices.length===2)indices.reverse();for(const i of indices)if(token===generation&&!dead)await draw(i,stageBody,token);
  }
 }
 function step(dir){if(preparing)return;if(panel>=0&&panel+dir>=0&&panel+dir<(detected.length||4)){panel+=dir;render();return;}if(panel>=0)panel=dir>0?0:3;p.index=Math.max(0,Math.min(max()-1,p.index+dir*(dir>0?(pairing(p.index)?2:1):(p.index>=2&&pairing(p.index-2)?2:1))));zoom=1;save();render();}
 const pointers=new Map();
 stageBody.addEventListener('pointerdown',e=>{if(preparing)return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pointers.size===2&&p.mode!=='vertical'){const v=[...pointers.values()];pinch={distance:Math.hypot(v[0].x-v[1].x,v[0].y-v[1].y),zoom};}});
 stageBody.addEventListener('pointermove',e=>{if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pinch&&pointers.size===2){const v=[...pointers.values()],distance=Math.hypot(v[0].x-v[1].x,v[0].y-v[1].y);zoom=Math.max(1,Math.min(4,pinch.zoom*distance/Math.max(1,pinch.distance)));for(const w of stageBody.querySelectorAll('.cr2-page')){w.dataset.zoom=String(zoom>1);w.style.setProperty('--scale',String(zoom));}}});
 stageBody.addEventListener('pointercancel',e=>{pointers.delete(e.pointerId);pinch=null;});
 let pointer=null;stageBody.addEventListener('pointerdown',e=>{pointer={x:e.clientX,y:e.clientY};});stageBody.addEventListener('pointerup',e=>{pointers.delete(e.pointerId);if(pinch){pinch=null;pointer=null;return;}if(!pointer)return;const dx=e.clientX-pointer.x,dy=e.clientY-pointer.y;pointer=null;if(Math.abs(dx)>45&&Math.abs(dx)>Math.abs(dy)&&p.mode!=='vertical'&&zoom===1)step((dx<0?1:-1)*(p.mode==='rtl'?-1:1));else if(Math.abs(dx)<10&&Math.abs(dy)<10){chrome=!chrome;stage.dataset.chrome=String(chrome);}});
 let scrollTimer=0;stageBody.addEventListener('scroll',()=>{if(p.mode!=='vertical')return;clearTimeout(scrollTimer);scrollTimer=setTimeout(()=>{if(dead)return;const items=[...stageBody.querySelectorAll('.cr2-page')],middle=stageBody.getBoundingClientRect().top+stageBody.clientHeight*.4;const near=items.reduce((best,n)=>Math.abs(n.getBoundingClientRect().top-middle)<Math.abs(best?.getBoundingClientRect().top-middle||1e9)?n:best,null);if(near){const i=Number(near.dataset.index);if(i!==p.index){p.index=i;save();status.textContent='Página '+(i+1)+' / '+max();scrub.value=i;if(i>=Number(items.at(-1)?.dataset.index)-1&&i<max()-1)render();}}},180);});
 (async()=>{try{if(book.comicKey)pages=await getComic(book.comicKey)||[];else if(book.pdfKey){pdfFile=await getStoredPdf(book.pdfKey);if(!pdfFile)throw Error();await openVisualPdf();if(dead)return;try{updateAudio(await getPdfPreparation(book.pdfKey));}catch{updateAudio(null);}if(showAudioHint&&preparation?.status==='ready'){onPrepared?.(preparation,p.index+1);return;}if(showAudioHint)showPrepMessage('Pulsa los auriculares para preparar el audiolibro localmente. No se crea al importar el PDF.');}if(dead){task?.destroy();return;}if(!max())throw Error();await render();}catch{if(!dead)status.textContent=pdfMode?'No se pudo abrir el PDF original.':'No se pudo abrir el archivo gráfico.';}})();
 return {destroy(){dead=true;generation++;prepareController?.abort();clearTimeout(scrollTimer);clear();if(pdfOpened)pdfOpened.dispose();else task?.destroy();stage.remove();}};
}
