// Only a current source-page document and one prefetched neighbor are held.
import {getPreparedPdfPage,nearestNarrablePage,searchPreparedPdf} from './pdf-audio.mjs';
import {mountReaderV2,readAnchor} from './reader-v2.mjs';
import {visibleBlocks} from './reader-document.mjs';
export function mountPreparedPdfReader(target,book,meta,{page=1,audio=false,onClose=()=>{},onOriginal=()=>{},onProgress=()=>{}}={}){
 const wrap=document.createElement('div');wrap.className='pdf-prepared-wrap';target.append(wrap);
 let reader=null,dead=false,epoch=0,currentPage=nearestNarrablePage(meta,page),pending=null;
 async function show(number,{anchor=null,audio=false,autoplay=false,direction=0}={}){
  if(dead||!number)return;const token=++epoch;reader?.destroy();reader=null;
  const load=document.createElement('p');load.className='readerfoot';load.textContent='Abriendo el texto preparado…';wrap.replaceChildren(load);
  const task=pending?.page===number?pending.promise:getPreparedPdfPage(book.pdfKey,number);pending=null;
  try{
   const part=await task;if(dead||token!==epoch)return;
   if(!part||!visibleBlocks(part).length)throw Error('Página no disponible.');
   part.language=meta.language||part.language||'';currentPage=number;
   const first=visibleBlocks(part)[0],last=visibleBlocks(part).at(-1),saved=readAnchor(book);
   const initial=anchor&&part.blocks.some(b=>b.id===anchor.block)?anchor:direction===-1?{block:last.id,offset:0}:!direction&&saved&&part.blocks.some(b=>b.id===saved.block)?saved:{block:first.id,offset:0};
   wrap.replaceChildren();onProgress(number,meta.total);
   reader=mountReaderV2(wrap,book,part,{audio,autoplay,initialAnchor:initial,sourceMeta:{page:number,total:meta.total,emptyPages:meta.emptyPages,language:meta.language},
     onClose,onPdf:()=>onOriginal(currentPage),onAnchor:()=>onProgress(currentPage,meta.total),
     onBoundary:(dir,opts)=>{const next=nearestNarrablePage(meta,currentPage,dir);if(next){show(next,{...opts,direction:dir});return true;}return false;},
     onJumpSource:(page,opts)=>{const next=nearestNarrablePage(meta,page);if(next)show(next,opts);},
     onSearch:(query,opts)=>searchPreparedPdf(book.pdfKey,meta,query,opts)
   });
   const next=nearestNarrablePage(meta,currentPage,1);if(next){const promise=getPreparedPdfPage(book.pdfKey,next);promise.catch(()=>{});pending={page:next,promise};}
  }catch(error){if(dead||token!==epoch)return;load.textContent=error.message||'No se pudo abrir el texto preparado.';const back=document.createElement('button');back.textContent='Volver al PDF original';back.onclick=()=>onOriginal(number);wrap.append(back);}
 }
 show(currentPage,{audio});
 return {destroy(){dead=true;epoch++;reader?.destroy();pending=null;wrap.remove();},snapshot(){return {page:currentPage,...reader?.snapshot()};}};
}
