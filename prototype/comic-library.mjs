import {validRarSignature} from './rar-signature.mjs';
import {storageTransaction} from './storage-transaction.mjs';
import {inspectZip,verifyZipOutput} from './zip-preflight-r49.mjs';
import {blobZipSource,openZipRanges} from './zip-range-reader.mjs';
const DB='bookhaven-comic-v1',STORE='pages';
const maximum=120*1024*1024,totalMax=400*1024*1024,entryMax=22*1024*1024;
const ext=/\.(jpe?g|png|webp)$/i;
const mime=name=>/\.png$/i.test(name)?'image/png':/\.webp$/i.test(name)?'image/webp':'image/jpeg';
export function orderComicPages(names){return [...names].sort((a,b)=>a.localeCompare(b,'en',{numeric:true,sensitivity:'base'}));}
function safe(name){return typeof name==='string'&&name.length<512&&!name.startsWith('/')&&!name.includes('\\')&&!name.split('/').includes('..')&&!/[\u0000-\u001f:]/.test(name);}
const comicInfo=n=>/(^|\/)ComicInfo\.xml$/i.test(n);
function imageName(n){return safe(n)&&!n.split('/').some(p=>p.startsWith('.')||p==='__MACOSX')&&ext.test(n);}
async function db(){return new Promise((ok,no)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(Error('No se pudo abrir el almacén de cómics.'));});}
async function io(mode,fn){const d=await db();try{return await new Promise((ok,no)=>{const tx=storageTransaction(d,STORE,mode);const r=fn(tx.objectStore(STORE));tx.oncomplete=()=>ok(r.result);tx.onerror=tx.onabort=()=>no(Error('No se pudo guardar o abrir el cómic.'));});}finally{d.close();}}
export async function hasStoredComic(key){return (await io('readonly',s=>s.getKey(key)))!==undefined;}
export function getComic(key){return io('readonly',s=>s.get(key));}
export function forgetComic(key){return io('readwrite',s=>s.delete(key));}
async function rar(bytes){
 const {readRarEntries}=await import('./rar-reader-r49.mjs');
 return readRarEntries(bytes);
}
function selectComicEntries(entries){
 const selected=[];let total=0;
 for(const e of entries){
  if(!safe(e.name))throw Error('Archivo de cómic inválido.');
  if(!imageName(e.name)&&!comicInfo(e.name)||comicInfo(e.name)&&e.expanded>65536)continue;
  total+=e.expanded;if(!e.expanded||e.expanded>entryMax||total>totalMax)throw Error('Cómic demasiado grande al descomprimir.');
  selected.push(e);
 }
 return selected;
}
async function comicZipMetadata(archive,entries){
 const metadata={};
 for(const e of entries)if(comicInfo(e.name))Object.assign(metadata,readComicMetadata(new Map([[e.name,await archive.readEntry(e)]])));
 return metadata;
}
async function comicZip(source,signal){
 const {Inflate,strFromU8}=await import('./vendor/fflate/index.mjs');
 const archive=await openZipRanges(source,{Inflate,decodeName:strFromU8,signal});
 const selected=selectComicEntries(archive.entries),order=orderComicPages(selected.filter(e=>imageName(e.name)).map(e=>e.name));
 if(!order.length||order.length>1000)throw Error('No hay páginas compatibles o hay demasiadas.');
 const byName=new Map(selected.map(e=>[e.name,e])),comicMetadata=await comicZipMetadata(archive,selected),pages=[];
 for(const name of order){
  if(signal?.aborted)throw signal.reason||Error('Importación cancelada.');
  const bytes=await archive.readEntry(byName.get(name));
  pages.push(await decodeComicPage(name,bytes));
 }
 return {pages,comicMetadata};
}
function readComicMetadata(files){const comicMetadata={};for(const [name,payload] of files){if(!comicInfo(name))continue;files.delete(name);try{const text=new TextDecoder().decode(payload);if(/<!ENTITY|<!DOCTYPE/i.test(text))continue;const doc=new DOMParser().parseFromString(text,'application/xml');if(doc.querySelector('parsererror'))continue;for(const label of ['Title','Series','Number','Volume','Writer','Manga']){const value=doc.querySelector(label)?.textContent?.trim().slice(0,140);if(value)comicMetadata[label.toLowerCase()]=value;}}catch{}}return comicMetadata;}
export async function decodeComicPage(name,content){
 if(!content?.length||content.length>entryMax)throw Error('Página de cómic inválida.');
 const blob=new Blob([content],{type:mime(name)}),bitmap=await createImageBitmap(blob);
 try{if(bitmap.width*bitmap.height>40_000_000)throw Error('Imagen de cómic demasiado grande.');
  return {name,blob,width:bitmap.width,height:bitmap.height};
 }finally{bitmap.close();}
}
async function decodeComicPages(files,names){
 const pages=[];for(const name of names){pages.push(await decodeComicPage(name,files.get(name)));files.delete(name);}
 return pages;
}
function classifyComicArchive(bytes,filename){
 const isRar=validRarSignature(bytes);
 const isZip=bytes[0]===0x50&&bytes[1]===0x4b;
 if(!isRar&&!isZip)throw Error('CBZ/CBR inválido.');
 if((/\.cbz$/i.test(filename)&&!isZip)||(/\.cbr$/i.test(filename)&&!isRar))throw Error('La extensión no coincide con el formato real.');
 return isRar;
}
async function comicRar(file,signal){
 if(signal?.aborted)throw signal.reason||Error('Importación cancelada.');
 const bytes=new Uint8Array(await file.arrayBuffer()),files=await rar(bytes);
 const comicMetadata=readComicMetadata(files),names=orderComicPages(files.keys());
 if(!names.length||names.length>1000)throw Error('No hay páginas compatibles o hay demasiadas.');
 return {pages:await decodeComicPages(files,names),comicMetadata};
}
function comicRecord(filename,isRar,pages,comicMetadata){
 return {pages,record:{title:comicMetadata.title||filename.replace(/\.[^.]+$/,''),format:isRar?'cbr':'cbz',content:'',metadata:{...comicMetadata,pages:pages.length,author:comicMetadata.writer||'',direction:/yesandrighttoleft/i.test(comicMetadata.manga||'')?'rtl':'ltr'},embeddedCover:pages[0].blob,warnings:[]}};
}
/** Shared CBZ adapter accepts exact bounded source reads (native or Blob). */
/** Admission validates every selected image/CRC serially; retains metadata and only cover. */
export async function openComicZipIndex(source,filename,{signal,cache=null,verifiedSourceWitness=null,fuseAdmission=false,onMetric=()=>{}}={}){
 const deferHeaders=comicAdmissionMode(cache,verifiedSourceWitness,fuseAdmission);
 await validateZipIndexSource(source,filename,signal);
 const {Inflate,strFromU8}=await import('./vendor/fflate/index.mjs');
 const archive=await openWitnessArchive(source,{Inflate,decodeName:strFromU8,signal,deferHeaders,fuseAdmission,verifiedSourceWitness,onMetric});
 const selected=selectComicEntries(archive.entries),order=orderComicPages(selected.filter(e=>imageName(e.name)).map(e=>e.name));
 if(!order.length||order.length>1000)throw Error('No hay páginas compatibles o hay demasiadas.');
 const metadataStart=performance.now(),byName=new Map(selected.map(e=>[e.name,e])),metadata=await comicZipMetadata(archive,selected);
 let directoryDigest=fuseAdmission?null:deferHeaders?verifiedSourceWitness.directoryDigest:await zipIndexDigest(source.size,archive.entries);
 onMetric({phase:"metadata",ms:performance.now()-metadataStart});const validationStart=performance.now();
 const {pages,cover}=cache?{pages:restoreComicIndex(cache,directoryDigest,order)}:await indexZipPages(archive,order,byName,signal);
 // A fresh native selected-source admission may not return any witness until
 // every local header (including ignored members) and every selected image
 // payload/CRC/decode has passed. Compute the identical full directory digest.
 if(fuseAdmission)directoryDigest=await zipIndexDigest(source.size,await archive.finishAdmission(selected));
 onMetric({phase:cache?"cache-validate":"all-pages-validate",ms:performance.now()-validationStart});
 const {record}=comicRecord(filename,false,pages,metadata);record.embeddedCover=cover;
 const witness=Object.freeze({version:1,directoryDigest,dimensions:Object.freeze(pages.map(p=>Object.freeze([p.width,p.height])))});
 return lazyZipHandle(archive,byName,pages,record,signal,witness,onMetric);
}
function comicAdmissionMode(cache,witness,fuseAdmission){
 if(fuseAdmission&&(cache||witness))throw invalidComicIndex();
 return Boolean(cache&&witness);
}
async function validateZipIndexSource(source,filename,signal){
 if(!Number.isSafeInteger(source.size)||source.size<4||source.size>maximum)throw Error('Cómic vacío o mayor a 120 MiB.');
 const magic=await source.read(0,4,{signal});if(!(magic instanceof Uint8Array)||magic.length!==4||classifyComicArchive(magic,filename))throw Error('CBZ inválido.');
}
async function openWitnessArchive(source,{Inflate,decodeName,signal,deferHeaders,fuseAdmission,verifiedSourceWitness,onMetric}){
 const headerStart=performance.now(),archive=await openZipRanges(source,{Inflate,decodeName,signal,deferHeaders,fuseAdmission});
 if(deferHeaders&&await zipIndexDigest(source.size,archive.entries,true)!==verifiedSourceWitness.centralDigest)throw invalidComicIndex();
 onMetric({phase:"headers",ms:performance.now()-headerStart});return archive;
}
async function zipIndexDigest(size,entries,centralOnly=false){
 const fields=entries.map(e=>centralOnly?[e.name,e.flags,e.method,e.crc,e.compressed,e.expanded,e.local]:[e.name,e.flags,e.method,e.crc,e.compressed,e.expanded,e.local,e.start]);
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify([centralOnly?2:1,size,fields])));
 return [...new Uint8Array(bytes)].map(n=>n.toString(16).padStart(2,'0')).join('');
}
function invalidComicIndex(){const error=Error('Índice de cómic no confirmado.');error.code='INVALID_COMIC_INDEX';return error;}
function restoreComicIndex(cache,digest,order){
 if(!cache||Object.keys(cache).sort().join(',')!=='dimensions,directoryDigest,version'||cache.version!==1||cache.directoryDigest!==digest||!Array.isArray(cache.dimensions)||cache.dimensions.length!==order.length)throw invalidComicIndex();
 return Object.freeze(order.map((name,i)=>{const dims=cache.dimensions[i];if(!Array.isArray(dims)||dims.length!==2||!dims.every(n=>Number.isSafeInteger(n)&&n>0)||dims[0]*dims[1]>40_000_000)throw invalidComicIndex();return Object.freeze({name,width:dims[0],height:dims[1]});}));
}
function checkComicSignal(signal){if(signal?.aborted)throw signal.reason||Error('Lectura cancelada.');}
async function indexZipPages(archive,order,byName,signal){
 const pages=[];let cover;
 for(const name of order){
  checkComicSignal(signal);
  const {blob,...page}=await decodeComicPage(name,await archive.readEntry(byName.get(name),{signal}));
  checkComicSignal(signal);if(!cover)cover=blob;pages.push(Object.freeze(page));
 }
 return {pages:Object.freeze(pages),cover};
}
function lazyZipHandle(archive,byName,pages,record,admissionSignal,cache,onMetric){
 const owner=new AbortController();let queue=Promise.resolve();
 async function load(index,signal){
  const page=pages[index];if(!page||!Number.isInteger(index))throw Error('Página inválida.');
  checkComicSignal(owner.signal);checkComicSignal(admissionSignal);checkComicSignal(signal);
  const controller=new AbortController(),abort=()=>controller.abort();
  const signals=[owner.signal,admissionSignal,signal].filter(Boolean);signals.forEach(s=>s.addEventListener('abort',abort,{once:true}));
  try{
   const start=performance.now(),bytes=await archive.readEntry(byName.get(page.name),{signal:controller.signal});
   const decoded=performance.now();const actual=await decodeComicPage(page.name,bytes);
   onMetric({phase:"page",index,readMs:decoded-start,decodeMs:performance.now()-decoded});checkComicSignal(controller.signal);
   if(actual.width!==page.width||actual.height!==page.height)throw invalidComicIndex();return actual;
  }finally{signals.forEach(s=>s.removeEventListener('abort',abort));}
 }
 return Object.freeze({record,pages,cache,getPage(index,{signal}={}){const result=queue.then(()=>load(index,signal));queue=result.catch(()=>{});return result;},close(){owner.abort();}});
}
export async function decodeComicZipSource(source,filename,{signal}={}){
 if(!Number.isSafeInteger(source.size)||source.size<4||source.size>maximum)throw Error('Cómic vacío o mayor a 120 MiB.');
 const magic=await source.read(0,4);if(!(magic instanceof Uint8Array)||magic.length!==4||classifyComicArchive(magic,filename))throw Error('CBZ inválido.');
 const {pages,comicMetadata}=await comicZip(source,signal);return comicRecord(filename,false,pages,comicMetadata);
}
export async function decodeComic(file,{signal}={}){
 if(!file.size||file.size>maximum)throw Error('Cómic vacío o mayor a 120 MiB.');
 const magic=new Uint8Array(await file.slice(0,8).arrayBuffer()),isRar=classifyComicArchive(magic,file.name);
 if(!isRar){const {pages,comicMetadata}=await comicZip(blobZipSource(file),signal);return comicRecord(file.name,false,pages,comicMetadata);}
 const {pages,comicMetadata}=await comicRar(file,signal);return comicRecord(file.name,true,pages,comicMetadata);
}
export async function importComic(file,reservedKey){
 const {pages,record}=await decodeComic(file);return {...record,comicKey:await storeComicPages(pages,reservedKey)};
}

