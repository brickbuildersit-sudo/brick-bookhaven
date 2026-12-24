// Only a current source-page document and one prefetched neighbor are held.
import {getPreparedPdfPage,searchPreparedPdf} from './pdf-audio.mjs';
import {mountReaderV2,readAnchor} from './reader-v2.mjs';
import {visibleBlocks} from './reader-document.mjs';
export function mountPreparedPdfReader(target,book,meta,{page=1,audio=false,onClose=()=>{},onOriginal=()=>{},onProgress=()=>{}}={}){
 const wrap=document.createElement('div');wrap.className='pdf-prepared-wrap';target.append(wrap);
 const valid=n=>Math.max(1,Math.min(meta.total,Math.trunc(Number(n))||1));
 let reader=null,dead=false,epoch=0,currentPage=valid(page),pending=null;
 function peek(number){
  if(number<1||number>meta.total)return Promise.resolve(null);
  if(pending?.page===number)return pending.promise;
  const previous=pending?.promise;const promise=previous?previous.catch(()=>{}).then(()=>getPreparedPdfPage(book.pdfKey,number)):getPreparedPdfPage(book.pdfKey,number);
  promise.catch(()=>{});pending={page:number,promise};return promise;
 }
 async function show(number,{anchor=null,audio=false,autoplay=false,direction=0,sourceDoc=null,chrome}={}){
  if(dead||!number)return;const token=++epoch;reader?.destroy();reader=null;
  const load=document.createElement('p');load.className='readerfoot';load.textContent='Abriendo el texto preparado…';wrap.replaceChildren(load);
  const task=sourceDoc?Promise.resolve(sourceDoc):peek(number);pending=null;
  try{
   const part=await task;if(dead||token!==epoch)return;
   if(!part)throw Error('Página no disponible.');
   part.language=meta.language||part.language||'';currentPage=number;
   const first=visibleBlocks(part)[0],saved=readAnchor(book),hasText=meta.textPages.includes(number);
   const initial=anchor&&part.blocks.some(b=>b.id===anchor.block)?anchor:!direction&&saved&&part.blocks.some(b=>b.id===saved.block)?saved:first?{block:first.id,offset:0}:null;
   wrap.replaceChildren();onProgress(number,meta.total);
   reader=mountReaderV2(wrap,book,part,{audio,autoplay,initialChrome:chrome,initialAnchor:initial,sourceMeta:{page:number,total:meta.total,emptyPages:meta.emptyPages,language:meta.language,hasText},
     onClose,onPdf:()=>onOriginal(currentPage),onAnchor:()=>onProgress(currentPage,meta.total),
     getBoundaryPage:dir=>peek(currentPage+dir),onBoundary:(dir,opts)=>{const next=currentPage+dir;if(next>=1&&next<=meta.total){show(next,{...opts,direction:dir});return true;}return false;},
     onJumpSource:(page,opts)=>{show(valid(page),opts);},
     onSearch:(query,opts)=>searchPreparedPdf(book.pdfKey,meta,query,opts)
   });
   const next=currentPage+1;if(next<=meta.total)peek(next);
  }catch(error){if(dead||token!==epoch)return;load.textContent=error.message||'No se pudo abrir el texto preparado.';const back=document.createElement('button');back.textContent='Volver al PDF original';back.onclick=()=>onOriginal(number);wrap.append(back);}
 }
 show(currentPage,{audio});
 return {destroy(){dead=true;epoch++;reader?.destroy();pending=null;wrap.remove();},snapshot(){return {page:currentPage,...reader?.snapshot()};}};
}
