// Only a current source-page document and one prefetched neighbor are held.
import {preparedPagePorts as browserPreparedPagePorts} from './graphic-document-platform.mjs';
import {mountReaderV2,readAnchor} from './reader-v2.mjs';
import {visibleBlocks} from './reader-document.mjs';
import {createPreparedPageSession} from './prepared-page-session.mjs';
export function mountPreparedPdfReader(target,book,meta,{page=1,audio=false,onClose=()=>{},onOriginal=()=>{},onProgress=()=>{},preparedPagePorts=browserPreparedPagePorts,readerStorage}={}){
 const wrap=document.createElement('div');wrap.className='pdf-prepared-wrap';target.append(wrap);
 let reader=null,load=null;
 const source=createPreparedPageSession({total:meta.total,textPages:meta.textPages,language:meta.language,initialPage:page,
  getPage:number=>preparedPagePorts.getPage(book.pdfKey,number),getAnchor:()=>readerStorage?readerStorage.text(book)?.anchor??null:readAnchor(book),visibleBlocks,
  onBegin:()=>{reader?.destroy();reader=null;load=document.createElement('p');load.className='readerfoot';load.textContent='Abriendo el texto preparado.';wrap.replaceChildren(load);},
  onPage:({number,part,initial,hasText,audio,autoplay,chrome})=>{
   wrap.replaceChildren();onProgress(number,meta.total);
   reader=mountReaderV2(wrap,book,part,{audio,autoplay,readerStorage,initialChrome:chrome,initialAnchor:initial,sourceMeta:{page:number,total:meta.total,emptyPages:meta.emptyPages,language:meta.language,hasText},
     onClose,onPdf:()=>onOriginal(source.page),onAnchor:()=>onProgress(source.page,meta.total),
     getBoundaryPage:source.peekBoundary,onBoundary:source.move,
     onJumpSource:source.jump,
     onSearch:(query,opts)=>preparedPagePorts.search(book.pdfKey,meta,query,opts)
   });
  },onError:(error,number)=>{load.textContent=error.message||'No se pudo abrir el texto preparado.';const back=document.createElement('button');back.textContent='Volver al PDF original';back.onclick=()=>onOriginal(number);wrap.append(back);}
 });
 source.show(source.page,{audio});
 return {destroy(){source.destroy();reader?.destroy();void preparedPagePorts.close?.(book.pdfKey)?.catch(()=>{});wrap.remove();},snapshot(){return {page:source.page,...reader?.snapshot()};}};
}