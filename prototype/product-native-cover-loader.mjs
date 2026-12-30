import {renderPdfCovers,readEpubEmbeddedCover} from './book-covers.mjs';
import {normalizeCoverBlob} from './cover-processing.mjs';
import {openDerivedMedia} from './product-derived-media.mjs';

const MAX_PENDING=32,MAX_CACHE=32,MAX_CACHE_BYTES=3*1024*1024,MAX_BLOB=8*1024*1024;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const color=value=>typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value)?value:null;
const blob=value=>value instanceof Blob&&value.size>0&&value.size<=MAX_BLOB&&['image/jpeg','image/png','image/webp'].includes(value.type);
const assertCurrent=(repository,revision,signal)=>{if(signal?.aborted)throw signal.reason||Error('Cubierta cancelada.');if(repository.revision!==revision)throw Error('Cubierta obsoleta.');};

function confirmedCover(book,rear){
 const role=rear?'coverBack':'coverFront',kind=book[role+'Kind'];
 if(!uuid.test(book[role]||''))return false;
 if(rear)return ['assigned','pdf-back-cover'].includes(kind);
 return !(kind==='pdf-page'&&!color(book.coverFrontColor)&&book.format==='pdf');
}
async function readPdfCover(repository,book,rear,signal,render){
 if(book.format!=='pdf'||book.representation!=='ORIGINAL')return null;
 const source=await repository.nativeRange(book);
 try{
  if(signal?.aborted)return null;
  const rangeSource={length:source.size,fetch:(start,end,rangeSignal)=>source.read(start,end-start,{signal:rangeSignal})};
  const [value]=await render(undefined,[rear],{signal,rangeSource,withMetadata:true});
  return blob(value?.blob)?{blob:value.blob,color:color(value.color),manual:false,provenance:'native-pdf'}:null;
 }finally{await source.close();}
}
async function readEpubCover(repository,book,rear,signal){
 if(rear||book.format!=='epub'||book.representation!=='ORIGINAL')return null;
 const revision=repository.revision;
 const source=await repository.nativeRange(book);
 try{
  assertCurrent(repository,revision,signal);
  const image=await readEpubEmbeddedCover(source,{signal});
  assertCurrent(repository,revision,signal);
  if(!blob(image))return null;
  // Declared MIME, ZIP CRC and image decode must agree before presentation.
  const head=new Uint8Array(await image.slice(0,12).arrayBuffer());
  const signature=image.type==='image/png'?[137,80,78,71,13,10,26,10].every((n,i)=>head[i]===n):image.type==='image/jpeg'?head[0]===255&&head[1]===216&&head[2]===255:String.fromCharCode(...head.subarray(0,4))==='RIFF'&&String.fromCharCode(...head.subarray(8,12))==='WEBP';
  assertCurrent(repository,revision,signal);
  if(!signature)return null;
  const bitmap=await createImageBitmap(image);
  try{assertCurrent(repository,revision,signal);if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>25e6)return null;}finally{bitmap.close();}
  return {blob:image,color:null,manual:false,provenance:'native-epub-embedded'};
  }catch{assertCurrent(repository,revision,signal);return null;}finally{await source.close();}
}
function normalizedGraphicCover(result,format){
 return blob(result?.blob)&&result.blob.type==='image/jpeg'&&result.blob.size<=350*1024?{blob:result.blob,color:color(result.color),manual:false,provenance:'native-derived-'+format+'-first-page'}:null;
}
function derivedGraphicCoverEligible(book){
 return book.representation==='LEGACY_DERIVED_V2'&&(['cbz','cbr'].includes(book.format)&&book.comicKey===book.source.id||book.format==='epub'&&book.derivedProfile==='decoded-pages');
}
async function readDerivedGraphicCover(repository,book,rear,signal,normalize){
 if(rear||!derivedGraphicCoverEligible(book))return null;
 const revision=repository.revision;let comic,source;
 try{
  assertCurrent(repository,revision,signal);source=await repository.nativeRange(book);assertCurrent(repository,revision,signal);
  comic=await openDerivedMedia(source,book,{signal});assertCurrent(repository,revision,signal);
  if(comic.profile!=='decoded-pages')return null;
  const page=await comic.getPage(0,{signal,maxBytes:5*1024*1024});assertCurrent(repository,revision,signal);
  if(!blob(page?.blob)||page.blob.size>5*1024*1024||page.width*page.height>25e6)return null;
  const result=await normalize(page.blob);assertCurrent(repository,revision,signal);
  return normalizedGraphicCover(result,book.format);
 }catch{assertCurrent(repository,revision,signal);return null;}finally{if(comic)await comic.close();else await source?.close();}
}
async function readCover(repository,book,rear,signal,render,normalize){
 if(confirmedCover(book,rear)){
  let value;try{value=await repository.readCover(book,rear,{signal});}catch(error){if(signal?.aborted)throw error;return null;}
  // Stored owner-bound cover is authoritative. Missing/corrupt is not a
  // reason to probe IDB or replace the selected artwork with another image.
  if(!blob(value))return null;
  const role=rear?'coverBack':'coverFront';
  const embedded=!rear&&['epub','cbr'].includes(book.format)&&book.coverFrontKind==='embedded';
  return {blob:value,color:color(book[role+'Color']),manual:!embedded,provenance:embedded?'native-'+book.format+'-embedded':'native-assigned'};
 }
 if(derivedGraphicCoverEligible(book))return readDerivedGraphicCover(repository,book,rear,signal,normalize);
 return book.format==='epub'?readEpubCover(repository,book,rear,signal):readPdfCover(repository,book,rear,signal,render);
}

function eligibleBook(book,signal){
 return !!book&&!book.demo&&uuid.test(book.entryId||'')&&uuid.test(book.incarnation||'')&&uuid.test(book.source?.id||'')&&!signal?.aborted;
}
function coverIdentity(repository,book,rear){
 const revision=repository.revision,role=rear?'coverBack':'coverFront';
 if(!Number.isSafeInteger(revision)||revision<0)throw Error('Revisión de cubierta no confirmada.');
 return {revision,key:JSON.stringify([revision,book.entryId,book.incarnation,book.source.id,book.source.size,book.source.sha,book[role]??null,rear])};
}
/** Owned native cover presentation, bounded serialized range rendering. */
export function createNativeCoverLoader(repository,{render=renderPdfCovers,normalize=normalizeCoverBlob}={}){
 if(repository?.nativeAuthority!==true)throw Error('Autoridad nativa de cubiertas requerida.');
 let tail=Promise.resolve(),pending=0,bytes=0;
 const cache=new Map();
 function store(key,value){
  if(!value||value.blob.size>MAX_CACHE_BYTES)return;
  cache.set(key,value);bytes+=value.blob.size;
  while(cache.size>MAX_CACHE||bytes>MAX_CACHE_BYTES){const [old,entry]=cache.entries().next().value;cache.delete(old);bytes-=entry.blob.size;}
 }
 return async (book,{rear=false,signal}={})=>{
  if(!eligibleBook(book,signal))return null;
  const {revision,key}=coverIdentity(repository,book,rear);
  if(cache.has(key)){const value=cache.get(key);cache.delete(key);cache.set(key,value);return value;}
  if(pending>=MAX_PENDING)return null;
  pending++;
  const run=tail.then(async()=>{
   assertCurrent(repository,revision,signal);if(cache.has(key))return cache.get(key);
   const value=await readCover(repository,book,rear,signal,render,normalize);assertCurrent(repository,revision,signal);
   store(key,value);return value;
  });
  tail=run.catch(()=>{});
  try{return await run;}finally{pending--;}
 };
}
