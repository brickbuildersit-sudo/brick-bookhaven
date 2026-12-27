import {renderPdfCovers} from './book-covers.mjs';
export const DRIVE_PREVIEW_LIMIT = 64 * 1024 * 1024;
const CACHE_BYTES=12*1024*1024, CACHE_ENTRIES=200, DEADLINE_MS=110000;
const route=/^\/__native_drive\/[a-f0-9]{32}$/, idRule=/^[a-z0-9][a-z0-9-]{0,47}$/;
export async function readDrivePreview(url,transport,signal,limit=DRIVE_PREVIEW_LIMIT){
  if(typeof url!=='string'||!route.test(url))throw Error('Invalid preview path');
  const res=await transport(url,{signal,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
  const hint=Number(res.headers.get('content-length')||0);
  if(!res.ok||!/^application\/pdf(?:;|$)/i.test(res.headers.get('content-type')||'')||hint>limit||!res.body)throw Error('Invalid preview response');
  const reader=res.body.getReader(),chunks=[];let size=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;
      if(size>limit){await reader.cancel();throw Error('Preview too large');}
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  if(!size)throw Error('Empty preview');
  return new Blob(chunks,{type:'application/pdf'});
}
export function createDriveCoverPreview({host=window,canRun=()=>true}={}){
  const attempts=new Set(),manualAttempts=new Set(),ready=new Map(),watches=new Set(),pending=new Map();
  let connected=false,active=null,epoch=0,controller=null,timeout,cacheBytes=0;
  function cache(id,images){
    const cost=images.reduce((n,b)=>n+(b?.size||0),0);
    if(!cost)return false;
    while(ready.size>=CACHE_ENTRIES||cacheBytes+cost>CACHE_BYTES){
      const oldest=ready.keys().next().value;
      if(oldest===undefined)return false;
      cacheBytes-=ready.get(oldest).reduce((n,b)=>n+(b?.size||0),0);
      ready.delete(oldest);
    }
    ready.set(id,images);cacheBytes+=cost;return true;
  }
  function recall(id){
    const images=ready.get(id);
    if(images){ready.delete(id);ready.set(id,images);}
    return images;
  }
  function enqueueVisible(){
    for(const w of watches){
      if(!w.visible||!w.container.isConnected||w.container.firstChild||attempts.has(w.id))continue;
      if(ready.has(w.id)){paint(w,recall(w.id));continue;}
      if(active?.id===w.id){active.entries.add(w);continue;}
      if(!pending.has(w.id))pending.set(w.id,new Set());
      pending.get(w.id).add(w);
    }
  }
  function tick(){enqueueVisible();pump();}
  function arm(marker){
    timeout=setTimeout(()=>{
      if(marker!==active)return;
      try{host.BookhavenAndroid?.cancelOriginalPreview?.();}catch{}
      controller?.abort();finish(marker);
    },DEADLINE_MS);
  }
  function clear(){
    pause();connected=false;epoch++;
    for(const w of watches)w.observer?.disconnect();watches.clear();
    attempts.clear();manualAttempts.clear();ready.clear();pending.clear();cacheBytes=0;
  }
  function finish(marker){
    if(marker!==active)return;
    clearTimeout(timeout);if(!marker.succeeded)attempts.add(marker.id);active=null;controller=null;queueMicrotask(tick);
  }
  function pump(){
    if(!connected||active||!canRun()||typeof host.BookhavenAndroid?.previewOriginalPdf!=='function')return;
    for(const [id,entries] of pending){
      pending.delete(id);
      if(![...entries].some(w=>w.visible&&w.container.isConnected))continue;
      if(attempts.has(id)||ready.has(id))continue;
      active={id,epoch,entries};const marker=active;
      arm(marker);
      try{host.BookhavenAndroid.previewOriginalPdf(id);}catch{finish(marker);}
      return;
    }
  }
  function paint(w,matches){
    if(!w.container.isConnected)return;
    const blob=matches[w.rear?1:0];if(!blob)return;
    const img=document.createElement('img');img.className=w.rear?'book-cover-rear':'book-cover-front';img.alt=w.rear?'Última página del PDF':'Primera página del PDF';
    const url=URL.createObjectURL(blob),revoke=()=>URL.revokeObjectURL(url);
    img.onload=()=>{revoke();if(w.container.isConnected)w.container.hidden=false;};img.onerror=revoke;img.src=url;w.container.replaceChildren(img);
  }
  function isCurrent(marker){return marker===active&&marker.epoch===epoch;}
  async function renderRangePreview(d){
        if(typeof d.url!=='string'||!/^\/__native_drive_range\/[a-f0-9]{32}$/.test(d.url))throw Error('Invalid range path');
        return renderPdfCovers(null,[false,true],{signal:controller.signal,rangeSource:{
          length:d.size,fetch:async(start,end,signal)=>{
            const response=await host.fetch(d.url+'/'+start+'/'+end,{signal,credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
            if(!response.ok||!/^application\/octet-stream(?:;|$)/i.test(response.headers.get('content-type')||''))throw Error('PDF range unavailable');
            const bytes=new Uint8Array(await response.arrayBuffer());
            if(bytes.byteLength!==end-start)throw Error('PDF range truncated');
            return bytes;
          }
        }});
  }
  async function renderFullPreview(d,marker){
        const pdf=await readDrivePreview(d.url,host.fetch.bind(host),controller.signal);
        if(!isCurrent(marker))return null;
        return renderPdfCovers(pdf,[false,true],{signal:controller.signal});
  }
  function renderPreview(d,marker){return d.state==='rangeReady'?renderRangePreview(d):renderFullPreview(d,marker);}
  function matchingPreview(d){
    if(d?.state==='disconnected'){clear();return null;}
    if(d?.state==='connected'||d?.state==='catalog'){connected=true;queueMicrotask(tick);return null;}
    const marker=active;
    if(!marker||marker.id!==d?.id||marker.epoch!==epoch||!['rangeReady','previewReady','previewError'].includes(d.state))return null;
    return marker;
  }
  host.addEventListener('bh-original-library',async ({detail:d})=>{
    const marker=matchingPreview(d);if(!marker)return;
    if(d.state==='previewError')return finish(marker);
    controller=new AbortController();
    try{
      const images=await renderPreview(d,marker);
      if(images===null)return;
      if(!isCurrent(marker))return;
      marker.succeeded=cache(marker.id,images);
      const recipients=new Set(marker.entries);
      for(const w of watches)if(w.id===marker.id)recipients.add(w);
      for(const w of recipients)paint(w,images);
    }catch{/* catalog remains usable */}
    finally{if(d.state==='rangeReady'&&marker===active){try{host.BookhavenAndroid?.cancelOriginalPreview?.();}catch{}}finish(marker);}
  });
  function mount(parent,id,{rear=false}={}){
    if(!idRule.test(id)||typeof host.BookhavenAndroid?.previewOriginalPdf!=='function')return ()=>{};
    const container=document.createElement('span');container.className='book-covers';container.hidden=true;parent.append(container);
    const w={id,container,rear,observer:null,visible:false};watches.add(w);
    if(ready.has(id))queueMicrotask(()=>{const match=recall(id);if(match&&w.container.isConnected&&!w.container.firstChild)paint(w,match);});
    if(typeof IntersectionObserver==='function'){
      w.observer=new IntersectionObserver(e=>{
        w.visible=e.some(v=>v.isIntersecting);
        if(!w.visible)pending.get(id)?.delete(w);
        tick();
      },{rootMargin:'48px'});
      w.observer.observe(parent);
    }else{w.visible=true;queueMicrotask(tick);}
    return ()=>{
      w.observer?.disconnect();watches.delete(w);pending.get(id)?.delete(w);active?.entries.delete(w);container.remove();
      queueMicrotask(()=>{
        if(active&&!active.explicit&&![...watches].some(v=>v.id===active.id&&v.container.isConnected))pause();
        tick();
      });
    };
  }
  function pause(){
    if(!active)return;
    clearTimeout(timeout);controller?.abort();controller=null;active=null;
    try{host.BookhavenAndroid?.cancelOriginalPreview?.();}catch{}
  }
  function canRequestExplicit(parent,id){
    return !(!connected||!canRun()||typeof id!=='string'||!idRule.test(id)||!parent?.isConnected||
       typeof host.BookhavenAndroid?.previewOriginalPdfExplicit!=='function');
  }
  function appendExplicitViews(parent,id,rear,rearParent,existing){
    const container=document.createElement('span');container.className='book-covers';container.hidden=true;parent.append(container);
    const w={container,rear},marker=existing||{id,epoch,entries:new Set(),explicit:true};
    marker.entries.add(w);
    if(rearParent?.isConnected){
      const extra=document.createElement('span');extra.className='book-covers';extra.hidden=true;rearParent.append(extra);
      marker.entries.add({container:extra,rear:true});
    }
    return marker;
  }
  function requestExplicit(parent,id,{rear=false,rearParent=null}={}){
    if(!canRequestExplicit(parent,id))return false;
    if(ready.has(id)){mount(parent,id,{rear});if(rearParent)mount(rearParent,id,{rear:true});return true;}
    const existing=active?.id===id?active:null;
    if(!existing&&manualAttempts.has(id))return false;
    if(!existing)pause();
    const marker=appendExplicitViews(parent,id,rear,rearParent,existing);
    if(existing)return true;
    active=marker;manualAttempts.add(id);
    arm(marker);
    try{host.BookhavenAndroid.previewOriginalPdfExplicit(id);}catch{finish(marker);return false;}
    return true;
  }
  return {mount,clear,resume:tick,pause,requestExplicit,hasRear:id=>Boolean(ready.get(id)?.[1])};
}
