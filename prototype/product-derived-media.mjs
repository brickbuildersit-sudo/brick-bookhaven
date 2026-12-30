import {hashProductBlob} from './product-sha256-stream.mjs';
const encoder=new TextEncoder(),MAX_PAGE=22*1024*1024,MAX_TOTAL=400*1024*1024,MAX_DESC=1024*1024;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const HIST=/^(?:[a-f0-9]{64}|sha256-chunks-v1:[1-9][0-9]{0,8}:[a-f0-9]{64})$/;
const MIME=['image/png','image/jpeg','image/webp'];
const req=(ok,message)=>{if(!ok)throw Error(message);};
const int=(v,max)=>Number.isSafeInteger(v)&&v>0&&v<=max;
export const DERIVED_V2='application/x-bh-legacy-v2';
function identity(book){
 req(UUID.test(book?.entryId)&&UUID.test(book?.incarnation)&&HIST.test(book?.contentHash)&&['cbz','cbr','epub','txt'].includes(book.format),'Identidad histórica no compatible.');
 return {entryId:book.entryId,incarnation:book.incarnation,format:book.format,historicalHash:book.contentHash};
}
function prefix(size){const bytes=new Uint8Array(8);bytes.set([66,72,76,50],0);new DataView(bytes.buffer).setUint32(4,size);return bytes;}
function finish(book,descriptor,assets,options){
 const metadata=encoder.encode(JSON.stringify({version:2,representation:'legacy-derived-v2',...identity(book),...descriptor}));
 req(metadata.length<=MAX_DESC,'Manifiesto histórico demasiado grande.');
 const blob=new Blob([prefix(metadata.length),metadata,...assets],{type:DERIVED_V2});
 return hashProductBlob(blob,options).then(sha=>({blob,sha,size:blob.size,kind:DERIVED_V2,manifest:descriptor}));
}
async function checkBitmap(blob,width,height){
 const bitmap=await createImageBitmap(blob);try{req(bitmap.width===width&&bitmap.height===height,'Dimensiones históricas inconsistentes.');}finally{bitmap.close();}
}
/** Historical decoded comic pages retained byte-for-byte, NOT a regenerated CBZ/CBR archive. */
function validatePackedPage({blob,width,height,name},names){
 req(blob instanceof Blob&&MIME.includes(blob.type)&&int(blob.size,MAX_PAGE)&&int(width,40_000_000)&&int(height,40_000_000)&&width*height<=40_000_000&&typeof name==='string'&&encoder.encode(name).length<512&&!names.has(name),'Página histórica incompatible.');
}
export async function packDerivedPages(book,pages,{signal,verifyImage=checkBitmap}={}){
 req(['cbz','cbr','epub'].includes(book.format)&&UUID.test(book.comicKey)&&Array.isArray(pages)&&pages.length>0&&pages.length<=1000,'Cómic histórico incompatible.');
 let total=0;const names=new Set(),descriptors=[],assets=[];
 for(const [i,page] of pages.entries()){
  if(signal?.aborted)throw signal.reason||Error('Cancelled');
  const {blob,width,height,name}=page;
  validatePackedPage(page,names);
  names.add(name);req(total<=MAX_TOTAL-blob.size,'Cómic histórico demasiado grande.');
  await verifyImage(blob,width,height);
  descriptors.push({ordinal:i+1,name,width,height,mime:blob.type,offset:total,size:blob.size,sha:await hashProductBlob(blob,{signal})});total+=blob.size;assets.push(blob);
 }
 return finish(book,{profile:'decoded-pages',legacyKey:book.comicKey,pages:descriptors},assets,{signal});
}
/** Historical semantic text and exact canonical structure, not a fabricated original EPUB/TXT. */
export async function packDerivedText(book,content,structure,{signal}={}){
 req(['epub','txt'].includes(book.format)&&UUID.test(book.textKey)&&typeof content==='string'&&content.length<=900000,'Texto histórico incompatible.');
 req(structure===null||structure&&typeof structure==='object'&&!Array.isArray(structure),'Estructura histórica inválida.');
 // Immutable encoded asset separate from small descriptor, bounded by existing product text limit.
 const bytes=encoder.encode(JSON.stringify({content,structure}));req(bytes.length<=8*1024*1024,'Estructura histórica demasiado grande.');
 const blob=new Blob([bytes]);return finish(book,{profile:'semantic-text',legacyKey:book.textKey,size:blob.size,sha:await hashProductBlob(blob,{signal})},[blob],{signal});
}

