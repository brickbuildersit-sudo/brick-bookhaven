// Fixed source-page selection and bounded prefetch. No DOM or storage access.
/** @typedef {{block:string,offset:number}} Anchor */
/** @typedef {{blocks:{id:string}[],language?:string,[key:string]:unknown}} SourcePart */
/** @typedef {{anchor?:Anchor|null,audio?:boolean,autoplay?:boolean,direction?:number,sourceDoc?:SourcePart|null,chrome?:boolean}} ShowOptions */
/** @param {{total:number,textPages:number[],language?:string,initialPage:number,getPage:(number:number)=>Promise<SourcePart|null>,getAnchor:()=>Anchor|null,visibleBlocks:(part:SourcePart)=>{id:string}[],onBegin:()=>void,onPage:(data:{number:number,part:SourcePart,initial:Anchor|null,hasText:boolean,audio:boolean,autoplay:boolean,chrome?:boolean})=>void,onError:(error:unknown,number:number)=>void}} options */
export function createPreparedPageSession({total,textPages,language,initialPage,getPage,getAnchor,visibleBlocks,onBegin,onPage,onError}){
 /** @param {number} n */
 const valid=n=>Math.max(1,Math.min(total,Math.trunc(Number(n))||1));
 let dead=false,epoch=0,current=valid(initialPage);
 /** @type {{page:number,promise:Promise<SourcePart|null>}|null} */ let pending=null;
 /** @param {number} number */
 function peek(number){
  if(dead||number<1||number>total)return Promise.resolve(null);
  if(pending?.page===number)return pending.promise;
  const previous=pending?.promise;
  const load=()=>dead?null:getPage(number);
  const promise=previous?previous.catch(()=>{}).then(load):Promise.resolve().then(load);
  promise.catch(()=>{});pending={page:number,promise};return promise;
 }
 /** @param {SourcePart} part @param {Anchor|null} anchor @param {number} direction */
 function anchorFor(part,anchor,direction){
  const saved=getAnchor(),first=visibleBlocks(part)[0];
  /** @param {Anchor|null} value */
  const contains=value=>value&&part.blocks.some(b=>b.id===value.block);
  if(contains(anchor))return anchor;
  if(!direction&&contains(saved))return saved;
  return first?{block:first.id,offset:0}:null;
 }
 /** @param {number} token */
 const active=token=>!dead&&token===epoch;
 /** @param {SourcePart} original @param {number} number @param {ShowOptions} options */
 function present(original,number,{anchor=null,audio=false,autoplay=false,direction=0,chrome}){
  const part={...original,language:language||original.language||''};current=number;
  const initial=anchorFor(part,anchor,direction),hasText=textPages.includes(number);
  onPage({number,part,initial,hasText,audio,autoplay,chrome});
  if(current<total)peek(current+1);
 }
 /** @param {number} number @param {ShowOptions} [options] */
 async function show(number,options={}){
  if(dead||!number)return false;
  const selection={...options};
  const token=++epoch;onBegin();
  const task=selection.sourceDoc?Promise.resolve(selection.sourceDoc):peek(number);pending=null;
  try{
   const original=await task;if(!active(token))return false;
   if(!original)throw Error('Página no disponible.');
   present(original,number,selection);
   return true;
  }catch(error){if(active(token))onError(error,number);return false;}
 }
 return Object.freeze({get page(){return current;},show,
  peekBoundary:(/** @type {number} */ direction)=>peek(current+direction),
  move:(/** @type {number} */ direction,/** @type {ShowOptions} */ opts)=>{const next=current+direction;if(dead||next<1||next>total)return false;void show(next,{...opts,direction});return true;},
  jump:(/** @type {number} */ number,/** @type {ShowOptions} */ opts)=>show(valid(number),opts),destroy:()=>{dead=true;epoch++;pending=null;}});
}