import {panelsForImage} from './comic-panels.mjs';
const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;};

// Canvas/image renderer owns generation and ephemeral URLs. Document loading and
// page semantics are supplied by ports, never direct storage or native bridge.
export function createGraphicReaderSurface({stage,stageBody,status,direction,spread,guide,scrub,readerSession,max,getDocument,getPages,getPage=null,isLazy=()=>false,getChrome,isDead,isPreparing,canRender,beforeRender,onScrollAdjustment}){
 const p=readerSession.view,indicesAt=readerSession.indicesAt,urls=new Set();
 let generation=0,rendering=false,detected=[],pageController=null;
 const isCurrent=token=>!isDead()&&token===generation;
 const clear=()=>{for(const u of urls)URL.revokeObjectURL(u);urls.clear();stageBody.replaceChildren();};
 function pageWrap(i,container){
  const wrap=el('div','cr2-page');wrap.dataset.index=String(i);container.append(wrap);return wrap;
 }
 function pdfViewport(source,foldRect){
  const base=source.getViewport({scale:1});
  const width=foldRect?Math.min(1200,foldRect.width*2):1400;
  const height=foldRect?Math.min(1600,foldRect.height*2):2200;
  return source.getViewport({scale:Math.min(2.8,width/base.width,height/base.height)});
 }
 async function drawPdf(doc,i,container,wrap,token,foldRect){
  const source=await doc.getPage(i+1);
  if(!isCurrent(token)){source.cleanup();return false;}
  const v=pdfViewport(source,foldRect),canvas=el('canvas');
  canvas.width=Math.ceil(v.width);canvas.height=Math.ceil(v.height);
  if(container!==stageBody)canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  canvas.setAttribute('aria-label','Página '+(i+1));wrap.append(canvas);
  try{await source.render({canvas,viewport:v}).promise;return true;}
  catch(error){if(isCurrent(token)&&!isPreparing()&&container===stageBody)status.textContent='No se pudo mostrar esta página.';wrap.remove();return false;}
  finally{source.cleanup();}
 }
 async function drawImage(i,wrap,token){
  const info=getPage?await getPage(i,{signal:pageController?.signal}):getPages()[i];
  if(!isCurrent(token))return false;
  const url=URL.createObjectURL(info.blob);urls.add(url);
  const image=el('img');image.src=url;image.alt='Página '+(i+1);image.width=info.width;image.height=info.height;image.draggable=false;wrap.append(image);return true;
 }
 function fallbackRegion(){
  return {x:p.mode==='rtl'?(p.panel%2===0?.5:0):(p.panel%2)*.5,y:p.panel<2?0:.5,w:.5,h:.5};
 }
 function cropPanel(visual,region,wrap,i){
  const width=visual.naturalWidth||visual.width,height=visual.naturalHeight||visual.height;
  const sx=Math.floor(region.x*width),sy=Math.floor(region.y*height),sw=Math.max(1,Math.floor(region.w*width)),sh=Math.max(1,Math.floor(region.h*height));
  const crop=el('canvas');crop.width=sw;crop.height=sh;crop.getContext('2d').drawImage(visual,sx,sy,sw,sh,0,0,sw,sh);crop.setAttribute('aria-label','Viñeta ampliada de página '+(i+1));wrap.replaceChildren(crop);
 }
 async function drawPanel(wrap,i,token){
  const visual=wrap.querySelector('img,canvas');if(visual?.tagName==='IMG')try{await visual.decode();}catch{}
  if(!isCurrent(token))return;
  detected=visual?panelsForImage(visual,p.mode==='rtl'):[];
  const count=detected.length||4;readerSession.setPanel(Math.min(p.panel,count-1));
  const region=detected[p.panel]||fallbackRegion();
  if(visual&&isCurrent(token))cropPanel(visual,region,wrap,i);
  wrap.dataset.panel='crop';status.textContent='Página '+(p.index+1)+' / '+max()+' · '+(detected.length?'Viñeta ':'Cuadrante ')+(p.panel+1)+' / '+count;
 }
 async function draw(i,container,token,foldRect=null){
  if(i<0||i>=max())return false;
  const wrap=pageWrap(i,container),doc=getDocument();
  if(doc){if(!await drawPdf(doc,i,container,wrap,token,foldRect))return false;}
  else {try{if(!await drawImage(i,wrap,token))return false;}catch{wrap.remove();if(isCurrent(token))status.textContent="No se pudo mostrar esta página.";return false;}}
  if(!isCurrent(token))return false;
  if(p.panel>=0)await drawPanel(wrap,i,token);
  else if(p.zoom>1){wrap.style.setProperty('--scale',String(p.zoom));wrap.dataset.zoom='true';}
  return isCurrent(token);
 }
 function display(){
  stage.dataset.mode=p.mode;stage.dataset.double=String(p.double&&p.mode!=='vertical'&&p.panel<0);stage.dataset.chrome=String(getChrome());
  const directionLabel=direction.querySelector?.('.rv2-icon-face')||direction;directionLabel.textContent=p.mode==='vertical'?'↕':p.mode.toUpperCase();spread.setAttribute('aria-pressed',String(p.double));guide.setAttribute('aria-pressed',String(p.panel>=0));stage.style.filter='brightness('+p.brightness+')';
  readerSession.clampIndex();status.textContent=max()?('Página '+(p.index+1)+' / '+max()+(p.panel>=0?' · Cuadrante '+(p.panel+1)+' / 4':'')):'Sin páginas';scrub.max=String(Math.max(0,max()-1));scrub.value=p.index;
 }
 async function render(){
  if(!canRender())return;beforeRender();pageController?.abort();pageController=new AbortController();const token=++generation;rendering=true;stage.dataset.rendering='true';clear();display();
  try{
   if(p.mode==='vertical'){
    const start=Math.max(0,p.index-1),end=Math.min(max()-1,p.index+(isLazy()?1:3));
    for(let i=start;i<=end;i++){if(!isCurrent(token))return;await draw(i,stageBody,token);}
    const current=stageBody.querySelector('[data-index="'+p.index+'"]');if(current){onScrollAdjustment(performance.now()+160);stageBody.scrollTop+=current.getBoundingClientRect().top-stageBody.getBoundingClientRect().top;}
   }else for(const i of indicesAt(p.index))if(isCurrent(token))await draw(i,stageBody,token);
  }finally{if(token===generation){rendering=false;stage.dataset.rendering='false';}}
 }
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
 return Object.freeze({clear,draw,display,render,visualBounds,bitmap,isCurrent,token:()=>generation,invalidate:()=>{generation++;pageController?.abort();},isRendering:()=>rendering,panelCount:()=>detected.length||4});
}
