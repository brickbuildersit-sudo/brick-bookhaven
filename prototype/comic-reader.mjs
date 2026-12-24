import {emitSound} from './sound-mixer.mjs';
import {actionIcon} from './radial-icons.mjs';
import {getComic} from './comic-library.mjs';
import {getStoredPdf} from './pdf-library.mjs';
import {openPdfBlob} from './local-books.mjs';
import {getPdfPreparation,preparePdfAudio,needsLocalOcrUpgrade} from './pdf-audio.mjs';
import {bookIdentity} from './reader-v2.mjs';
import {makePageTurn} from './reader-page-turn.mjs';
import {panelsForImage} from './comic-panels.mjs';
import {hintSeen,markHintSeen} from './context-hints.mjs';
const key='bookhaven.comic.reader.v1';
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};
function read(){try{return JSON.parse(localStorage.getItem(key)||'{}')}catch{return{}}}
export function mountComicReader(target,book,{onClose=()=>{},onProgress=()=>{},initialPage=null,onPrepared=null,showAudioHint=false}={}){
 const pdfMode=!!book.pdfKey&&!book.comicKey;const state=read(),id=bookIdentity(book),p={index:0,mode:book.metadata?.direction==='rtl'?'rtl':'ltr',double:false,brightness:1,margin:false,...state[id]};if(pdfMode){p.graphic=p.graphic===true;if(!p.graphic){p.mode='ltr';p.double=false;}if(Number.isFinite(initialPage))p.index=Math.max(0,initialPage-1);}
 const stage=el('section','cr2'),top=el('div','cr2-top'),stageBody=el('div','cr2-body'),bar=el('div','cr2-bar'),status=el('div','cr2-status','Abriendo…');
 stage.dataset.pdf=String(pdfMode);stage.append(top,stageBody,status,bar);target.append(stage);let pages=[],doc=null,task=null,pdfOpened=null,pdfFile=null,pdfTotal=0,preparation=null,preparing=false,reopening=false,prepareController=null,dead=false,urls=new Set(),generation=0,zoom=1,panel=-1,chrome=true,detected=[],pinch=null,turning=null,rendering=false,foldLoading=false;
 const max=()=>doc?.numPages||pdfTotal||pages.length;
 const panoramic=i=>pages[i]&&pages[i].width>pages[i].height*1.18;
 const pairing=i=>p.double&&p.mode!=='vertical'&&panel<0&&i+1<max()&&!panoramic(i)&&!panoramic(i+1);
 const save=()=>{state[id]={...p};try{localStorage.setItem(key,JSON.stringify(state));}catch{}onProgress(p.index,max());};
 const btn=(name,label,fn)=>{const b=el('button','rv2-icon');b.type='button';b.title=label;b.setAttribute('aria-label',label);b.append(actionIcon(name));b.onclick=e=>{e.stopPropagation();if((turning||foldLoading)&&!label.startsWith('Cerrar'))return;fn();};return b;};
 const textBtn=(text,label,fn)=>{const b=btn('info',label,fn);b.textContent=text;return b;};
 const prev=btn('left','Página anterior',()=>step(-1)),next=btn('right','Página siguiente',()=>step(1));
 const direction=textBtn('LTR','Modo de lectura',()=>{p.mode=p.mode==='ltr'?'rtl':p.mode==='rtl'?'vertical':'ltr';panel=-1;save();render();});
 const spread=btn('read','Páginas dobles',()=>{p.double=!p.double;panel=-1;save();render();});
 const guide=btn('catalog','Modo viñetas (detección o cuadrantes)',()=>{panel=panel<0?0:-1;render();});
 const zoomIn=textBtn('+','Ampliar',()=>{zoom=Math.min(4,zoom+.5);render();}),zoomOut=textBtn('−','Reducir',()=>{zoom=Math.max(1,zoom-.5);render();});
 const brightness=el('input');brightness.type='range';brightness.min='.45';brightness.max='1';brightness.step='.05';brightness.value=p.brightness;brightness.setAttribute('aria-label','Luminosidad');brightness.oninput=()=>{p.brightness=Number(brightness.value);stage.style.filter='brightness('+p.brightness+')';save();};
 const scrub=el('input');scrub.type='range';scrub.min='0';scrub.value=String(p.index);scrub.setAttribute('aria-label','Ir a página');scrub.onchange=()=>{if(preparing||reopening||turning||rendering||foldLoading){scrub.value=String(p.index);return;}p.index=Number(scrub.value);panel=-1;zoom=1;save();render();};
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
  preparing=true;generation++;prepareController=new AbortController();[prev,next,scrub,zoomIn,zoomOut].forEach(x=>x.disabled=true);updateAudio(preparation);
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
 if(pdfMode){const graphic=btn('catalog','Modo gráfico del PDF',()=>{if(preparing||reopening)return;p.graphic=!p.graphic;graphic.setAttribute('aria-pressed',String(p.graphic));[direction,spread,guide].forEach(x=>x.hidden=!p.graphic);if(!p.graphic){p.mode='ltr';p.double=false;panel=-1;zoom=1;}save();render();});graphic.setAttribute('aria-pressed',String(p.graphic));[direction,spread,guide].forEach(x=>x.hidden=!p.graphic);top.append(btn('left','Cerrar PDF',onClose),audioButton,graphic,direction,spread,guide,zoomOut,zoomIn);audioButton.disabled=true;audioButton.dataset.audioState='unprepared';}
 else top.append(btn('left','Cerrar cómic',onClose),direction,spread,guide,zoomOut,zoomIn);
 bar.append(prev,scrub,next,brightness);
 const clear=()=>{for(const u of urls)URL.revokeObjectURL(u);urls.clear();stageBody.replaceChildren();};
 async function draw(i,container,token,foldRect=null){
  if(i<0||i>=max())return false;
  const wrap=el('div','cr2-page');wrap.dataset.index=String(i);container.append(wrap);
  if(doc){const source=await doc.getPage(i+1);if(dead||token!==generation){source.cleanup();return false;}const base=source.getViewport({scale:1});const scale=Math.min(2.8,(foldRect?Math.min(1200,foldRect.width*2):1400)/base.width,(foldRect?Math.min(1600,foldRect.height*2):2200)/base.height);const v=source.getViewport({scale});const c=el('canvas');c.width=Math.ceil(v.width);c.height=Math.ceil(v.height);if(container!==stageBody)c.getContext('2d',{alpha:false,willReadFrequently:true});c.setAttribute('aria-label','Página '+(i+1));wrap.append(c);try{await source.render({canvas:c,viewport:v}).promise;}catch(error){if(!dead&&!preparing&&token===generation&&container===stageBody)status.textContent='No se pudo mostrar esta página.';wrap.remove();return false;}finally{source.cleanup();}}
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
  return !dead&&token===generation;
 }
 function indicesAt(index){const list=pairing(index)?[index,index+1]:[index];if(p.mode==='rtl'&&list.length===2)list.reverse();return list;}
 function display(){
  stage.dataset.mode=p.mode;stage.dataset.double=String(p.double&&p.mode!=='vertical'&&panel<0);stage.dataset.chrome=String(chrome);
  direction.textContent=p.mode==='vertical'?'↕':p.mode.toUpperCase();spread.setAttribute('aria-pressed',String(p.double));guide.setAttribute('aria-pressed',String(panel>=0));stage.style.filter='brightness('+p.brightness+')';
  p.index=Math.max(0,Math.min(max()-1,p.index));status.textContent=max()?('Página '+(p.index+1)+' / '+max()+(panel>=0?' · Cuadrante '+(panel+1)+' / 4':'')):'Sin páginas';scrub.max=String(Math.max(0,max()-1));scrub.value=p.index;
 }
 async function render(){
  if(dead||preparing||turning)return;clearTimeout(scrollTimer);const token=++generation;rendering=true;stage.dataset.rendering='true';clear();display();
  try{
   if(p.mode==='vertical'){
    const start=Math.max(0,p.index-1),end=Math.min(max()-1,p.index+3);
    for(let i=start;i<=end;i++){if(token!==generation||dead)return;await draw(i,stageBody,token);}
    const current=stageBody.querySelector('[data-index="'+p.index+'"]');if(current){ignoreScrollUntil=performance.now()+160;stageBody.scrollTop+=current.getBoundingClientRect().top-stageBody.getBoundingClientRect().top;}
   }else for(const i of indicesAt(p.index))if(token===generation&&!dead)await draw(i,stageBody,token);
  }finally{if(token===generation){rendering=false;stage.dataset.rendering='false';}}
 }
 const targetIndex=dir=>Math.max(0,Math.min(max()-1,p.index+dir*(dir>0?(pairing(p.index)?2:1):(p.index>=2&&pairing(p.index-2)?2:1))));
 const motionEnabled=()=>{try{return JSON.parse(localStorage.getItem('bookhaven.reader.options.v2')||'{}').motion!==false&&!matchMedia('(prefers-reduced-motion: reduce)').matches;}catch{return !matchMedia('(prefers-reduced-motion: reduce)').matches;}};
 const canFold=()=>pdfMode&&doc&&!preparing&&!reopening&&!rendering&&!turning&&!foldLoading&&panel<0&&zoom===1&&p.mode!=='vertical'&&motionEnabled()&&stageBody.querySelector('canvas');
 // Compose the existing visible PDF pixels, not a blank DOM clone of canvas.
 // Blob URLs survive PageFlip's temporary HTML clones; only ephemeral local
 // bitmaps are retained (viewport-sized, maximum 1200x1600 each).
 function visualBounds(container){
  const limit=container.getBoundingClientRect(),rects=[...container.querySelectorAll('.cr2-page canvas')].map(c=>{const r=c.getBoundingClientRect(),parent=c.parentElement.getBoundingClientRect();return {left:Math.max(r.left,parent.left,limit.left),top:Math.max(r.top,parent.top,limit.top),right:Math.min(r.right,parent.right,limit.right),bottom:Math.min(r.bottom,parent.bottom,limit.bottom)};}).filter(r=>r.right>r.left&&r.bottom>r.top);
  if(!rects.length)throw Error('Página no renderizada.');
  const left=Math.min(...rects.map(r=>r.left)),top=Math.min(...rects.map(r=>r.top)),right=Math.max(...rects.map(r=>r.right)),bottom=Math.max(...rects.map(r=>r.bottom));
  return {left,top,right,bottom,width:right-left,height:bottom-top};
 }
 async function bitmap(container,owned,foldRect){
  const srcBounds=visualBounds(container),w=foldRect.width,h=foldRect.height;
  if(w<100||h<100)throw Error('Viewport no disponible.');
  const scale=Math.min(2,1200/w,1600/h),c=el('canvas');c.width=Math.min(1200,Math.ceil(w*scale));c.height=Math.min(1600,Math.ceil(h*scale));
  const cx=c.getContext('2d',{alpha:false,willReadFrequently:true});cx.scale(c.width/w,c.height/h);cx.fillStyle='#fff';cx.fillRect(0,0,w,h);
  const fit=Math.min(w/srcBounds.width,h/srcBounds.height);cx.translate((w-srcBounds.width*fit)/2,(h-srcBounds.height*fit)/2);cx.scale(fit,fit);
  cx.beginPath();cx.rect(0,0,srcBounds.width,srcBounds.height);cx.clip();
  const layers=[...container.querySelectorAll('.cr2-page canvas')];if(!layers.length)throw Error('Página no renderizada.');
  for(const source of layers){const r=source.getBoundingClientRect(),wrap=source.parentElement.getBoundingClientRect();if(!source.width||!source.height||!r.width||!r.height)throw Error('Página no renderizada.');cx.save();cx.beginPath();cx.rect(wrap.left-srcBounds.left,wrap.top-srcBounds.top,wrap.width,wrap.height);cx.clip();cx.drawImage(source,r.left-srcBounds.left,r.top-srcBounds.top,r.width,r.height);cx.restore();}
  // A detached canvas toBlob callback can stall on mobile Chromium after
  // leaving a long vertical stack. Encode this bounded viewport snapshot
  // synchronously, retain the Blob URL, and only wait for its actual load.
  const png=c.toDataURL('image/png');c.width=c.height=0;
  if(!png.startsWith('data:image/png;base64,'))throw Error('Sin imagen del PDF.');
  const raw=atob(png.slice(22)),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  const url=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));owned.add(url);const img=el('img','cr2-curl-image');img.draggable=false;img.alt='';
  await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('Sin imagen del PDF.'));img.src=url;if(img.complete&&img.naturalWidth)resolve();});return img;
 }
 function startPdfCurl(dir){
  const index=targetIndex(dir);if(!canFold()||index===p.index)return null;
  const token=generation,physical=dir*(p.mode==='rtl'?-1:1),viewport=stageBody.getBoundingClientRect(),owned=new Set();let rect;try{rect=visualBounds(stageBody);}catch{return null;}
  if(rect.width<100||rect.height<100)return null;
  const anchor=el('div','cr2-curl-anchor');anchor.setAttribute('aria-hidden','true');anchor.inert=true;const stageRect=stage.getBoundingClientRect();Object.assign(anchor.style,{width:rect.width+'px',height:rect.height+'px',left:(rect.left-stageRect.left)+'px',top:(rect.top-stageRect.top)+'px'});stage.append(anchor);
  const buffer=el('div','cr2-body cr2-curl-buffer');buffer.setAttribute('aria-hidden','true');buffer.inert=true;
  Object.assign(buffer.style,{width:viewport.width+'px',height:viewport.height+'px',left:(viewport.left-stageRect.left)+'px',top:(viewport.top-stageRect.top)+'px'});
  // Re-render the current source page offscreen at fold size. Copying the live
  // canvas triggers costly compositor readback on mobile after vertical stacks.
  const oldBuffer=buffer.cloneNode(false);stage.append(oldBuffer,buffer);let done=false,effect=null,lastDrag=null,released=null,ready=false,frame=0,deadline=0;
  const cleanup=()=>{oldBuffer.remove();buffer.remove();anchor.remove();for(const u of owned)URL.revokeObjectURL(u);owned.clear();};
  const finish=commit=>{
   if(done)return;done=true;clearTimeout(deadline);cancelAnimationFrame(frame);turning=null;foldLoading=false;stage.dataset.turning='false';
   if(commit&&ready&&!dead&&token===generation){p.index=index;zoom=1;clear();stageBody.append(...buffer.children);display();save();}
   cleanup();
  };
  // PageFlip's portrait flipPrev/Next shortcut can settle immediately
  // without a visible curl. Drive the very same fold controller from a
  // physical corner before releasing it, even for a toolbar arrow or a
  // fast swipe that released before its adjacent bitmap was ready.
  const animateCommit=()=>{
   const edge=physical>0?rect.right-3:rect.left+3,y=rect.top+Math.max(8,rect.height*.22),start=performance.now(),delta=-physical*rect.width*.35;
   const tick=now=>{if(done||!effect)return;const t=Math.max(.08,Math.min(1,(now-start)/165));const x=edge+delta*t;effect.drag(edge,y,x,y);if(t<1)frame=requestAnimationFrame(tick);else effect.release(x,y,true);};
   frame=requestAnimationFrame(tick);
  };
  const proxy={
   drag(x0,y0,x,y){if(done||released)return;const edge=physical>0?rect.right-3:rect.left+3;lastDrag=[edge,y0,edge+x-x0,y];effect?.drag(...lastDrag);},
   release(x,y,commit){if(done||released)return;released={x,y,commit};if(!effect&&!commit){finish(false);return;}if(effect){if(commit&&!lastDrag)animateCommit();else effect.release(x,y,commit);}},
   cancel(){if(effect)effect.cancel();else finish(false);}
  };
  turning=proxy;foldLoading=true;stage.dataset.turning='true';
  // Any failed/slow adjacency must restore navigation, never leave a frozen reader.
  const safeFallback=()=>{if(done)return;const commit=released?.commit;finish(false);foldLoading=false;if(commit&&!dead&&token===generation){emitSound('reader:page');p.index=index;zoom=1;save();render();}};
  deadline=setTimeout(safeFallback,7000);
  (async()=>{
   try{for(const i of indicesAt(index)){if(done||dead||token!==generation)return;if(!await draw(i,buffer,token))throw Error('Página adyacente no disponible.');}
    if(done||dead||token!==generation)return;
    for(const i of indicesAt(p.index)){if(done||dead||token!==generation)return;if(!await draw(i,oldBuffer,token,rect))throw Error('Página actual no disponible.');}
    if(done||dead||token!==generation)return;
    const old=await bitmap(oldBuffer,owned,rect);if(done||dead){cleanup();return;}
    const next=await bitmap(buffer,owned,rect);if(done||dead||token!==generation){cleanup();return;}ready=true;clearTimeout(deadline);
    effect=makePageTurn(stage,anchor,old,next,physical,commit=>finish(Boolean(commit&&released?.commit)));
    if(!effect){if(released?.commit)emitSound('reader:page');finish(Boolean(released?.commit));return;}
    if(lastDrag&&!released)effect.drag(...lastDrag);
    if(released){if(released.commit)animateCommit();else effect.release(released.x,released.y,false);}
   }catch{if(!done)safeFallback();else cleanup();}finally{if(!turning||turning===proxy)foldLoading=false;}
  })();
  return proxy;
 }
 function step(dir){if(preparing||reopening||rendering||turning||foldLoading)return;if(panel>=0&&panel+dir>=0&&panel+dir<(detected.length||4)){panel+=dir;render();return;}const index=targetIndex(dir);if(index===p.index)return;if(panel<0){const fold=startPdfCurl(dir);if(fold){fold.release(0,0,true);return;}}if(panel>=0)panel=dir>0?0:3;emitSound('reader:page');p.index=index;zoom=1;save();render();}
 const pointers=new Map();let gesture=null,multiTouch=false;
 stageBody.addEventListener('pointerdown',e=>{
  if(preparing||reopening||rendering||(foldLoading&&!turning))return;
  if(turning&&!gesture)return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pointers.size===1){gesture={id:e.pointerId,x:e.clientX,y:e.clientY,drag:false};multiTouch=false;}
  if(pointers.size===2){multiTouch=true;turning?.cancel();gesture=null;if(p.mode!=='vertical'){const v=[...pointers.values()];pinch={distance:Math.hypot(v[0].x-v[1].x,v[0].y-v[1].y),zoom};}}
 });
 stageBody.addEventListener('pointermove',e=>{
  if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pinch&&pointers.size===2){const v=[...pointers.values()],distance=Math.hypot(v[0].x-v[1].x,v[0].y-v[1].y);zoom=Math.max(1,Math.min(4,pinch.zoom*distance/Math.max(1,pinch.distance)));for(const w of stageBody.querySelectorAll('.cr2-page')){w.dataset.zoom=String(zoom>1);w.style.setProperty('--scale',String(zoom));}return;}
  if(multiTouch||!gesture||gesture.id!==e.pointerId)return;
  const dx=e.clientX-gesture.x,dy=e.clientY-gesture.y;
  if(!gesture.drag&&Math.abs(dx)>16&&Math.abs(dx)>Math.abs(dy)*1.5){const dir=(dx<0?1:-1)*(p.mode==='rtl'?-1:1),fold=startPdfCurl(dir);if(fold){gesture.drag=true;gesture.physical=dx<0?1:-1;gesture.fold=fold;try{stageBody.setPointerCapture(e.pointerId);}catch{}}}
  if(gesture.drag){if(e.cancelable)e.preventDefault();gesture.fold.drag(gesture.x,gesture.y,e.clientX,e.clientY);}
 });
 stageBody.addEventListener('pointercancel',e=>{pointers.delete(e.pointerId);if(gesture?.id===e.pointerId){gesture.fold?.cancel();gesture=null;}if(!pointers.size){pinch=null;multiTouch=false;}});
 stageBody.addEventListener('pointerup',e=>{
  pointers.delete(e.pointerId);if(multiTouch||pinch){if(!pointers.size){pinch=null;multiTouch=false;}gesture=null;return;}if(!gesture||gesture.id!==e.pointerId)return;const g=gesture;gesture=null;const dx=e.clientX-g.x,dy=e.clientY-g.y;
  if(g.drag){g.fold.release(e.clientX,e.clientY,Math.abs(dx)>stageBody.clientWidth*.42&&g.physical===(dx<0?1:-1));return;}
  const threshold=pdfMode&&panel<0?stageBody.clientWidth*.42:45;
  if(Math.abs(dx)>threshold&&Math.abs(dx)>Math.abs(dy)&&p.mode!=='vertical'&&zoom===1)step((dx<0?1:-1)*(p.mode==='rtl'?-1:1));else if(Math.abs(dx)<10&&Math.abs(dy)<10){chrome=!chrome;stage.dataset.chrome=String(chrome);}
 });
 let scrollTimer=0,ignoreScrollUntil=0;stageBody.addEventListener('scroll',()=>{if(p.mode!=='vertical'||rendering||turning||performance.now()<ignoreScrollUntil)return;clearTimeout(scrollTimer);const token=generation;scrollTimer=setTimeout(()=>{if(dead||rendering||turning||token!==generation)return;const items=[...stageBody.querySelectorAll('.cr2-page')],middle=stageBody.getBoundingClientRect().top+stageBody.clientHeight*.4;const distance=n=>{const r=n.getBoundingClientRect();return middle<r.top?r.top-middle:middle>=r.bottom?middle-r.bottom:0;};const near=items.reduce((best,n)=>!best||distance(n)<distance(best)?n:best,null);if(near){const i=Number(near.dataset.index);if(i!==p.index){p.index=i;save();status.textContent='Página '+(i+1)+' / '+max();scrub.value=i;if(i>=Number(items.at(-1)?.dataset.index)-1&&i<max()-1)render();}}},180);});
 (async()=>{try{if(book.comicKey)pages=await getComic(book.comicKey)||[];else if(book.pdfKey){pdfFile=await getStoredPdf(book.pdfKey);if(!pdfFile)throw Error();await openVisualPdf();if(dead)return;try{updateAudio(await getPdfPreparation(book.pdfKey));}catch{updateAudio(null);}if(showAudioHint&&preparation?.status==='ready'&&!needsLocalOcrUpgrade(preparation)){onPrepared?.(preparation,p.index+1);return;}if(showAudioHint&&preparation?.status==='no-text')showPrepMessage('El OCR local no detectó texto narrable. Consulta el PDF original.');else if(needsLocalOcrUpgrade(preparation))showPrepMessage('Toca los auriculares grises para completar las páginas escaneadas con OCR local.');else if(showAudioHint||(!hintSeen('pdf-audio-prepare')&&!preparation))showPrepMessage('✦ Toca los auriculares grises para preparar el audiolibro localmente, incluso PDFs escaneados.');}if(dead){task?.destroy();return;}if(!max())throw Error();await render();}catch{if(!dead)status.textContent=pdfMode?'No se pudo abrir el PDF original.':'No se pudo abrir el archivo gráfico.';}})();
 return {destroy(){dead=true;generation++;turning?.cancel();prepareController?.abort();clearTimeout(scrollTimer);clearTimeout(prepMessageTimer);clear();if(pdfOpened)pdfOpened.dispose();else task?.destroy();stage.remove();}};
}