/** Exact immutable derived source reader, bounded windows and one page at a time.
 * Caller supplies typed derived lease; the original ZIP/RAR adapter is never used. */
function validateDerivedDescriptor(desc,book){req(desc.version===2&&desc.representation==='legacy-derived-v2'&&desc.entryId===(book.entryId??book.id)&&desc.incarnation===book.incarnation&&desc.format===book.format&&desc.historicalHash===book.contentHash,'Identidad histórica no confirmada.');}
function validateDerivedPages(desc,sourceSize,base){
 req(desc.profile==='decoded-pages'&&Array.isArray(desc.pages)&&desc.pages.length>0&&desc.pages.length<=1000,'Páginas históricas inválidas.');
 let end=0;const names=new Set();
 for(const [i,p] of desc.pages.entries()){req(p.ordinal===i+1&&p.offset===end&&int(p.size,MAX_PAGE)&&int(p.width,40_000_000)&&int(p.height,40_000_000)&&p.width*p.height<=40_000_000&&MIME.includes(p.mime)&&!names.has(p.name)&&/^[a-f0-9]{64}$/.test(p.sha),'Índice histórico inválido.');end+=p.size;names.add(p.name);}
 req(base+end===sourceSize&&end<=MAX_TOTAL,'Tamaño histórico inválido.');
}
async function openDerivedText(source,desc,base,bytes,signal){
 req(int(desc.size,8*1024*1024)&&base+desc.size===source.size,'Texto histórico inválido.');
 const raw=await bytes(base,desc.size,signal);req(await hashProductBlob(new Blob([raw]),{signal})===desc.sha,'Texto histórico alterado.');
 const result=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(raw));req(typeof result.content==='string'&&result.content.length<=900000&&Object.hasOwn(result,'structure'),'Texto histórico inválido.');
 return {profile:'semantic-text',content:result.content,structure:result.structure,close:()=>source.close()};
}
export async function openDerivedMedia(source,book,{signal}={}){
 const first=await source.read(0,8,{signal});req(first.length===8&&new DataView(first.buffer,first.byteOffset,8).getUint32(0)===0x42484c32,'Representación histórica inválida.');
 const n=new DataView(first.buffer,first.byteOffset,8).getUint32(4);req(int(n,MAX_DESC)&&n<=source.size-8,'Manifiesto histórico inválido.');
 async function bytes(offset,count,signal){req(int(count,MAX_PAGE)&&offset>=0&&offset<=source.size-count,'Rango histórico inválido.');const out=new Uint8Array(count);for(let i=0;i<count;i+=524288){if(signal?.aborted)throw signal.reason||Error('Cancelado');const part=await source.read(offset+i,Math.min(524288,count-i),{signal});req(part.length===Math.min(524288,count-i),'Lectura histórica incompleta.');out.set(part,i);}return out;}
 const desc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await bytes(8,n,signal))),base=8+n;
 validateDerivedDescriptor(desc,book);
 if(desc.profile==='semantic-text')return openDerivedText(source,desc,base,bytes,signal);
 validateDerivedPages(desc,source.size,base);let closed=false,tail=Promise.resolve();
 return {profile:'decoded-pages',pages:Object.freeze(desc.pages.map(({name,width,height})=>Object.freeze({name,width,height}))),
  getPage(index,{signal,maxBytes=MAX_PAGE}={}){const next=tail.then(async()=>{req(!closed&&Number.isInteger(index)&&index>=0&&index<desc.pages.length,'Página histórica inválida.');const p=desc.pages[index];req(int(maxBytes,MAX_PAGE)&&p.size<=maxBytes,'Página histórica fuera del límite solicitado.');const blob=new Blob([await bytes(base+p.offset,p.size,signal)],{type:p.mime});req(await hashProductBlob(blob,{signal})===p.sha,'Página histórica alterada.');return {name:p.name,width:p.width,height:p.height,blob};});tail=next.catch(()=>{});return next;},
  close(){closed=true;return source.close();}
 };
}
