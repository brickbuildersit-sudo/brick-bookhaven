import {textFormat} from './book-formats.mjs';
import {openZipRanges} from './zip-range-reader.mjs';
import {pdfTextSpans} from './pdf-text-spans.mjs';
import {documentFromText,documentFromBlocks,pdfBlocks} from './reader-document.mjs';
/**
 * Read user-selected local books as safe plain text. No HTML insertion, network
 * URL loads, DRM bypass, OCR, or document scripting. The library UI persists
 * the returned metadata/text through its existing storage path.
 */
export const BOOK_INPUT_ACCEPT='.txt,.pdf,.epub,text/plain,application/pdf,application/epub+zip';
export const BOOK_IMPORT_LIMITS=Object.freeze({
  txtBytes:1_000_000,
  pdfBytes:64*1024*1024,
  epubBytes:25*1024*1024,
  extractedChars:900_000,
  epubEntries:2000,
  epubTextEntryBytes:4*1024*1024,
  epubTotalTextBytes:16*1024*1024,
  pdfPages:1200,
  pdfTimeoutMs:120_000
});
export class BookImportError extends Error {
  constructor(code,message,cause) { super(message,cause?{cause}:undefined); this.name='BookImportError';this.code=code; }
}
const fail=(code,msg,cause)=>{throw new BookImportError(code,msg,cause)};
const limit=BOOK_IMPORT_LIMITS;
const txtDecoder=new TextDecoder();
function prettySize(n){return (n/1024/1024).toFixed(n<2*1024*1024?1:0).replace(/\.0$/,'')+' MB'}
function boundedName(name,max=200){return String(name||'').replace(/[\u0000-\u001F\u007F]/g,' ').replace(/\s+/g,' ').trim().slice(0,max)}
function fallbackTitle(file){return boundedName(String(file.name||'Libro').replace(/\.[^.]+$/,''))||'Libro local'}
function normalized(s){
  return String(s).replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').replace(/[\t\u00A0\u200B]+/g,' ')
    .replace(/ +\n/g,'\n').replace(/\n +/g,'\n').replace(/\n{3,}/g,'\n\n').trim()
}
function boundedContent(raw) {
  const s=normalized(raw);
  if(!s) fail('NO_TEXT','El archivo no contiene texto legible. Los PDF escaneados requieren OCR.');
  if(s.length>limit.extractedChars) fail('TEXT_LIMIT','El texto supera el límite local de '+limit.extractedChars.toLocaleString('es-CL')+' caracteres.');
  return s;
}
function cancelIfNeeded(signal){if(signal?.aborted)fail('CANCELLED','Importación cancelada.')}
function progress(cb,done,total){if(typeof cb==='function')cb({done,total})}
function detectType(file){
  const type=textFormat(file);
  if(type)return type;
  fail('FORMAT','Elige un archivo TXT, PDF o EPUB.');
}
function decodeText(data,warnings){
  try{
    if(data[0]===0xff && data[1]===0xfe) return new TextDecoder('utf-16le',{fatal:true}).decode(data);
    if(data[0]===0xfe && data[1]===0xff) return new TextDecoder('utf-16be',{fatal:true}).decode(data);
    return new TextDecoder('utf-8',{fatal:true}).decode(data);
  }catch {
    warnings.push('Se leyó el texto como Windows-1252.');
    return new TextDecoder('windows-1252').decode(data);
  }
}
function ensureNotBinary(s){
  const sample=s.slice(0,4096);
  const controls=sample.match(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g)||[];
  if(sample.includes('\u0000')||controls.length>Math.max(4,sample.length*.025))fail('FORMAT','El archivo no parece ser texto plano.');
}
function textRecord(data,file){
  const warnings=[];
  const text=decodeText(data,warnings);ensureNotBinary(text);
  const content=boundedContent(text);return {title:fallbackTitle(file),content,structure:documentFromText(content),format:'txt',metadata:{},warnings};
}

