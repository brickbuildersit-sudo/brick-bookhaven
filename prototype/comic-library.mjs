const DB='bookhaven-comic-v1',STORE='pages';
const maximum=120*1024*1024,totalMax=400*1024*1024,entryMax=22*1024*1024;
const ext=/\.(jpe?g|png|webp)$/i;
const mime=name=>/\.png$/i.test(name)?'image/png':/\.webp$/i.test(name)?'image/webp':'image/jpeg';
export function orderComicPages(names){return [...names].sort((a,b)=>a.localeCompare(b,'en',{numeric:true,sensitivity:'base'}));}
function safe(name){return typeof name==='string'&&name.length<512&&!name.startsWith('/')&&!name.includes('\\')&&!name.split('/').includes('..')&&!/[\u0000-\u001f:]/.test(name);}
const comicInfo=n=>/(^|\/)ComicInfo\.xml$/i.test(n);
function imageName(n){return safe(n)&&!n.split('/').some(p=>p.startsWith('.')||p==='__MACOSX')&&ext.test(n);}
async function db(){return new Promise((ok,no)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore(STORE);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(Error('No se pudo abrir el almacén de cómics.'));});}
async function io(mode,fn){const d=await db();try{return await new Promise((ok,no)=>{const tx=d.transaction(STORE,mode);const r=fn(tx.objectStore(STORE));tx.oncomplete=()=>ok(r.result);tx.onerror=tx.onabort=()=>no(Error('No se pudo guardar o abrir el cómic.'));});}finally{d.close();}}
export function getComic(key){return io('readonly',s=>s.get(key));}
export function forgetComic(key){return io('readwrite',s=>s.delete(key));}
async function rar(bytes){
 const {Archive}=await import('./vendor/libarchive/libarchive.js');
 Archive.init({workerUrl:new URL('./vendor/libarchive/worker-bundle.js',import.meta.url).href});
 const archive=await Archive.open(new File([bytes],'comic.cbr',{type:'application/vnd.rar'}));
 try{
  if(await archive.hasEncryptedData()===true)throw Error('CBR protegido.');
  const entries=await archive.getFilesArray();if(entries.length>1600)throw Error('Demasiadas entradas de archivo.');
  let total=0;const candidates=[],seen=new Set();
  for(const {file,path} of entries){const name=(String(path||'')+file.name).replace(/\\/g,'/');if(!safe(name)||seen.has(name))throw Error('Ruta CBR inválida.');seen.add(name);if(!imageName(name)&&!comicInfo(name))continue;const size=Number(file.size);if(comicInfo(name)&&size>65536)continue;total+=size;if(!Number.isFinite(size)||size<=0||size>entryMax||total>totalMax)throw Error('CBR excede límites.');candidates.push({file,name,size});}
  const result=new Map();for(const {file,name,size} of candidates){const extracted=await file.extract();if(extracted.size!==size||extracted.size>entryMax)throw Error('Página CBR inválida.');result.set(name,new Uint8Array(await extracted.arrayBuffer()));}
  return result;
 }finally{await archive.close();}
}
async function zip(bytes){
 const {unzipSync}=await import('./vendor/fflate/index.mjs');let count=0,total=0;const seen=new Set();
 const result=unzipSync(bytes,{filter:e=>{
  if(++count>1600||!safe(e.name)||seen.has(e.name))throw Error('Archivo de cómic inválido.');seen.add(e.name);
  if(!imageName(e.name)&&!comicInfo(e.name))return false;if(comicInfo(e.name)&&e.originalSize>65536)return false;
  total+=e.originalSize;if(e.originalSize<=0||e.originalSize>entryMax||total>totalMax)throw Error('Cómic demasiado grande al descomprimir.');
  return true;
 }});
 return new Map(Object.entries(result));
}
export async function importComic(file){
 if(!file.size||file.size>maximum)throw Error('Cómic vacío o mayor a 120 MiB.');
 const bytes=new Uint8Array(await file.arrayBuffer());
 const isRar=bytes[0]===0x52&&bytes[1]===0x61&&bytes[2]===0x72&&bytes[3]===0x21;
 const isZip=bytes[0]===0x50&&bytes[1]===0x4b;
 if(!isRar&&!isZip)throw Error('CBZ/CBR inválido.');
 const files=await (isRar?rar(bytes):zip(bytes));let comicMetadata={};for(const [name,payload] of files){if(!comicInfo(name))continue;files.delete(name);try{const text=new TextDecoder().decode(payload);if(/<!ENTITY|<!DOCTYPE/i.test(text))continue;const doc=new DOMParser().parseFromString(text,'application/xml');if(doc.querySelector('parsererror'))continue;for(const label of ['Title','Series','Number','Volume','Writer','Manga']){const value=doc.querySelector(label)?.textContent?.trim().slice(0,140);if(value)comicMetadata[label.toLowerCase()]=value;}}catch{}}const names=orderComicPages(files.keys());if(!names.length||names.length>1000)throw Error('No hay páginas compatibles o hay demasiadas.');
 const pages=[];for(const name of names){const content=files.get(name);if(!content?.length||content.length>entryMax)throw Error('Página de cómic inválida.');
  const blob=new Blob([content],{type:mime(name)}),bitmap=await createImageBitmap(blob);if(bitmap.width*bitmap.height>40_000_000){bitmap.close();throw Error('Imagen de cómic demasiado grande.');}
  pages.push({name,blob,width:bitmap.width,height:bitmap.height});bitmap.close();files.delete(name);
 }
 const key=await storeComicPages(pages);
 return {title:comicMetadata.title||file.name.replace(/\.[^.]+$/,''),format:isRar?'cbr':'cbz',content:'',comicKey:key,metadata:{...comicMetadata,pages:pages.length,author:comicMetadata.writer||'',direction:/yesandrighttoleft/i.test(comicMetadata.manga||'')?'rtl':'ltr'},embeddedCover:pages[0].blob,warnings:[]};
}

