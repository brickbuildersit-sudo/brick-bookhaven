// R40: one explicitly-owned local Tesseract 6 worker. The pinned worker
// protocol is the same load/initialize/recognize protocol as createWorker;
// direct ownership permits immediate termination even during model startup.
const VENDOR=new URL('./vendor/ocr/',import.meta.url);
const MAX_PIXELS=3_800_000,MAX_EDGE=2600,MAX_CHARS=100_000,MAX_WORDS=60_000;
const OCR_TIMEOUT=90_000;
let owner=null;
const aborted=()=>Object.assign(Error('Preparación pausada. Puedes continuar desde la última página guardada.'),{code:'CANCELLED'});
const check=signal=>{if(signal?.aborted)throw aborted();};
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
function canvasOf(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
function release(c){if(c){c.width=0;c.height=0;}}
export function rasterDimensions(width,height){
 if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)throw Error('La página no tiene dimensiones válidas.');
 const s=Math.min(3,MAX_EDGE/width,MAX_EDGE/height,Math.sqrt(MAX_PIXELS/(width*height)));
 return {scale:s,width:Math.max(1,Math.floor(width*s)),height:Math.max(1,Math.floor(height*s))};
}
// Only landscape pages with a clear, low-ink central gutter are split.
// Compare dark-pixel occupancy against both halves; do not split photographs
// or a single continuous column on aspect ratio alone.
export function gutterFraction(width,height,rgba){
 if(width/height<1.12||width<32||height<32)return null;
 const col=new Array(width).fill(0),y0=Math.floor(height*.08),y1=Math.ceil(height*.92);
 for(let x=0;x<width;x++)for(let y=y0;y<y1;y++){const k=(y*width+x)*4;const v=(rgba[k]*.299+rgba[k+1]*.587+rgba[k+2]*.114);if(v<193)col[x]++;}
 const mean=(a,b)=>{const start=Math.max(0,Math.floor(a*width)),end=Math.min(width,Math.ceil(b*width));return col.slice(start,end).reduce((s,x)=>s+x,0)/Math.max(1,end-start)/(y1-y0);};
 const left=mean(.12,.43),right=mean(.57,.88);if(Math.min(left,right)<.009)return null;
 let best=null,least=Infinity;const radius=Math.max(1,Math.floor(width*.012));
 for(let x=Math.ceil(width*.44);x<=Math.floor(width*.56);x++){const band=col.slice(x-radius,x+radius+1).reduce((s,n)=>s+n,0)/(2*radius+1)/(y1-y0);if(band<least){least=band;best=x;}}
 return best!==null&&least<Math.min(left,right)*.30&&least<.025?best/width:null;
}
function analyzeRaster(canvas){
 const s=canvasOf(128,Math.max(32,Math.round(128*canvas.height/canvas.width))),ctx=s.getContext('2d',{willReadFrequently:true});ctx.drawImage(canvas,0,0,s.width,s.height);
 const pixels=ctx.getImageData(0,0,s.width,s.height).data;
 let min=255,max=0;for(let i=0;i<pixels.length;i+=4){const v=pixels[i]*.299+pixels[i+1]*.587+pixels[i+2]*.114;min=Math.min(min,v);max=Math.max(max,v);}
 const blank=max-min<18;const gutter=blank?null:gutterFraction(s.width,s.height,pixels);release(s);return {blank,gutter};
}
function pngBytes(canvas){
 // Avoid deferred Canvas.toBlob (known mobile idle/readback stall). Only a
 // bounded CPU raster is encoded; no file is transmitted or retained.
 let url=canvas.toDataURL('image/png');if(url.length>18_000_000)url=canvas.toDataURL('image/jpeg',.96);
 if(url.length>18_000_000||!url.includes(','))throw Error('La imagen OCR supera el límite seguro de memoria.');
 const raw=atob(url.slice(url.indexOf(',')+1)),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return bytes;
}
// Tesseract TSV words retain engine reading order, bounding boxes and
// confidence. No symbol tree or giant HTML/JSON geometry allocation.
function appendWord(groups,fields,text){
  const [left,top,width,height,conf]=fields.slice(6,11).map(Number);if(![left,top,width,height].every(Number.isFinite)||height<=0||width<=0)return;
  const key=fields.slice(1,5).join(':');let g=groups.get(key);
  if(!g){g={parts:[],top,bottom:top+height,left,right:left+width,confidence:0,count:0,paragraph:fields.slice(1,4).join(':')};groups.set(key,g);}
  g.parts.push(text);g.top=Math.min(g.top,top);g.bottom=Math.max(g.bottom,top+height);g.left=Math.min(g.left,left);g.right=Math.max(g.right,left+width);if(Number.isFinite(conf)&&conf>=0){g.confidence+=conf;g.count++;}
}
export function linesFromTsv(tsv,{rasterHeight,pageHeight,region=0,offsetY=0}={}){
 const groups=new Map();let words=0,chars=0;
 for(const row of String(tsv||'').split(/\r?\n/)){
  const fields=row.split('\t');if(fields[0]!=='5'||fields.length<12)continue;
  const text=fields.slice(11).join('\t').trim();if(!text)continue;
  if(++words>MAX_WORDS||(chars+=text.length)>MAX_CHARS)throw Error('La página OCR supera el límite seguro de texto.');
  appendWord(groups,fields,text);
 }
 const scale=pageHeight/Math.max(1,rasterHeight);
 return [...groups.values()].map(g=>({text:g.parts.join(' '),y:clamp(pageHeight-(offsetY+(g.top+g.bottom)*.5)*scale,0,pageHeight),size:Math.max(1,(g.bottom-g.top)*scale),region,paragraphGroup:region+':'+g.paragraph,confidence:g.count?g.confidence/g.count:null})).filter(l=>/[\p{L}\p{N}]/u.test(l.text));
}
// Recover a small isolated printed folio that AUTO segmentation sometimes
// drops. Use a tight CPU crop only when the margin contains compact ink;
// recognize actual pixels without a numeric whitelist or guessed page value.
function folioCrop(raster,area,bottom=true){
 const h=Math.max(1,Math.floor(raster.height*.085)),y=bottom?raster.height-h:0;
 const strip=canvasOf(area.w,h),sc=strip.getContext('2d',{willReadFrequently:true});
 sc.drawImage(raster,area.x,y,area.w,h,0,0,strip.width,strip.height);
 let x0=strip.width,x1=-1,y0=strip.height,y1=-1,count=0;
 const pixels=sc.getImageData(0,0,strip.width,strip.height).data;
 for(let yy=0;yy<h;yy++)for(let xx=0;xx<strip.width;xx++){const k=(yy*strip.width+xx)*4;if(pixels[k]*.299+pixels[k+1]*.587+pixels[k+2]*.114<130){count++;x0=Math.min(x0,xx);x1=Math.max(x1,xx);y0=Math.min(y0,yy);y1=Math.max(y1,yy);}}
 const w=x1-x0+1,hh=y1-y0+1;
 if(count<8||w<2||hh<3||w/hh>8||w>strip.width*.30||hh>h*.85){release(strip);return null;}
 const pad=Math.max(5,Math.round(hh*.35)),left=Math.max(0,x0-pad),top=Math.max(0,y0-pad),right=Math.min(strip.width,x1+pad+1),end=Math.min(h,y1+pad+1);
 const c=canvasOf(right-left,end-top);c.getContext('2d',{willReadFrequently:true}).drawImage(strip,left,top,c.width,c.height,0,0,c.width,c.height);release(strip);return {canvas:c,offsetY:y+top};
}
function rasterRegions(raster,analysis){
 const split=analysis.gutter===null?null:Math.round(raster.width*analysis.gutter);
 return {split,regions:split?[{x:0,w:split},{x:split,w:raster.width-split}]:[{x:0,w:raster.width}]};
}
export function createPdfOcrSession({signal,onStage=()=>{}}={}){
 let worker=null,pending=null,sequence=0,closed=false,started=false,currentPage=0;
 const terminate=(error)=>{if(pending){const p=pending;pending=null;clearTimeout(p.timer);p.reject(error||Error('Reconocimiento OCR detenido.'));}if(worker){worker.terminate();worker=null;}if(owner===session)owner=null;};
 const onAbort=()=>terminate(aborted());
 signal?.addEventListener('abort',onAbort,{once:true});
 function job(action,payload,transfer=[]){
  check(signal);if(closed||!worker)throw Error('El motor OCR local no está disponible.');
  if(pending)throw Error('El OCR ya procesa una página.');
  const jobId='bookhaven-ocr-'+(++sequence);
  return new Promise((resolve,reject)=>{const timer=setTimeout(()=>terminate(Error('El OCR tardó demasiado. Puedes continuar desde la última página guardada.')),OCR_TIMEOUT);pending={jobId,resolve,reject,timer};try{worker.postMessage({workerId:'bookhaven-ocr',jobId,action,payload},transfer);}catch(error){terminate(error);}});
 }
 async function initialize(){
  check(signal);if(started&&worker)return;if(owner&&owner!==session)throw Error('Ya hay una preparación OCR activa. Pausa la otra antes de continuar.');
  owner=session;
  try{
   worker=new Worker(new URL('worker.min.js',VENDOR));
   worker.onmessage=({data:m})=>{if(!pending||m?.jobId!==pending.jobId)return;
    if(m.status==='progress'){onStage({page:currentPage,progress:Number(m.data?.progress)||0,stage:m.data?.status==='recognizing text'?'recognizing':'loading'});return;}
    const p=pending;pending=null;clearTimeout(p.timer);if(m.status==='resolve')p.resolve(m.data);else p.reject(Error('Falló el reconocimiento OCR local. Puedes reintentar.'));
   };
   worker.onerror=e=>{e.preventDefault?.();terminate(Error('No se pudo cargar el motor OCR local.'));};
   await job('load',{options:{lstmOnly:true,corePath:VENDOR.href,logging:false}});
   await job('loadLanguage',{langs:['spa','eng'],options:{langPath:new URL('models/',VENDOR).href,cacheMethod:'none',gzip:true,lstmOnly:true}});
   await job('initialize',{langs:['spa','eng'],oem:1,config:{}});
   await job('setParameters',{params:{tessedit_pageseg_mode:'3',preserve_interword_spaces:'0'}});
   started=true;
  }catch(error){terminate(error);throw error;}
 }
 async function addMissingFolio(found,raster,area,base,r){
    if(!found.some(l=>/^\d{1,5}$/.test(l.text)&&(l.y<base.height*.085||l.y>base.height*.92))){
     for(const bottom of [true,false]){
      check(signal);const extra=folioCrop(raster,area,bottom);if(!extra)continue;
      let folioBytes;try{folioBytes=pngBytes(extra.canvas);}finally{release(extra.canvas);}
      const answer=await job('recognize',{image:folioBytes,options:{tessedit_pageseg_mode:'8'},output:{text:false,tsv:true}},[folioBytes.buffer]);check(signal);
      const recognized=linesFromTsv(answer?.tsv,{rasterHeight:raster.height,pageHeight:base.height,region:r,offsetY:extra.offsetY}).filter(l=>/^\d{1,5}$/.test(l.text)&&l.confidence>=55&&(l.y<base.height*.085||l.y>base.height*.92));
      if(recognized.length===1){if(bottom)found.push(recognized[0]);else found.unshift(recognized[0]);break;}
     }
    }
 }
 async function recognize(page,number){
  check(signal);currentPage=number;const base=page.getViewport({scale:1}),size=rasterDimensions(base.width,base.height),viewport=page.getViewport({scale:size.scale});
  const raster=canvasOf(size.width,size.height);let crop=null,renderTask=null;
  const cancelRender=()=>{try{renderTask?.cancel()}catch{}};
  signal?.addEventListener('abort',cancelRender,{once:true});
  try{
   onStage({page:number,stage:'rasterizing',progress:0});
   const ctx=raster.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,raster.width,raster.height);
   renderTask=page.render({canvas:raster,canvasContext:ctx,viewport,background:'#fff'});
   await renderTask.promise;check(signal);
   const analysis=analyzeRaster(raster);
   if(analysis.blank)return {lines:[],attempted:true,blank:true,regions:0,confidence:null};
   await initialize();check(signal);
   const {split,regions}=rasterRegions(raster,analysis);
   const lines=[];const confidence=[];
   for(let r=0;r<regions.length;r++){
    check(signal);const area=regions[r];let input=raster;
    if(split){crop=canvasOf(area.w,raster.height);crop.getContext('2d',{willReadFrequently:true}).drawImage(raster,area.x,0,area.w,raster.height,0,0,area.w,raster.height);input=crop;}
    onStage({page:number,stage:'recognizing',progress:0,region:r+1,regions:regions.length});
    const bytes=pngBytes(input);release(crop);crop=null;check(signal);
    const result=await job('recognize',{image:bytes,options:{},output:{text:false,tsv:true}},[bytes.buffer]);check(signal);
    const found=linesFromTsv(result?.tsv,{rasterHeight:raster.height,pageHeight:base.height,region:r});
    // An isolated folio is frequently omitted by automatic page segmentation.
    // Try at most one compact bottom/top margin crop per region, conservatively.
    await addMissingFolio(found,raster,area,base,r);
    lines.push(...found);
    if(found.length&&Number.isFinite(result?.confidence))confidence.push(result.confidence);
   }
   return {lines,attempted:true,blank:false,regions:regions.length,confidence:confidence.length?Math.round(confidence.reduce((a,b)=>a+b,0)/confidence.length):null};
  }catch(error){if(signal?.aborted)throw aborted();throw error;}finally{signal?.removeEventListener('abort',cancelRender);release(crop);release(raster);}
 }
 const session={recognize,close(){closed=true;signal?.removeEventListener('abort',onAbort);terminate();}};
 return session;
}
