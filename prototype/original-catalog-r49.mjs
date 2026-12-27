import {normalizeRemote,opaque,safeText,MAX_ENTRIES} from './library-catalog-r49.mjs';
// V2 protocol: explicit metadata scan, one request at a time. Existing v1
// bridge can expose a PDF metadata list, but never initiates a download alone.
const TOKEN=/^\/__native_drive\/[a-f0-9]{32}$/;
const limits={pdf:64*1024**2,epub:25*1024**2,cbz:120*1024**2,cbr:120*1024**2,txt:1_000_000};
const mimes={pdf:'application/pdf',epub:'application/epub+zip',cbz:'application/vnd.comicbook+zip',cbr:'application/vnd.comicbook-rar',txt:'text/plain'};
export function createOriginalCatalog({importBook,alreadyImported,onImported,onStateChange,onCatalogComplete,onRemoteSessionCleared},host=window){
 const api=()=>host.BookhavenAndroid;
 const supportsV2=()=>typeof api()?.refreshOriginalLibraryV2==='function'&&typeof api()?.importOriginalBook==='function';
 let protocol=supportsV2()?2:1,wifiOnly=false,mobileAuthorized=false,boundWifi=false,networkPaused=false;
 let connected=false,phase='idle',catalogStatus='idle',message='',catalog=[],folders=[],pending=[],current=null,batch=null,last=null,requested=null,queue=[],paused=false,cancelled=false,scanToken=0;
 let activeRead=null,committing=false,lastGeneration=null;
 const seenFolders=new Set(),seenBooks=new Set(),seenPages=new Set();
 const progressState=()=>{const progress=batch||last||{};return {total:progress.total||0,done:progress.done||0,imported:progress.imported||0,duplicates:progress.duplicates||0,failed:progress.failed||0,cancelled:progress.cancelled||0,lastError:progress.lastError||''};};
 const state=()=>({connected,phase,busy:phase!=='idle'||!!batch,catalogCount:catalog.length,scannedFolders:folders.length,message,catalogStatus,version:protocol,...progressState(),currentTitle:requested?.title||'',paused,pauseRequested:paused,networkPaused,wifiOnly,pendingBytes:queue.reduce((n,b)=>n+b.size,0),remaining:queue.length,cancelRequested:cancelled});
 const emit=()=>{try{onStateChange?.(state());}catch{}};
 function stopScan(reason,result='complete'){
 phase='idle';current=null;pending=[];message=reason;catalogStatus=result;
 if(result==='complete'&&protocol===2)try{onCatalogComplete?.(catalog.slice());}catch{message+=' · No se pudieron actualizar los metadatos locales.';catalogStatus='partial';}
 emit();
 }
 function requestPage(){
 if(phase!=='refreshing')return;
 if(!pending.length){stopScan('Catálogo disponible · '+catalog.length+' archivo(s).');return;}
 const next=pending.shift();if(phase!=='refreshing')return;
 const pageKey=next.folder+'\n'+next.cursor;if(seenPages.has(pageKey)){stopScan('El catálogo repitió una página. Resultado parcial.','partial');return;}
 seenPages.add(pageKey);current=next;
 try{api().refreshOriginalLibraryV2(next.folder,next.cursor);}catch{stopScan('No se pudo consultar el catálogo.',catalog.length?'partial':'error');}
 }
 function beginScan(){protocol=2;phase='refreshing';catalogStatus='scanning';message='Consultando metadatos de Drive…';pending=[{folder:'',cursor:'',path:[]}];current=null;catalog=[];folders=[];seenFolders.clear();seenBooks.clear();seenPages.clear();emit();requestPage();}
 function startSync(){
 if(state().busy)return false;last=null;cancelled=false;paused=false;
 if(typeof api()?.connectOriginalLibraryV2!=='function'&&!api()?.connectOriginalLibrary){message='Disponible en la aplicación Android.';catalogStatus='error';emit();return false;}
 scanToken++;catalog=[];folders=[];catalogStatus='scanning';phase=connected?'refreshing':'connecting';message=connected?'Consultando metadatos…':'Conectando Drive…';emit();
 try{if(connected){if(supportsV2())beginScan();else api().refreshOriginalLibrary();}else if(supportsV2()&&typeof api().connectOriginalLibraryV2==='function')api().connectOriginalLibraryV2();else api().connectOriginalLibrary();return true;}catch{stopScan('No se pudo conectar Drive.','error');return false;}
 }
 function legacyCatalog(data){
 protocol=1;
 const seen=new Set();catalog=[];
 for(const b of Array.isArray(data.books)?data.books.slice(0,200):[]){
 const title=safeText(b?.title),id=b?.id;if(!opaque(id)||!title||seen.has(id))continue;seen.add(id);
 catalog.push({id,title,format:'pdf',size:0,modifiedTime:'legacy-v1',theme:safeText(b.theme,80),path:[],legacy:true});
 }
 connected=true;stopScan('Catálogo PDF anterior · tamaño y versión no disponibles.','legacy');
 }
 function appendCatalogBooks(data){
 for(const raw of data.books){
 const b=normalizeRemote(raw,current.path);if(!b||seenBooks.has(b.id))continue;seenBooks.add(b.id);catalog.push(b);
 if(catalog.length>=MAX_ENTRIES){stopScan('Catálogo parcial: límite de '+MAX_ENTRIES+' registros.','partial');return false;}
 }
 return true;
 }
 function appendCatalogFolders(data){
 for(const raw of data.folders){
 const id=raw?.id,title=safeText(raw?.title);
 if(!opaque(id)||!title||seenFolders.has(id))continue;seenFolders.add(id);
 const path=[...current.path,{id,title}];folders.push({id,title,path});
 if(path.length<=12&&folders.length<=2000)pending.push({folder:id,cursor:'',path});
 else {stopScan('Catálogo parcial: límite de profundidad o carpetas.','partial');return false;}
 }
 return true;
 }
 function appendCatalogCursor(data){
 if(data.nextCursor!==null&&data.nextCursor!==undefined&&data.nextCursor!==''){
 if(!opaque(data.nextCursor,4096)){stopScan('Cursor de catálogo inválido.',catalog.length?'partial':'error');return false;}
 pending.unshift({...current,cursor:data.nextCursor});
 }
 return true;
 }
 function handlePage(data){
 if(phase!=='refreshing'||!current||String(data.folder||'')!==current.folder)return;
 if(!Array.isArray(data.folders)||!Array.isArray(data.books)||data.folders.length+data.books.length>50){stopScan('Respuesta de catálogo inválida.',catalog.length?'partial':'error');return;}
 if(!appendCatalogBooks(data)||!appendCatalogFolders(data)||!appendCatalogCursor(data))return;
 message='Consultando catálogo · '+catalog.length+' archivo(s)…';emit();const epoch=scanToken;queueMicrotask(()=>{if(epoch===scanToken)requestPage();});
 }
 function finish(){
 last=batch;batch=null;requested=null;queue=[];phase='idle';paused=false;cancelled=false;networkPaused=false;mobileAuthorized=false;boundWifi=false;
 message=last.imported+' guardado(s) sin conexión'+(last.duplicates?' · '+last.duplicates+' ya local(es)':'')+(last.failed?' · '+last.failed+' error(es)':'')+(last.cancelled?' · '+last.cancelled+' pendiente(s)':'')+(last.lastError?' · '+last.lastError:'');emit();
 }
 function fail(error){if(!batch||!requested)return;batch.failed++;batch.done++;batch.lastError=safeText(error,220);requested=null;phase='idle';emit();queueMicrotask(next);}
 function admitNextDownload(b,gate){
 if(gate.network==='offline'||gate.network!=='wifi'&&(wifiOnly||!mobileAuthorized||boundWifi)){queue.unshift(b);paused=true;networkPaused=true;mobileAuthorized=false;phase='paused';message=gate.network==='offline'?'Sin conexión. Descarga en pausa.':'Wi-Fi no disponible. Descarga en pausa.';emit();return false;}
 if(gate.bytes!=null&&b.size>gate.bytes){queue.unshift(b);batch.lastError='Espacio local insuficiente.';batch.cancelled+=queue.length;finish();return false;}
 boundWifi=gate.network==='wifi';if(boundWifi)mobileAuthorized=false;
 try{api()?.setOriginalWifiOnly?.(boundWifi||wifiOnly);}catch{queue.unshift(b);batch.lastError='No se pudo aplicar la preferencia de red.';batch.cancelled+=queue.length;finish();return false;}
 return true;
 }
 function requestNativeBook(b){
 try{if(protocol===2&&supportsV2()&&b.modifiedTime!=='legacy-v1')api().importOriginalBook(b.id,b.format,b.modifiedTime,b.size);else if(b.format==='pdf'&&typeof api()?.importOriginalPdf==='function')api().importOriginalPdf(b.id);else throw Error('Formato no disponible en esta conexión.');}catch(error){fail(error.message);}
 }
 function next(){
 if(!batch||phase!=='idle')return;
 if(cancelled||!connected){batch.cancelled+=queue.length;finish();return;}
 if(!queue.length){finish();return;}
 if(paused){phase='paused';message='Descargas en pausa.';emit();return;}
 const b=queue.shift();if(alreadyImported(b.id,b)){batch.duplicates++;batch.done++;queueMicrotask(next);return;}
 const gate=constraints();
 if(!admitNextDownload(b,gate))return;
 requested=b;phase='importing';message='Descargando '+b.title+'…';emit();
 requestNativeBook(b);
 }
 const canDownload=b=>b.importable!==false&&((protocol===2&&supportsV2())||b.format==='pdf'&&b.modifiedTime==='legacy-v1')&&!!limits[b.format]&&(b.modifiedTime==='legacy-v1'||b.size<=limits[b.format]);
 function constraints(){
 let network='unknown',bytes=null;
 try{const v=api()?.downloadNetworkState?.();if(['wifi','other','offline','unknown'].includes(v))network=v;}catch{}
 try{const v=Number(api()?.availableDownloadBytes?.());if(Number.isSafeInteger(v)&&v>=0)bytes=v;}catch{}
 return {network,bytes};
 }
 function admitBatch(gate,valid){
 if(wifiOnly&&gate.network!=='wifi'){message='Descarga detenida: no se confirmó Wi-Fi.';emit();return false;}
 if(gate.network==='offline'){message='Sin conexión: no se inició la descarga.';emit();return false;}
 if(gate.network!=='wifi'&&!mobileAuthorized){message='Confirma el uso de datos móviles.';emit();return false;}
 if(gate.bytes!=null&&valid.reduce((n,b)=>n+b.size,0)>gate.bytes){message='No hay espacio local suficiente para las descargas seleccionadas.';emit();return false;}

 return true;
 }
 function download(items,{wifiOnly:onlyWifi=false,allowMobile=false}={}){
 if(state().busy||!connected||!Array.isArray(items)||!items.length)return false;
 // Only entries returned by the current verified native catalog. A cached
 // metadata-only record must refresh first if the new session has no membership.
 const map=new Map(catalog.map(b=>[b.id,b]));const ids=new Set(items.map(b=>b.id));
 const valid=[...ids].map(id=>map.get(id)).filter(b=>b&&canDownload(b)&&!alreadyImported(b.id,b));
 if(!valid.length){message='No hay descargas elegibles en este catálogo. Actualízalo primero.';emit();return false;}
 const gate=constraints();wifiOnly=Boolean(onlyWifi);mobileAuthorized=Boolean(allowMobile)&&!wifiOnly;boundWifi=false;networkPaused=false;
 if(!admitBatch(gate,valid))return false;
 batch={total:valid.length,done:0,imported:0,duplicates:0,failed:0,cancelled:0,lastError:''};last=null;queue=valid;paused=false;cancelled=false;phase='idle';next();return true;
 }
 function validateNativeHeaders(response,b){
 const type=String(response.headers.get('content-type')||'').split(';')[0].toLowerCase(),declared=Number(response.headers.get('content-length')||0);
 if(!response.ok||type!==mimes[b.format]||!response.body||declared>limits[b.format])throw Error('Respuesta local inválida o demasiado grande.');
 return {type,declared};
 }
 async function readNativeBlob(response,b,type,declared){
 // The one-use native response comes from a size-checked disk file. When
 // length is declared and bound exactly, use the Blob fast path to avoid an
 // explicit array of JS chunks plus a second concatenation.
 let blob;
 if(Number.isSafeInteger(declared)&&declared>0){
   if(b.modifiedTime!=='legacy-v1'&&declared!==b.size)throw Error('Longitud anunciada no coincide con el catálogo.');
   blob=await response.blob();
 }else{
   const reader=response.body.getReader(),chunks=[];let size=0;
   try{while(true){const r=await reader.read();if(r.done)break;size+=r.value.byteLength;if(size>limits[b.format]){await reader.cancel();throw Error('Archivo supera el límite permitido.');}chunks.push(r.value);}}finally{reader.releaseLock();}
   blob=new Blob(chunks,{type});
 }
 return blob;
 }
 function validateNativeLength(blob,b,declared){
 if(!blob.size||blob.size>limits[b.format]||declared&&blob.size!==declared||b.modifiedTime!=='legacy-v1'&&blob.size!==b.size)throw Error('Archivo incompleto o versión modificada.');
 }
 function validZipHead(head){return head[0]===0x50&&head[1]===0x4b&&head[2]===3&&head[3]===4;}
 function validRarHead(head){return head[0]===0x52&&head[1]===0x61&&head[2]===0x72&&head[3]===0x21&&head[4]===0x1a&&head[5]===0x07&&(head[6]===0||head[6]===1&&head[7]===0);}
 function validateNativeMagic(b,head){
 if(b.format==='pdf'&&new TextDecoder().decode(head.slice(0,5))!=='%PDF-')throw Error('PDF inválido.');
 if(['epub','cbz'].includes(b.format)&&!validZipHead(head))throw Error('Contenedor ZIP inválido.');
 if(b.format==='cbr'&&!validRarHead(head))throw Error('Contenedor RAR inválido.');
 }
 async function readOnce(data,b,signal){
 if(typeof data.url!=='string'||!TOKEN.test(data.url))throw Error('Android no devolvió un archivo local válido.');
 if(data.format&&data.format!==b.format)throw Error('Formato recibido no coincide.');
 const response=await host.fetch(data.url,{credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',signal});
 const {type,declared}=validateNativeHeaders(response,b);
 const blob=await readNativeBlob(response,b,type,declared);
 validateNativeLength(blob,b,declared);
 const file=new File([blob],b.title.replace(/\.(pdf|epub|cbz|cbr|txt)$/i,'')+'.'+b.format,{type});
 const head=new Uint8Array(await file.slice(0,8).arrayBuffer());
 validateNativeMagic(b,head);
 return file;
 }
 function handleNativeError(data){
 if(batch&&requested&&phase==='importing'&&(!data.id||data.id===requested.id)){
 if(boundWifi&&(constraints().network!=='wifi'||/wi[ -]?fi|WIFI_REQUIRED/i.test(data.message||''))){queue.unshift(requested);requested=null;paused=true;networkPaused=true;mobileAuthorized=false;phase='paused';message='Wi-Fi perdido. La descarga se pausó sin usar datos móviles.';emit();return;}
 fail(data.message||'No se pudo descargar.');return;}
 if(!batch&&phase!=='idle')stopScan(safeText(data.message,220)||'No se pudo consultar Drive.',catalog.length?'partial':'error');return;
 }
 function clearRemoteSession(){
  catalog=[];folders=[];pending=[];current=null;scanToken++;seenFolders.clear();seenBooks.clear();seenPages.clear();last=null;
  try{onRemoteSessionCleared?.();}catch{}
 }
 function handleNativeDisconnect(data){
  connected=false;clearRemoteSession();
  if(!batch){stopScan(safeText(data.message,220)||'Drive desconectado. Vuelve a conectar.','error');return;}
  cancelled=true;paused=false;
  if(phase==='reading'){if(!committing)activeRead?.abort();emit();return;}
  if(requested){batch.cancelled++;requested=null;}phase='idle';next();
 }
 function acceptsGeneration(data){
  const generation=data.generation;
  if(generation===undefined)return lastGeneration===null; // Legacy bridge without generation metadata.
  if(!Number.isSafeInteger(generation)||generation<0||lastGeneration!==null&&generation<lastGeneration)return false;
  lastGeneration=generation;return true;
 }
 async function commitNativeImport(data){
 const book=requested;phase='reading';activeRead=new AbortController();committing=false;message='Guardando '+book.title+'…';emit();
 try{if(alreadyImported(book.id,book)){batch.duplicates++;}else{const file=await readOnce(data,book,activeRead.signal);if(cancelled)throw Error('Descarga cancelada.');committing=true;const rec=await importBook(file,book);if(!alreadyImported(book.id,book))throw Error('No se confirmó el archivo local.');if(rec?.duplicate)batch.duplicates++;else batch.imported++;try{await onImported?.(rec,book);}catch{}}batch.done++;}
 catch(error){if(cancelled&&!committing){batch.cancelled++;}else{batch.failed++;batch.done++;batch.lastError=safeText(error.message,220);}}
 finally{activeRead=null;committing=false;requested=null;phase='idle';emit();queueMicrotask(next);}
 }
 function acceptCatalogPage(data){if(phase==='refreshing'&&current&&connected)handlePage(data);}
 function handleCatalogEvent(data,s){
 if(s==='connecting'){if(phase==='connecting')clearRemoteSession();emit();return true;}
 if(s==='connected'){connected=true;if(phase==='connecting'&&supportsV2())beginScan();else emit();return true;}
 if(s==='catalog'){if(!supportsV2()&&['connecting','refreshing'].includes(phase))legacyCatalog(data);return true;}
 if(s==='catalogLegacy'&&data.legacyFallback===true&&phase==='refreshing'&&current?.folder===''){legacyCatalog(data);return true;}
 if(s==='catalogV2'){acceptCatalogPage(data);return true;}
 return false;
 }
 host.addEventListener('bh-original-library',async event=>{
 const data=event.detail||{},s=data.state;
 if(!acceptsGeneration(data))return;
 if(handleCatalogEvent(data,s))return;
 if(s==='error'){handleNativeError(data);return;}
 if(s==='disconnected'){handleNativeDisconnect(data);return;}
 if(s==='importReady'&&batch&&requested&&data.id===requested.id&&phase==='importing')await commitNativeImport(data);
 });
 function pause(){if(!batch||cancelled)return false;paused=true;emit();return true;}
 function resume({allowMobile=false}={}){if(!batch||!paused)return false;const gate=constraints();if(gate.network==='offline')return false;if(networkPaused&&gate.network!=='wifi'){if(wifiOnly||!allowMobile)return false;mobileAuthorized=true;boundWifi=false;}networkPaused=false;paused=false;if(phase==='paused'){phase='idle';queueMicrotask(next);}emit();return true;}
 function cancelBatch(){
 cancelled=true;paused=false;
 if(phase==='importing'&&typeof api()?.cancelOriginalLibraryV2==='function'){
   if(requested){batch.cancelled++;requested=null;}
   phase='idle';try{api().cancelOriginalLibraryV2();}catch{}next();
 }else if(phase==='reading'&&!committing){activeRead?.abort();try{api()?.cancelOriginalLibraryV2?.();}catch{}emit();}else if(phase==='paused'){phase='idle';next();}else emit();return true;}
 function cancel(){if(!state().busy)return false;
 if(batch)return cancelBatch();
 scanToken++;try{api()?.cancelOriginalLibraryV2?.();}catch{}stopScan('Consulta cancelada · catálogo parcial.','partial');return true;}
 return {startSync,getState:state,getCatalog:()=>catalog.slice(),getFolders:()=>folders.slice(),constraints,download,canDownload,pause,resume,cancel};
}