let pdfLoading;
const pdfAssetRoot=new URL('./vendor/pdfjs/',import.meta.url);
export async function pdfModule(){
  pdfLoading??=import('./vendor/pdfjs/pdf.min.mjs').catch(error=>{pdfLoading=null;throw error});
  const lib=await pdfLoading;
  lib.GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',pdfAssetRoot).href;
  return lib;
}
export async function openLocalPdfDocument(data,{forCover=false,range=null,length=null}={}){
  const pdfjs=await pdfModule();
  const task=pdfjs.getDocument({
    ...(range?{range,length,rangeChunkSize:256*1024}:{data}),verbosity:0,withCredentials:false,
    cMapUrl:new URL('cmaps/',pdfAssetRoot).href,cMapPacked:true,
    standardFontDataUrl:new URL('standard_fonts/',pdfAssetRoot).href,
    iccUrl:new URL('iccs/',pdfAssetRoot).href,
    wasmUrl:new URL('wasm/',pdfAssetRoot).href,
    useWorkerFetch:true,useWasm:false,disableFontFace:true,useSystemFonts:false,
    isOffscreenCanvasSupported:false,isImageDecoderSupported:false,
    enableXfa:false,maxImageSize:12_000_000,disableAutoFetch:true,disableStream:true,disableRange:!range,
    isEvalSupported:false,
  });
  return {pdfjs,task};
}
// PDF Blob range transport: reads only requested local ranges. It never sends a URL.
export async function openPdfBlob(file,{signal}={}){
  const pdfjs=await pdfModule();let task,stopped=false;
  const initial=new Uint8Array(await file.slice(0,Math.min(file.size,256*1024)).arrayBuffer());
  if(!txtDecoder.decode(initial.subarray(0,1024)).includes('%PDF-'))fail('FORMAT','El archivo no tiene un encabezado PDF válido.');
  class BlobRange extends pdfjs.PDFDataRangeTransport{
    constructor(){super(file.size,initial,true);}
    requestDataRange(begin,end){
      if(stopped)return;
      file.slice(begin,end).arrayBuffer().then(data=>{if(!stopped)this.onDataRange(begin,new Uint8Array(data))},()=>{stopped=true;task?.destroy().catch(()=>{});});
    }
    abort(){stopped=true;}
  }
  const range=new BlobRange();
  const opened=await openLocalPdfDocument(undefined,{range,length:file.size});task=opened.task;
  const abort=()=>{stopped=true;task.destroy().catch(()=>{});};
  signal?.addEventListener('abort',abort,{once:true});
  if(signal?.aborted)abort();
  return {pdfjs,task,dispose:async()=>{stopped=true;signal?.removeEventListener('abort',abort);try{await task.destroy()}catch{}}};
}
// Bounded asynchronous source adapter. Its caller authenticates source identity.
const PDF_RANGE_WINDOW=4*1024*1024,PDF_RANGE_REQUEST=16*1024*1024;
async function readPdfSource(source,begin,end,signal){
 if(!Number.isSafeInteger(begin)||!Number.isSafeInteger(end)||begin<0||end<=begin||end>source.size||end-begin>PDF_RANGE_REQUEST)throw Error('Invalid PDF range');
 const data=new Uint8Array(end-begin);
 for(let at=begin;at<end;at+=PDF_RANGE_WINDOW){
  if(signal.aborted)throw Error('Cancelled PDF range');
  const count=Math.min(PDF_RANGE_WINDOW,end-at),part=await source.read(at,count,{signal});
  if(signal.aborted||!(part instanceof Uint8Array)||part.byteLength!==count)throw Error('Incomplete PDF range');
  data.set(part,at-begin);
 }
 return data;
}
/** An authenticated range source, not a Blob or remote URL. Explicit LAB integration. */
export async function openPdfRangeSource(source,{signal,onMetric=()=>{}}={}){
 if(!Number.isSafeInteger(source?.size)||source.size<8||source.size>120*1024*1024||typeof source.read!=='function')throw Error('Invalid PDF source');
 const owner=new AbortController(),pdfjs=await pdfModule();let task,tail=Promise.resolve(),pending=0;
 // PDF.js may request every page dictionary concurrently; descriptors only, not bytes.
 const queueLimit=Math.ceil(source.size/(256*1024))+8;
 let rejectStopped;const stopped=new Promise((_,reject)=>{rejectStopped=reject;});stopped.catch(()=>{});
 let destroyed=null;
 const stop=()=>{if(!owner.signal.aborted){owner.abort();rejectStopped(Error("PDF range stopped"));}};
 const abort=()=>{stop();if(task&&!destroyed)destroyed=task.destroy().catch(()=>{});};
 if(signal?.aborted)abort();signal?.addEventListener('abort',abort,{once:true});
 async function dispose(){abort();signal?.removeEventListener('abort',abort);await destroyed;}
 try{
  const initial=await readPdfSource(source,0,Math.min(source.size,256*1024),owner.signal);
  if(!txtDecoder.decode(initial.subarray(0,1024)).includes('%PDF-'))fail('FORMAT','El archivo no tiene un encabezado PDF válido.');
  class SourceRange extends pdfjs.PDFDataRangeTransport{
    constructor(){super(source.size,initial,true);}
    requestDataRange(begin,end){
     if(owner.signal.aborted)return;
     onMetric({phase:"request",begin,end,pending});
     if(pending>=queueLimit){onMetric({phase:"queue-overflow",pending});abort();return;}
     pending++;
     const request=tail.then(()=>readPdfSource(source,begin,end,owner.signal)).then(bytes=>{if(!owner.signal.aborted)this.onDataRange(begin,bytes);});
     tail=request.catch(error=>{onMetric({phase:"error",message:String(error?.message||error).slice(0,80)});abort();}).finally(()=>pending--);
    }
    abort(){stop();}
  }
  const opened=await openLocalPdfDocument(undefined,{range:new SourceRange(),length:source.size});task=opened.task;
  if(owner.signal.aborted)await dispose();
  return {pdfjs,task:{promise:Promise.race([task.promise,stopped]),destroy:dispose},dispose};
 }catch(error){await dispose();throw error;}
}
export async function checkPdfCopyPermissions(doc,pdfjs){
  const perms=await doc.getPermissions();
  const copyAllowed=perms===null||(perms instanceof Set?perms.has(pdfjs.PermissionFlag.COPY):Array.isArray(perms)&&perms.includes(pdfjs.PermissionFlag.COPY));
  if(!copyAllowed)fail('PROTECTED','El PDF tiene restricciones de copia/extracción; usa una versión autorizada sin restricciones.');
}
export async function readPdfMetadata(doc){
  let metadata={pages:doc.numPages};
  try{
    const m=await doc.getMetadata(),get=name=>{try{return m.metadata?.get(name)}catch{return null}};
    metadata={pages:doc.numPages,title:boundedName(m.info?.Title||get('dc:title')),author:boundedName(m.info?.Author||get('dc:creator')),language:boundedName(get('dc:language')||m.info?.Language,36)};
  }catch{}
  if(/^(?:untitled|anonymous|sin título|documento sin título)$/iu.test(metadata.title||''))metadata.title='';
  return metadata;
}
async function pdfMetadataRecord(file,{signal,onProgress}){
  let opened,timer;
  try{
    cancelIfNeeded(signal);opened=await openPdfBlob(file,{signal});
    timer=setTimeout(()=>opened.task.destroy().catch(()=>{}),limit.pdfTimeoutMs);
    const doc=await opened.task.promise;cancelIfNeeded(signal);
    if(doc.numPages<1||doc.numPages>limit.pdfPages)fail('PAGES_LIMIT','El PDF supera '+limit.pdfPages+' páginas; divide el archivo en secciones.');
    const metadata=await readPdfMetadata(doc);progress(onProgress,1,1);
    // Import the original even if text is unavailable. Copy permission is
    // evaluated again before any transcription; no text extraction here.
    return {title:metadata.title||fallbackTitle(file),content:'',format:'pdf',structure:null,metadata,warnings:[]};
  }catch(error){
    if(error instanceof BookImportError)throw error;
    if(signal?.aborted)fail('CANCELLED','Importación cancelada.',error);
    if(error?.name==='PasswordException')fail('PROTECTED','El PDF está cifrado o tiene contraseña; esta versión no abre documentos protegidos.',error);
    fail('PDF_INVALID','No se pudo abrir el PDF original. Comprueba que esté completo.',error);
  }finally{clearTimeout(timer);await opened?.dispose();}
}
async function extractionMetadata(doc,signal,isTimedOut){
    let metadata={};
    try{
      const m=await doc.getMetadata();
      const get=(name)=>{try{return m.metadata?.get(name)}catch{return null}};
      metadata={title:boundedName(m.info?.Title||get('dc:title')),author:boundedName(m.info?.Author||get('dc:creator')),pages:doc.numPages};
    }catch(error){
      cancelIfNeeded(signal);
      if(isTimedOut())throw error;
      metadata={pages:doc.numPages};
    }
    // PDF generators sometimes populate generic metadata instead of a title.
    if(/^(?:untitled|anonymous|sin título|documento sin título)$/iu.test(metadata.title||''))metadata.title='';
  return metadata;
}
async function extractPdfPage(page,i,structuredPages){
      const tc=await page.getTextContent({disableNormalization:false});
      const {row,lines}=pdfTextSpans(tc.items);
      const part=normalized(row.join(''));
      let annotations=[];try{annotations=(await page.getAnnotations()).filter(a=>a.subtype!=='Popup'&&(a.contentsObj?.str||a.contents)).map(a=>({id:a.id,text:a.contentsObj?.str||a.contents}));}catch{}
      structuredPages.push({number:i,height:page.getViewport({scale:1}).height,lines,annotations});
 return part;
}
async function extractPdfPages(doc,{signal,onProgress,allowVisualOnly,isTimedOut}){
    const pieces=[],structuredPages=[];let total=0,visualTextLimit=false;
    let pagesWithoutText=0;
    for(let i=1;i<=doc.numPages;i++){
      cancelIfNeeded(signal);
      if(isTimedOut())fail('TIMEOUT','El PDF tardó demasiado en procesarse. Prueba un archivo más pequeño.');
      const page=await doc.getPage(i);
      const part=await extractPdfPage(page,i,structuredPages);
      if(part){
        total+=part.length+2;
        if(total>limit.extractedChars){
          if(!allowVisualOnly)fail('TEXT_LIMIT','El PDF supera el límite local de texto. Divide el archivo en secciones.');
          visualTextLimit=true;pieces.length=0;page.cleanup();break;
        }
        pieces.push(part)
      }
      else pagesWithoutText++;
      page.cleanup();
      progress(onProgress,i,doc.numPages);
    }
  return {pieces,structuredPages,visualTextLimit,pagesWithoutText};
}
function buildPdfRecord(file,metadata,{pieces,structuredPages,visualTextLimit,pagesWithoutText},allowVisualOnly){
    const warnings=[];
    if(pagesWithoutText)warnings.push(pagesWithoutText+' página(s) sin texto extraíble; no se aplicó OCR.');
    if(visualTextLimit)warnings.push('PDF guardado para lectura visual; el texto completo supera el límite de narración local.');
    return {title:metadata.title||fallbackTitle(file),content:allowVisualOnly&&!pieces.length?'':boundedContent(pieces.join('\n\n')),format:'pdf',structure:visualTextLimit?null:pdfBlocks(structuredPages),metadata,warnings};
}
function rethrowPdfExtractionError(error,timedout,aborted,signal){
    if(error instanceof BookImportError)throw error;
    if(timedout)fail('TIMEOUT','El PDF tardó demasiado en procesarse. Prueba un archivo más pequeño.',error);
    if(aborted||signal?.aborted)fail('CANCELLED','Importación cancelada.',error);
    if(error?.name==='PasswordException')fail('PROTECTED','El PDF está cifrado o tiene contraseña; esta versión no abre documentos protegidos.',error);
    fail('PDF_INVALID','No se pudo leer el PDF. Comprueba que esté completo y tenga texto seleccionable.',error);
}
async function pdfRecord(data,file,{signal,onProgress,allowVisualOnly=false}){
  // The PDF signature must be present near the beginning; a PDF.js data
  // argument is used instead of a URL, with all supplemental resources pinned.
  if(!txtDecoder.decode(data.subarray(0,Math.min(1024,data.length))).includes('%PDF-'))
    fail('FORMAT','El archivo seleccionado no tiene un encabezado PDF válido.');
  let task,timeout,aborted=false,timedout=false;
  const abort=()=>{aborted=true;task?.destroy().catch(()=>{});};
  signal?.addEventListener('abort',abort,{once:true});
  try{
    cancelIfNeeded(signal);
    const opened=await openLocalPdfDocument(data),pdfjs=opened.pdfjs;
    task=opened.task;
    cancelIfNeeded(signal);
    timeout=setTimeout(()=>{timedout=true;task?.destroy().catch(()=>{});},limit.pdfTimeoutMs);
    const doc=await task.promise;
    cancelIfNeeded(signal);
    if(doc.numPages>limit.pdfPages)fail('PAGES_LIMIT','El PDF supera '+limit.pdfPages+' páginas; divide el archivo en secciones.');
    // Respect PDF copy restrictions. No password attempts and no permission
    // bypass even on documents with an empty user password.
    await checkPdfCopyPermissions(doc,pdfjs);
    const metadata=await extractionMetadata(doc,signal,()=>timedout);
    const {pieces,structuredPages,visualTextLimit,pagesWithoutText}=await extractPdfPages(doc,{signal,onProgress,allowVisualOnly,isTimedOut:()=>timedout});
    return buildPdfRecord(file,metadata,{pieces,structuredPages,visualTextLimit,pagesWithoutText},allowVisualOnly);
  }catch(error){
    rethrowPdfExtractionError(error,timedout,aborted,signal);
  }finally{
    clearTimeout(timeout);
    signal?.removeEventListener('abort',abort);
    try{await task?.destroy()}catch{}
  }
}