export async function storeComicPages(pages,key=crypto.randomUUID()){if(!/^[a-f0-9-]{36}$/i.test(key))throw Error('Identificador inválido.');await io('readwrite',s=>s.add(pages,key));return key;}
function resolveEpubImage(root,item,entries,{parse,nodes,resolve}){
  const path=resolve(root,item.getAttribute('href'));let img=path;
  if(!imageName(path)){const dom=parse(entries[path]);const body=nodes(dom,'body')[0];const images=nodes(dom,'img');if(!body||images.length!==1||body.textContent.trim())throw Error('EPUB fijo complejo: requiere un renderizador de composición completa.');img=resolve(path,images[0].getAttribute('src'));}
 return img;
}
async function decodeEpubPages(entries,opf,root,{parse,nodes,resolve}){
 const manifest=new Map(nodes(opf,'item').map(n=>[n.getAttribute('id'),n]));const pages=[];
 for(const ref of nodes(opf,'itemref').filter(x=>x.getAttribute('linear')!=='no')){
  const item=manifest.get(ref.getAttribute('idref'));if(!item)throw Error('Página EPUB inválida.');
  const img=resolveEpubImage(root,item,entries,{parse,nodes,resolve});
  if(!imageName(img)||!entries[img])throw Error('Ilustración EPUB no compatible.');
  const blob=new Blob([entries[img]],{type:mime(img)}),bitmap=await createImageBitmap(blob);if(bitmap.width*bitmap.height>40_000_000){bitmap.close();throw Error('Ilustración demasiado grande.');}pages.push({name:img,blob,width:bitmap.width,height:bitmap.height});bitmap.close();
 }
 return pages;
}
export async function importImageEpub(file,reservedKey){
 if(!file.size||file.size>25*1024*1024)return null;
 const {unzipSync}=await import('./vendor/fflate/index.mjs');const bytes=new Uint8Array(await file.arrayBuffer());const preflight=inspectZip(bytes),expected=new Map(),seen=new Set();let total=0,count=0;
 const entries=unzipSync(bytes,{filter:e=>{if(++count>1600||!safe(e.name)||seen.has(e.name))throw Error('EPUB inválido.');seen.add(e.name);const declared=preflight[count-1];if(!declared||e.originalSize!==declared.expanded||e.size!==declared.compressed)throw Error('Entrada EPUB inconsistente.');if(/^META-INF\/(?:rights|encryption)\.xml$/i.test(e.name))throw Error('EPUB protegido.');if(!/\.(?:xml|opf|xhtml|html|jpg|jpeg|png|webp)$/i.test(e.name))return false;total+=e.originalSize;if(e.originalSize>entryMax||total>totalMax)throw Error('EPUB demasiado grande.');expected.set(e.name,declared);return true;}});
 if(count!==preflight.length||Object.keys(entries).length!==expected.size)throw Error('EPUB incompleto.');for(const [name,payload] of Object.entries(entries))verifyZipOutput(payload,expected.get(name));
 const parse=b=>{if(!b)throw Error('EPUB inválido.');const s=new TextDecoder().decode(b);if(/<!ENTITY/i.test(s))throw Error('XML no compatible.');const xml=new DOMParser().parseFromString(s,'application/xml');if(xml.querySelector('parsererror'))throw Error('EPUB inválido.');return xml;};
 const nodes=(d,n)=>[...d.getElementsByTagNameNS('*',n)];
 const container=parse(entries['META-INF/container.xml']),root=nodes(container,'rootfile')[0]?.getAttribute('full-path');
 const opf=parse(entries[root]),fixed=nodes(opf,'meta').some(n=>n.getAttribute('property')==='rendition:layout'&&n.textContent.trim()==='pre-paginated');
 if(!fixed)return null;
 const resolve=(base,rel)=>{if(!rel||/^[a-z]+:|^\//i.test(rel))throw Error('Referencia gráfica no local.');const u=new URL(rel,'https://epub.invalid/'+base);const path=decodeURIComponent(u.pathname.slice(1));if(u.hostname!=='epub.invalid'||!safe(path))throw Error('Ruta de imagen inválida.');return path;};
 const pages=await decodeEpubPages(entries,opf,root,{parse,nodes,resolve});
 if(!pages.length)throw Error('EPUB fijo sin páginas.');
 const title=nodes(opf,'title')[0]?.textContent?.trim()||file.name.replace(/\.epub$/i,'');
 return {title,content:'',format:'epub',comicKey:await storeComicPages(pages,reservedKey),metadata:{pages:pages.length,direction:nodes(opf,'spine')[0]?.getAttribute('page-progression-direction')||'ltr'},embeddedCover:pages[0].blob,warnings:[]};
}