export async function storeComicPages(pages){const key=crypto.randomUUID();await io('readwrite',s=>s.add(pages,key));return key;}
export async function importImageEpub(file){
 if(!file.size||file.size>25*1024*1024)return null;
 const {unzipSync}=await import('./vendor/fflate/index.mjs');const bytes=new Uint8Array(await file.arrayBuffer());let total=0,count=0;
 const entries=unzipSync(bytes,{filter:e=>{if(++count>1600||!safe(e.name))throw Error('EPUB inválido.');if(/^META-INF\/(?:rights|encryption)\.xml$/i.test(e.name))throw Error('EPUB protegido.');if(!/\.(?:xml|opf|xhtml|html|jpg|jpeg|png|webp)$/i.test(e.name))return false;total+=e.originalSize;if(e.originalSize>entryMax||total>totalMax)throw Error('EPUB demasiado grande.');return true;}});
 const parse=b=>{if(!b)throw Error('EPUB inválido.');const s=new TextDecoder().decode(b);if(/<!ENTITY/i.test(s))throw Error('XML no compatible.');const xml=new DOMParser().parseFromString(s,'application/xml');if(xml.querySelector('parsererror'))throw Error('EPUB inválido.');return xml;};
 const nodes=(d,n)=>[...d.getElementsByTagNameNS('*',n)];
 const container=parse(entries['META-INF/container.xml']),root=nodes(container,'rootfile')[0]?.getAttribute('full-path');
 const opf=parse(entries[root]),fixed=nodes(opf,'meta').some(n=>n.getAttribute('property')==='rendition:layout'&&n.textContent.trim()==='pre-paginated');
 if(!fixed)return null;
 const resolve=(base,rel)=>{if(!rel||/^[a-z]+:|^\//i.test(rel))throw Error('Referencia gráfica no local.');const u=new URL(rel,'https://epub.invalid/'+base);const path=decodeURIComponent(u.pathname.slice(1));if(u.hostname!=='epub.invalid'||!safe(path))throw Error('Ruta de imagen inválida.');return path;};
 const manifest=new Map(nodes(opf,'item').map(n=>[n.getAttribute('id'),n]));const pages=[];
 for(const ref of nodes(opf,'itemref').filter(x=>x.getAttribute('linear')!=='no')){
  const item=manifest.get(ref.getAttribute('idref'));if(!item)throw Error('Página EPUB inválida.');
  const path=resolve(root,item.getAttribute('href'));let img=path;
  if(!imageName(path)){const dom=parse(entries[path]);const body=nodes(dom,'body')[0];const images=nodes(dom,'img');if(!body||images.length!==1||body.textContent.trim())throw Error('EPUB fijo complejo: requiere un renderizador de composición completa.');img=resolve(path,images[0].getAttribute('src'));}
  if(!imageName(img)||!entries[img])throw Error('Ilustración EPUB no compatible.');
  const blob=new Blob([entries[img]],{type:mime(img)}),bitmap=await createImageBitmap(blob);if(bitmap.width*bitmap.height>40_000_000){bitmap.close();throw Error('Ilustración demasiado grande.');}pages.push({name:img,blob,width:bitmap.width,height:bitmap.height});bitmap.close();
 }
 if(!pages.length)throw Error('EPUB fijo sin páginas.');
 const title=nodes(opf,'title')[0]?.textContent?.trim()||file.name.replace(/\.epub$/i,'');
 return {title,content:'',format:'epub',comicKey:await storeComicPages(pages),metadata:{pages:pages.length,direction:nodes(opf,'spine')[0]?.getAttribute('page-progression-direction')||'ltr'},embeddedCover:pages[0].blob,warnings:[]};
}