// Validate central-directory limits before decompressing; specifically reject
// encrypted, segmented and ZIP64 files. Nothing is extracted to disk.
function epubZipDirectory(n,u16,u32){
  let e=-1;
  for(let i=n-22;i>=Math.max(0,n-65557);i--){
    if(u32(i)===0x06054b50 && i+22+u16(i+20)===n){e=i;break;}
  }
  if(e<0)fail('EPUB_INVALID','No se encontró el directorio central del EPUB.');
  const count=u16(e+10),centralSize=u32(e+12),offset=u32(e+16);
  if(u16(e+4)||u16(e+6)||u16(e+8)!==count||count===65535||centralSize===0xffffffff||offset===0xffffffff)
    fail('EPUB_INVALID','El EPUB usa un formato ZIP segmentado o ZIP64 no compatible.');
  if(!count || count>limit.epubEntries || offset+centralSize>e)fail('EPUB_LIMIT','El EPUB contiene demasiadas entradas o un directorio inválido.');
 return {e,count,centralSize,offset};
}
function verifyZip(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),n=bytes.length;
  if(n<22)fail('EPUB_INVALID','El EPUB está incompleto o no es un archivo ZIP.');
  const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
  const {e,count,centralSize,offset}=epubZipDirectory(n,u16,u32);
  let p=offset;
  for(let i=0;i<count;i++){
    if(p+46>e||u32(p)!==0x02014b50)fail('EPUB_INVALID','El directorio del EPUB está dañado.');
    if(u16(p+8)&(1|64|8192))fail('PROTECTED','El EPUB contiene entradas protegidas/cifradas.');
    if(![0,8].includes(u16(p+10))||u32(p+20)===0xffffffff||u32(p+24)===0xffffffff)fail('EPUB_INVALID','El EPUB incluye compresión o ZIP64 no compatible.');
    p+=46+u16(p+28)+u16(p+30)+u16(p+32);
    if(p>offset+centralSize)fail('EPUB_INVALID','El directorio del EPUB está dañado.');
  }
}
const allowedMarkup=/(?:\.(?:xml|opf|ncx|xhtml|html|htm|txt)|^mimetype)$/i;
function safeZipPath(name){
  return typeof name==='string'&&name.length<=512&&!/[\\:\u0000-\u001F]/.test(name)&&!name.startsWith('/')&&!name.split('/').includes('..');
}
function decodeXml(bytes){
  // EPUB requires XML UTF-8/UTF-16; reject entity declarations and remove only
  // harmless external DTD declaration without resolving a single remote URI.
  let s;
  if(bytes[0]===0xff&&bytes[1]===0xfe)s=new TextDecoder('utf-16le',{fatal:true}).decode(bytes);
  else if(bytes[0]===0xfe&&bytes[1]===0xff)s=new TextDecoder('utf-16be',{fatal:true}).decode(bytes);
  else s=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
  s=s.replace(/^\uFEFF/,'');
  if(/<!ENTITY\b/i.test(s)||/<!DOCTYPE[^>]*\[/i.test(s))fail('EPUB_INVALID','El EPUB incluye declaraciones XML no compatibles.');
  s=s.replace(/<!DOCTYPE[^>]*>/gi,'');
  // The common XHTML named entities below are made local for older EPUB2
  // documents that expected an external DTD. No network lookup.
  const entities={nbsp:'160',shy:'173',ndash:'8211',mdash:'8212',hellip:'8230',ldquo:'8220',rdquo:'8221',lsquo:'8216',rsquo:'8217',laquo:'171',raquo:'187',copy:'169',reg:'174',trade:'8482',bull:'8226',middot:'183',aacute:'225',eacute:'233',iacute:'237',oacute:'243',uacute:'250',ntilde:'241',uuml:'252',Aacute:'193',Eacute:'201',Iacute:'205',Oacute:'211',Uacute:'218',Ntilde:'209',Uuml:'220',iexcl:'161',iquest:'191'};
  return s.replace(/&([A-Za-z][A-Za-z0-9]+);/g,(match,n)=>entities[n]?'&#'+entities[n]+';':match);
}
function parseXml(bytes,label){
  if(!bytes)fail('EPUB_INVALID','No se encontró '+label+' en el EPUB.');
  try{
    const doc=new DOMParser().parseFromString(decodeXml(bytes),'application/xml');
    if(doc.documentElement?.localName==='parsererror'||doc.getElementsByTagNameNS('*','parsererror').length)
      fail('EPUB_INVALID','El documento '+label+' no es XML/XHTML válido.');
    return doc;
  }catch(error){if(error instanceof BookImportError)throw error;fail('EPUB_INVALID','No se pudo interpretar '+label+'.',error)}
}
function nodes(doc,name){return Array.from(doc.getElementsByTagNameNS('*',name))}
function normalizeArchiveParts(opfPath,decoded){
  const parts=decoded.startsWith('/')?[]:opfPath.split('/').slice(0,-1);
  for(const part of decoded.split('/')){
    if(!part||part==='.')continue;
    if(part==='..'){
      if(!parts.length)fail('EPUB_INVALID','El EPUB apunta fuera del archivo.');
      parts.pop();
    }else parts.push(part);
  }
  const result=parts.join('/');
  if(!safeZipPath(result))fail('EPUB_INVALID','La ruta de capítulo no es válida.');
  return result;
}function resolveArchivePath(opfPath,href){
  if(!href||/[\\\u0000-\u001F]/.test(href)||/^([a-z][a-z\d+.-]*:|\/\/)/i.test(href))
    fail('EPUB_INVALID','El EPUB apunta a contenido externo o a una ruta no permitida.');
  const raw=href.split('#')[0].split('?')[0];
  if(!raw) return opfPath;
  let decoded;
  try{decoded=decodeURIComponent(raw)}catch{fail('EPUB_INVALID','El EPUB contiene una ruta codificada inválida.')}
  if(!decoded||/[\\:\u0000-\u001F]/.test(decoded)||decoded.startsWith('//'))fail('EPUB_INVALID','Ruta de capítulo no permitida.');
  return normalizeArchiveParts(opfPath,decoded);
}

const skipTags=new Set(['script','style','link','iframe','object','embed','audio','video','source','svg','math','nav','head','template','noscript']);
const blockTags=new Set(['p','div','section','article','blockquote','h1','h2','h3','h4','h5','h6','li','ul','ol','dl','dt','dd','table','tr','pre','br','hr','figure','figcaption','address']);
function appendBodyElement(node,after,chunks,stack){
    if(node.nodeType!==1)return;
    const tag=String(node.localName||'').toLowerCase();
    if(hiddenReadingElement(node,tag))return;
    if(after){if(blockTags.has(tag))chunks.push('\n\n');return}
    if(blockTags.has(tag))chunks.push('\n\n');
    if(tag==='br'||tag==='hr')return;
    stack.push({node,after:true});
    const children=node.childNodes;
    for(let i=children.length-1;i>=0;i--)stack.push({node:children[i],after:false});
}
function extractBody(doc){
  const body=nodes(doc,'body')[0]||doc.documentElement;
  const chunks=[];
  const stack=[{node:body,after:false}];
  let seen=0,rawChars=0;
  while(stack.length){
    const {node,after}=stack.pop();
    if(++seen>200_000)fail('EPUB_LIMIT','Un capítulo contiene demasiados nodos de marcado.');
    if(node.nodeType===3||node.nodeType===4){const v=node.nodeValue||'';rawChars+=v.length;if(rawChars>limit.epubTextEntryBytes)fail('EPUB_LIMIT','Un capítulo contiene demasiado texto.');chunks.push(v.replace(/\s+/g,' '));continue}
    appendBodyElement(node,after,chunks,stack);
  }
  return normalized(chunks.join('').replace(/ {2,}/g,' '));
}
function hiddenReadingElement(node,tag){
 if(skipTags.has(tag)||node.hasAttribute('hidden')||node.getAttribute('aria-hidden')==='true')return true;
 if(!node.hasAttribute('style'))return false;
 // Consult only an inert CSS declaration, never attach book DOM/styles or
 // resolve a stylesheet/URL. CSS cascade/class visibility is not evaluated.
 const css=node.style||document.createElement('span').style;
 if(!node.style)css.cssText=node.getAttribute('style');
 const display=css.getPropertyValue('display').trim().toLowerCase();
 const visibility=css.getPropertyValue('visibility').trim().toLowerCase();
 const content=css.getPropertyValue('content-visibility').trim().toLowerCase();
 return display==='none'||visibility==='hidden'||visibility==='collapse'||content==='hidden';
}
function semanticType(node){
 const type=node.getAttributeNS?.('http://www.idpf.org/2007/ops','type')||node.getAttribute?.('epub:type')||'';
 const tokens=type.split(/\s+/);
 if(tokens.includes('noteref'))return 'reference';
 if(tokens.includes('pagebreak'))return 'page-number';
 if(tokens.includes('footnote')||tokens.includes('endnote'))return 'note';
 return null;
}
const semanticTag=node=>String(node.localName||'').toLowerCase();
function createSemanticBudget(sourceRef){
 const result=[];let seen=0,chars=0,emitted=0;
 const visit=()=>{if(++seen>200_000)fail('EPUB_LIMIT','Un capítulo contiene demasiados nodos semánticos.');};
 const readText=node=>{visit();const text=node.nodeValue||'';chars+=text.length;if(chars>limit.epubTextEntryBytes)fail('EPUB_LIMIT','Un capítulo contiene demasiado texto semántico.');return text;};
 const emit=(kind,text)=>{
  if(!text?.trim())return;
  emitted+=text.length+2;
  if(emitted>limit.extractedChars||result.length>=200_000)fail('TEXT_LIMIT','El EPUB supera el límite de estructura semántica.');
  result.push({kind,text,sourceRef});
 };
 return {result,visit,readText,emit};
}
function pushSemanticChildren(stack,node){for(let i=node.childNodes.length-1;i>=0;i--)stack.push(node.childNodes[i]);}
// DOMParser documents are inert; never copy document nodes into the live reader.
// Nested notes/page markers are queued once, not included in the enclosing text.
function collectSemanticText(node,budget){
 const pending=[],chunks=[],nested=[];pushSemanticChildren(pending,node);
 while(pending.length){
  const child=pending.pop();
  if(child.nodeType===3||child.nodeType===4){chunks.push(budget.readText(child));continue;}
  if(child.nodeType!==1)continue;
  const tag=semanticTag(child),kind=semanticType(child);
  if(hiddenReadingElement(child,tag)||kind==='reference'){budget.visit();continue;}
  if(kind==='note'||kind==='page-number'){nested.push(child);continue;}
  budget.visit();if(tag==='br'||tag==='hr'){chunks.push(' ');continue;}
  pushSemanticChildren(pending,child);
 }
 return {text:chunks.join(''),nested};
}
function semanticBlockKind(tag,kind){
 if(kind==='page-number'||kind==='note')return kind;
 if(/^h[1-6]$/.test(tag))return 'heading';
 return ['p','li','blockquote','figcaption'].includes(tag)?'paragraph':null;
}
function emitSemanticBlock(node,kind,budget,stack){
 const {text,nested}=collectSemanticText(node,budget);
 budget.emit(kind,kind==='page-number'&&!text.trim()?node.getAttribute('title'):text);
 for(let i=nested.length-1;i>=0;i--)stack.push({node:nested[i]});
}
function queueLooseSemantic(node,budget,stack){
 // Preserve text runs and child order without recursively descending nesting.
 const ordered=[];let loose='';
 const flush=()=>{if(loose.trim())ordered.push({loose});loose='';};
 for(const child of node.childNodes){
  if(child.nodeType===3||child.nodeType===4)loose+=budget.readText(child);
  else if(child.nodeType===1){flush();ordered.push({node:child});}
 }
 flush();for(let i=ordered.length-1;i>=0;i--)stack.push(ordered[i]);
}
function epubSemantic(doc,sourceRef){
 const root=nodes(doc,'body')[0]||doc.documentElement,budget=createSemanticBudget(sourceRef),stack=[{node:root}];
 while(stack.length){
  const item=stack.pop();
  if(item.loose!==undefined){budget.emit('paragraph',item.loose);continue;}
  const node=item.node;if(node.nodeType!==1)continue;
  budget.visit();const tag=semanticTag(node),kind=semanticType(node);
  if(hiddenReadingElement(node,tag)||kind==='reference')continue;
  const block=semanticBlockKind(tag,kind);
  if(block)emitSemanticBlock(node,block,budget,stack);
  else queueLooseSemantic(node,budget,stack);
 }
 return budget.result;
}
let zipLoading;
function inflateEpubMarkup(bytes,unzipSync,signal){
    let totalInflated=0;
    const seen=new Set();
    const z=unzipSync(bytes,{filter:entry=>{
      cancelIfNeeded(signal);
      const name=entry.name;
      if(!safeZipPath(name)||seen.has(name))fail('EPUB_INVALID','El EPUB tiene rutas o entradas duplicadas no permitidas.');
      seen.add(name);
      if(/^META-INF\/(?:encryption|rights)\.xml$/i.test(name))fail('PROTECTED','El EPUB contiene información de cifrado o DRM; usa una edición sin restricciones.');
      if(!allowedMarkup.test(name)||name.endsWith('/'))return false;
      if(entry.compression===0 && entry.size!==entry.originalSize)fail('EPUB_INVALID','El EPUB declara tamaños inconsistentes.');
      if(entry.originalSize>limit.epubTextEntryBytes)fail('EPUB_LIMIT','Un capítulo del EPUB supera el límite permitido.');
      totalInflated+=entry.originalSize;
      if(totalInflated>limit.epubTotalTextBytes)fail('EPUB_LIMIT','El EPUB descomprimido supera el límite de texto.');
      return true;
    }});
 return z;
}
async function inflateEpubRangeMarkup(archive,signal){
 const z=Object.create(null);let total=0;
 for(const entry of archive.entries){
  cancelIfNeeded(signal);const name=entry.name;
  if(!safeZipPath(name))fail('EPUB_INVALID','El EPUB tiene rutas no permitidas.');
  if(/^META-INF\/(?:encryption|rights)\.xml$/i.test(name))fail('PROTECTED','El EPUB contiene información de cifrado o DRM; usa una edición sin restricciones.');
  if(!allowedMarkup.test(name)||name.endsWith('/'))continue;
  if(entry.expanded>limit.epubTextEntryBytes)fail('EPUB_LIMIT','Un capítulo del EPUB supera el límite permitido.');
  total+=entry.expanded;if(total>limit.epubTotalTextBytes)fail('EPUB_LIMIT','El EPUB descomprimido supera el límite de texto.');
  z[name]=await archive.readEntry(entry,{signal});
 }
 return z;
}
function epubMetadata(metaRoot){
    const metadata={title:boundedName(nodes(metaRoot,'title')[0]?.textContent),author:boundedName(nodes(metaRoot,'creator').map(n=>n.textContent).join(', ')),language:boundedName(nodes(metaRoot,'language')[0]?.textContent,36)};
 return metadata;
}
function readEpubPackage(z){
    if(!z['mimetype']||txtDecoder.decode(z.mimetype).trim()!=='application/epub+zip')
      fail('EPUB_INVALID','No se encontró un tipo de archivo EPUB válido.');
    const container=parseXml(z['META-INF/container.xml'],'META-INF/container.xml');
    const rootPath=nodes(container,'rootfile').find(n=>n.getAttribute('media-type')==='application/oebps-package+xml')?.getAttribute('full-path')||nodes(container,'rootfile')[0]?.getAttribute('full-path');
    if(!rootPath||!safeZipPath(rootPath))fail('EPUB_INVALID','El EPUB carece de un paquete OPF válido.');
    const opf=parseXml(z[rootPath],rootPath);
    const metaRoot=nodes(opf,'metadata')[0]||opf;
    const metadata=epubMetadata(metaRoot);
    const manifest=nodes(opf,'manifest')[0],spine=nodes(opf,'spine')[0];
    if(!manifest||!spine)fail('EPUB_INVALID','El EPUB no declara manifiesto y orden de lectura.');
    const manifestMap=new Map(nodes(manifest,'item').map(n=>[n.getAttribute('id'),n]));
    if(manifestMap.size!==nodes(manifest,'item').length)fail('EPUB_INVALID','Identificadores duplicados en el manifiesto EPUB.');
    const items=nodes(spine,'itemref').filter(n=>n.getAttribute('linear')!=='no');
    if(!items.length||items.length>limit.epubEntries)fail('EPUB_INVALID','El EPUB no contiene un orden de lectura válido.');
 return {rootPath,metaRoot,metadata,manifest,manifestMap,items,spine};
}
async function readEpubChapters(z,rootPath,manifestMap,items,{signal,onProgress}){
    const parts=[],semantic=[];let contentChars=0,semanticChars=0,chapters=0;
    const appendSemantic=blocks=>{for(const block of blocks){
      semanticChars+=String(block.text||'').length+2;
      if(semanticChars>limit.extractedChars||semantic.length>=200_000)fail('TEXT_LIMIT','El EPUB supera el límite de estructura semántica.');
      semantic.push(block);
    }};
    const warnings=[];
    for(let i=0;i<items.length;i++){
      cancelIfNeeded(signal);
      const item=manifestMap.get(items[i].getAttribute('idref'));
      if(!item)fail('EPUB_INVALID','No se encontró un capítulo en el manifiesto.');
      const type=item.getAttribute('media-type')||'';
      if(!['application/xhtml+xml','text/html','text/plain'].includes(type)){
        warnings.push('Se omitió una sección no textual del EPUB.');continue;
      }
      const pathname=resolveArchivePath(rootPath,item.getAttribute('href'));
      const chapter=z[pathname];
      if(!chapter)fail('EPUB_INVALID','No se encontró un capítulo local: '+pathname);
      let part;
      if(type==='text/plain'){part=normalized(decodeText(chapter,warnings));ensureNotBinary(part);appendSemantic(documentFromText(part).blocks)}
      else {const doc=parseXml(chapter,pathname);part=extractBody(doc);appendSemantic(epubSemantic(doc,pathname));}
      if(part){contentChars+=part.length+2;if(contentChars>limit.extractedChars)fail('TEXT_LIMIT','El EPUB supera el límite local de texto. Divide el archivo en secciones.');parts.push(part);chapters++}
      progress(onProgress,i+1,items.length);
      // Yield to the event loop between chapters to keep mobile UI responsive.
      if(i%8===7)await new Promise(resolve=>setTimeout(resolve,0));
    }
 return {parts,semantic,warnings,chapters};
}
function epubCoverItem(metaRoot,manifest,manifestMap){
 const epub2Id=nodes(metaRoot,'meta').find(n=>n.getAttribute('name')==='cover')?.getAttribute('content');
 return nodes(manifest,'item').find(n=>String(n.getAttribute('properties')||'').split(/\s+/).includes('cover-image'))||manifestMap.get(epub2Id);
}
function readEpubCover(bytes,unzipSync,{rootPath,metaRoot,manifest,manifestMap,warnings}){
    let embeddedCover=null;
    const coverItem=epubCoverItem(metaRoot,manifest,manifestMap);
    if(coverItem){
      try{
        const mime=coverItem.getAttribute('media-type'),path=resolveArchivePath(rootPath,coverItem.getAttribute('href'));
        if(!['image/jpeg','image/png','image/webp'].includes(mime))throw Error('unsupported image');
        const coverZip=unzipSync(bytes,{filter:entry=>entry.name===path && entry.originalSize>0&&entry.originalSize<=5*1024*1024});
        const payload=coverZip[path];if(payload?.length&&payload.length<=5*1024*1024)embeddedCover=new Blob([payload],{type:mime});else throw Error('cover size');
      }catch{warnings.push('La portada integrada del EPUB no se pudo cargar.');}
    }
 return embeddedCover;
}
async function readEpubRangeCover(archive,{rootPath,metaRoot,manifest,manifestMap,warnings},signal){
 const item=epubCoverItem(metaRoot,manifest,manifestMap);
 if(!item)return null;
 try{
  const mime=item.getAttribute('media-type'),path=resolveArchivePath(rootPath,item.getAttribute('href')),entry=archive.entries.find(e=>e.name===path);
  if(!['image/jpeg','image/png','image/webp'].includes(mime)||!entry||entry.expanded<1||entry.expanded>5*1024*1024)throw Error('cover bound');
  return new Blob([await archive.readEntry(entry,{signal})],{type:mime});
 }catch(error){cancelIfNeeded(signal);warnings.push('La portada integrada del EPUB no se pudo cargar.');return null;}
}
function epubResult(file,metadata,{parts,semantic,warnings,chapters},embeddedCover){
 metadata.chapters=chapters;const content=parts.join('\n\n');
 return {title:metadata.title||fallbackTitle(file),content:boundedContent(content),format:'epub',structure:semantic.length?documentFromBlocks(semantic,'epub'):documentFromText(content,'epub'),metadata,warnings:[...new Set(warnings)],...(embeddedCover?{embeddedCover}:{})};
}
async function openEpubRangePackage(source,signal,maxEntryBytes=5*1024*1024){
 if(!Number.isSafeInteger(source?.size)||source.size<22||source.size>120*1024*1024||typeof source.read!=='function')fail('EPUB_LIMIT','Origen EPUB fuera de límite.');
 const {Inflate,strFromU8}=await import('./vendor/fflate/index.mjs');
 const archive=await openZipRanges(source,{Inflate,decodeName:strFromU8,signal,maxEntries:limit.epubEntries,maxEntryBytes});
 const z=await inflateEpubRangeMarkup(archive,signal),pkg=readEpubPackage(z);
 return {archive,z,pkg};
}
/** Read only the declared front cover from an exact, owner-bound EPUB range source. */
export async function readEpubEmbeddedCover(source,{signal}={}){
 try{const {archive,pkg}=await openEpubRangePackage(source,signal,22*1024*1024);
  return await readEpubRangeCover(archive,{...pkg,warnings:[]},signal);
 }catch(error){rethrowEpubRange(error,signal);}
}
async function rangeEpubText(file,archive,z,pkg,signal,onProgress){
 const chapters=await readEpubChapters(z,pkg.rootPath,pkg.manifestMap,pkg.items,{signal,onProgress});
 const cover=await readEpubRangeCover(archive,{...pkg,warnings:chapters.warnings},signal);
 return epubResult(file,pkg.metadata,chapters,cover);
}
function rethrowEpubRange(error,signal){
 if(error instanceof BookImportError)throw error;
 if(signal?.aborted)fail('CANCELLED','Importación cancelada.',error);
 if(error?.code==='ZIP_PROTECTED')fail('PROTECTED','El EPUB contiene entradas protegidas/cifradas.',error);
 fail('EPUB_INVALID','No se pudo abrir el EPUB. Comprueba que esté íntegro y no tenga DRM.',error);
}
export async function readEpubRangeSource(source,file,{signal,onProgress}={}){
 try{const {archive,z,pkg}=await openEpubRangePackage(source,signal);return await rangeEpubText(file,archive,z,pkg,signal,onProgress);}catch(error){rethrowEpubRange(error,signal);}
}
const fixedImageType=/^image\/(?:jpeg|png|webp)$/;
const fixedImageExt=/\.(?:jpe?g|png|webp)$/i;
function isFixedPackage(pkg){return nodes(pkg.metaRoot,'meta').some(n=>n.getAttribute('property')==='rendition:layout'&&n.textContent.trim()==='pre-paginated');}
function imageFromSpine(pkg,z,ref){
 const item=pkg.manifestMap.get(ref.getAttribute('idref'));if(!item)fail('EPUB_INVALID','Página EPUB fuera del manifiesto.');
 const path=resolveArchivePath(pkg.rootPath,item.getAttribute('href')),type=item.getAttribute('media-type')||'';
 if(fixedImageType.test(type)&&fixedImageExt.test(path))return path;
 if(!['application/xhtml+xml','text/html'].includes(type))fail('EPUB_INVALID','Página EPUB fija no compatible.');
 const doc=parseXml(z[path],path),body=nodes(doc,'body')[0],images=nodes(doc,'img');
 if(!body||images.length!==1||body.textContent.trim())fail('EPUB_INVALID','EPUB fijo complejo: requiere composición completa.');
 const source=resolveArchivePath(path,images[0].getAttribute('src'));if(!fixedImageExt.test(source))fail('EPUB_INVALID','Imagen del EPUB no compatible.');return source;
}
function fixedPageEntries(archive,z,pkg){
 const byName=new Map(archive.entries.map(entry=>[entry.name,entry]));let total=0;
 if(pkg.items.length>1000)fail('EPUB_LIMIT','Demasiadas páginas gráficas.');
 return pkg.items.map(ref=>{const path=imageFromSpine(pkg,z,ref),entry=byName.get(path);if(!entry||entry.expanded<1||entry.expanded>22*1024*1024)fail('EPUB_INVALID','Imagen EPUB incompleta.');total+=entry.expanded;if(total>400*1024*1024)fail('EPUB_LIMIT','EPUB gráfico demasiado grande.');return entry;});
}
async function indexFixedPages(archive,entries,decode,signal){
 const pages=[];for(const entry of entries){cancelIfNeeded(signal);const page=await decode(entry.name,await archive.readEntry(entry,{signal}));pages.push(Object.freeze({name:page.name,width:page.width,height:page.height}));}return Object.freeze(pages);
}
function lazyFixedReader(source,archive,entries,pages,decode){
 const owner=new AbortController();let queue=Promise.resolve();
 async function load(index,signal){
  if(!Number.isInteger(index)||!entries[index])fail('EPUB_INVALID','Página EPUB no válida.');
  cancelIfNeeded(owner.signal);cancelIfNeeded(signal);const request=new AbortController(),abort=()=>request.abort();
  owner.signal.addEventListener('abort',abort,{once:true});signal?.addEventListener('abort',abort,{once:true});
  try{const page=await decode(entries[index].name,await archive.readEntry(entries[index],{signal:request.signal}));cancelIfNeeded(request.signal);const expected=pages[index];if(page.width!==expected.width||page.height!==expected.height)fail('EPUB_INVALID','Dimensiones de página EPUB cambiaron.');return page;}
  finally{owner.signal.removeEventListener('abort',abort);signal?.removeEventListener('abort',abort);}
 }
 return Object.freeze({pages,getPage(index,{signal}={}){const result=queue.then(()=>load(index,signal));queue=result.catch(()=>{});return result;},close(){owner.abort();return source.close();}});
}
/** Exact native range EPUB: reflow semantic content or spine-ordered fixed pages. */
export async function inspectNativeEpub(source,book,{signal,metadataOnly=false}={}){
 try{
  const {archive,z,pkg}=await openEpubRangePackage(source,signal,22*1024*1024),file={name:book.title+'.epub'};
  if(!isFixedPackage(pkg))return {kind:'text',record:await rangeEpubText(file,archive,z,pkg,signal)};
  const entries=fixedPageEntries(archive,z,pkg),record={title:pkg.metadata.title||fallbackTitle(file),format:'epub',content:'',metadata:{...pkg.metadata,pages:entries.length,direction:pkg.spine.getAttribute('page-progression-direction')==='rtl'?'rtl':'ltr'}};
  if(metadataOnly)return {kind:'graphic',record};
  const {decodeComicPage}=await import('./comic-library.mjs'),pages=await indexFixedPages(archive,entries,decodeComicPage,signal);
  return {kind:'graphic',record,reader:lazyFixedReader(source,archive,entries,pages,decodeComicPage)};
 }catch(error){rethrowEpubRange(error,signal);}
}
async function epubRecord(bytes,file,{signal,onProgress}){
  verifyZip(bytes);
  try{
    zipLoading??=import('./vendor/fflate/index.mjs').catch(error=>{zipLoading=null;throw error});
    const {unzipSync}=await zipLoading;
    cancelIfNeeded(signal);
    const z=inflateEpubMarkup(bytes,unzipSync,signal);
    const {rootPath,metaRoot,metadata,manifest,manifestMap,items}=readEpubPackage(z);
    const chapters=await readEpubChapters(z,rootPath,manifestMap,items,{signal,onProgress});
    const embeddedCover=readEpubCover(bytes,unzipSync,{rootPath,metaRoot,manifest,manifestMap,warnings:chapters.warnings});
    return epubResult(file,metadata,chapters,embeddedCover);
  }catch(error){
    if(error instanceof BookImportError)throw error;
    if(signal?.aborted)fail('CANCELLED','Importación cancelada.',error);
    fail('EPUB_INVALID','No se pudo abrir el EPUB. Comprueba que esté íntegro y no tenga DRM.',error);
  }
}
/** @param {File} file Browser-selected binary. @returns {Promise<{title:string,content:string,format:string,metadata:object,warnings:string[]}>} */
export async function readLocalBook(file,options={}){
  if(!file||typeof file.arrayBuffer!=='function')fail('FILE_REQUIRED','Selecciona un archivo local.');
  cancelIfNeeded(options.signal);
  const type=detectType(file),max=limit[type+'Bytes'];
  if(!Number.isFinite(file.size)||file.size<1)fail('EMPTY','El archivo está vacío.');
  if(file.size>max)fail('SIZE_LIMIT','El archivo supera '+prettySize(max)+' para '+type.toUpperCase()+'.');
  if(type==='pdf'&&options.deferPdf)return pdfMetadataRecord(file,options);
  let bytes;
  try{bytes=new Uint8Array(await file.arrayBuffer())}
  catch(error){fail('READ_ERROR','No se pudo leer el archivo local.',error)}
  cancelIfNeeded(options.signal);
  if(!bytes.length)fail('EMPTY','El archivo está vacío.');
  if(bytes.length>max)fail('SIZE_LIMIT','El archivo supera '+prettySize(max)+'.');
  if(type==='txt')return textRecord(bytes,file);
  if(type==='pdf')return pdfRecord(bytes,file,options);
  return epubRecord(bytes,file,options);
}
