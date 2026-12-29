import {validRarSignature} from './rar-signature.mjs';
import {createDriveCatalogPort} from './drive-catalog-port.mjs';
import {createDriveTransferPort} from './drive-transfer-port.mjs';
import {createDriveWindowPort} from './drive-window-port.mjs';
import {createDriveOpfsStage} from './drive-opfs-stage.mjs';
import {normalizeRemote,opaque,safeText,MAX_ENTRIES} from './library-catalog-r49.mjs';
// V2 protocol: explicit metadata scan, one request at a time. Existing v1
// bridge can expose a PDF metadata list, but never initiates a download alone.

const limits={pdf:64*1024**2,epub:25*1024**2,cbz:120*1024**2,cbr:120*1024**2,txt:1_000_000};
const mimes={pdf:'application/pdf',epub:'application/epub+zip',cbz:'application/vnd.comicbook+zip',cbr:'application/vnd.comicbook-rar',txt:'text/plain'};
export function createOriginalCatalog({importBook,importNative,alreadyImported,onImported,onStateChange,onCatalogComplete,onRemoteSessionCleared},host=window){
 const catalogPort=createDriveCatalogPort(host),transferPort=createDriveTransferPort(host),windowPort=createDriveWindowPort(host),stage=typeof importNative==='function'?null:createDriveOpfsStage(host);let stageReady=false;
 const nativeAuthority=typeof importNative==='function';const transferAvailable=()=>!!transferPort&&(nativeAuthority||!!windowPort);
 let observed={network:'unknown',bytes:null},observedAt=0,constraintFlight=null,activeGeneration=null,pendingReady=null,cancelFlight=false;
 const supportsV2=()=>!!catalogPort;
 let catalogTimer=null;
 function clearCatalogTimer(){if(catalogTimer!==null)host.clearTimeout(catalogTimer);catalogTimer=null;}
 function armCatalogTimer(token){clearCatalogTimer();catalogTimer=host.setTimeout(()=>{if(token===scanToken&&['refreshing','connecting'].includes(phase)){scanToken++;phase='cancelling';void catalogPort.cancelCatalog().catch(()=>{}).finally(()=>stopScan('La consulta no recibió confirmación.','partial'));}},40000);}
 let protocol=supportsV2()?2:1,wifiOnly=false,mobileAuthorized=false,boundWifi=false,networkPaused=false;
 let connected=false,phase='idle',catalogStatus='idle',message='',catalog=[],folders=[],pending=[],current=null,batch=null,last=null,requested=null,queue=[],paused=false,cancelled=false,scanToken=0;
 let activeRead=null,committing=false,lastGeneration=null;
 const seenFolders=new Set(),seenBooks=new Set(),seenPages=new Set();
 const progressState=()=>{const progress=batch||last||{};return {total:progress.total||0,done:progress.done||0,imported:progress.imported||0,duplicates:progress.duplicates||0,failed:progress.failed||0,cancelled:progress.cancelled||0,lastError:progress.lastError||''};};
 const state=()=>({connected,phase,busy:phase!=='idle'||!!batch,catalogCount:catalog.length,scannedFolders:folders.length,message,catalogStatus,version:protocol,...progressState(),currentTitle:requested?.title||'',paused,pauseRequested:paused,networkPaused,wifiOnly,pendingBytes:queue.reduce((n,b)=>n+b.size,0),remaining:queue.length,cancelRequested:cancelled});
 const emit=()=>{try{onStateChange?.(state());}catch{}};
 function stopScan(reason,result='complete'){
 clearCatalogTimer();phase='idle';current=null;pending=[];message=reason;catalogStatus=result;
 if(result==='complete'&&protocol===2)try{onCatalogComplete?.(catalog.slice());}catch{message+=' · No se pudieron actualizar los metadatos locales.';catalogStatus='partial';}
 emit();if(['complete','legacy'].includes(result))void refreshConstraints().then(emit);
 }
 function requestPage(){
 if(phase!=='refreshing')return;
 if(!pending.length){stopScan('Catálogo disponible · '+catalog.length+' archivo(s).');return;}
 const next=pending.shift();if(phase!=='refreshing')return;
 const pageKey=next.folder+'\n'+next.cursor;if(seenPages.has(pageKey)){stopScan('El catálogo repitió una página. Resultado parcial.','partial');return;}
 seenPages.add(pageKey);current=next;
 const token=scanToken;armCatalogTimer(token);void catalogPort.page(next.folder,next.cursor).catch(()=>{if(token===scanToken&&current===next&&phase==='refreshing')stopScan('No se pudo consultar el catálogo.',catalog.length?'partial':'error');});
 }
 function beginScan(){protocol=2;phase='refreshing';catalogStatus='scanning';message='Consultando metadatos de Drive…';pending=[{folder:'',cursor:'',path:[]}];current=null;catalog=[];folders=[];seenFolders.clear();seenBooks.clear();seenPages.clear();emit();requestPage();}
 function startSync(){
 if(state().busy)return false;last=null;cancelled=false;paused=false;
 if(!catalogPort){message='El catálogo seguro no está disponible en esta aplicación.';catalogStatus='error';emit();return false;}
 const token=++scanToken;catalog=[];folders=[];catalogStatus='scanning';phase=connected?'refreshing':'connecting';message=connected?'Consultando metadatos…':'Conectando Drive…';emit();
 if(connected){beginScan();return true;}void catalogPort.connect().catch(()=>{if(token===scanToken&&phase==='connecting')stopScan('No se pudo conectar Drive.','error');});return true;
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
 if(phase!=='refreshing'||!current||data.folder!==current.folder||data.cursor!==current.cursor)return;clearCatalogTimer();
 if(!Array.isArray(data.folders)||!Array.isArray(data.books)||data.folders.length+data.books.length>50){stopScan('Respuesta de catálogo inválida.',catalog.length?'partial':'error');return;}
 if(!appendCatalogBooks(data)||!appendCatalogFolders(data)||!appendCatalogCursor(data))return;
 message='Consultando catálogo · '+catalog.length+' archivo(s)…';emit();const epoch=scanToken;queueMicrotask(()=>{if(epoch===scanToken)requestPage();});
 }
 function finish(){
 last=batch;batch=null;requested=null;activeGeneration=null;pendingReady=null;queue=[];phase='idle';paused=false;cancelled=false;networkPaused=false;mobileAuthorized=false;boundWifi=false;
 message=last.imported+' guardado(s) sin conexión'+(last.duplicates?' · '+last.duplicates+' ya local(es)':'')+(last.failed?' · '+last.failed+' error(es)':'')+(last.cancelled?' · '+last.cancelled+' pendiente(s)':'')+(last.lastError?' · '+last.lastError:'');emit();
 }
 function fail(error){if(!batch||!requested)return;batch.failed++;batch.done++;batch.lastError=safeText(error,220);requested=null;activeGeneration=null;pendingReady=null;phase='idle';emit();queueMicrotask(next);}
 function admitNextDownload(b,gate){
 if(['offline','unknown'].includes(gate.network)||gate.network!=='wifi'&&(wifiOnly||!mobileAuthorized||boundWifi)){queue.unshift(b);paused=true;networkPaused=true;mobileAuthorized=false;phase='paused';message=gate.network==='offline'?'Sin conexión. Descarga en pausa.':'No se confirmó una red autorizada. Descarga en pausa.';emit();return false;}
 if(gate.bytes==null||b.size>gate.bytes){queue.unshift(b);batch.lastError='No se confirmó espacio local suficiente.';batch.cancelled+=queue.length;finish();return false;}
 boundWifi=gate.network==='wifi';if(boundWifi)mobileAuthorized=false;
 return true;
 }
 async function requestNativeBook(book,owner){
 try{
   const ack=await transferPort.start(book,{wifiOnly:boundWifi||wifiOnly,allowMobile:!boundWifi&&!wifiOnly&&mobileAuthorized});
   if(batch!==owner||requested!==book)return;
   activeGeneration=ack.generation;
   if(cancelled){await cancelAdmitted();return;}
   if(pendingReady&&pendingReady.generation===activeGeneration){const data=pendingReady;pendingReady=null;await commitNativeImport(data);}
 }catch(error){await handleTransferStartFailure(error,book,owner);}
 }
 async function handleTransferStartFailure(error,book,owner){
   if(batch!==owner||requested!==book)return;
   if(error.message==='DRIVE_TRANSFER_TIMEOUT'||error.message==='DRIVE_TRANSFER_CLOSED'){phase='transferUnknown';message='No se confirmó la descarga. Cancela para cerrar la conexión de forma segura.';emit();return;}
   if(cancelled){batch.cancelled++;requested=null;activeGeneration=null;pendingReady=null;phase='idle';next();return;}
   const gate=await refreshConstraints();
   if(batch!==owner||requested!==book)return;
   if(boundWifi&&gate.network!=='wifi'){queue.unshift(book);requested=null;paused=true;networkPaused=true;mobileAuthorized=false;phase='paused';emit();return;}
   fail(error.message);
 }
 async function next(){
 if(!batch||phase!=='idle')return;
 if(cancelled||!connected){batch.cancelled+=queue.length;finish();return;}
 if(!queue.length){finish();return;}
 if(paused){phase='paused';message='Descargas en pausa.';emit();return;}
 const book=queue.shift();if(alreadyImported(book.id,book)){batch.duplicates++;batch.done++;queueMicrotask(next);return;}
 const owner=batch;requested=book;phase='checking';message='Comprobando conexión y espacio…';emit();
 const gate=await refreshConstraints();if(batch!==owner||requested!==book)return;
 if(cancelled){batch.cancelled++;requested=null;phase='idle';next();return;}
 if(paused){queue.unshift(book);requested=null;phase='paused';emit();return;}
 requested=null;
 if(!admitNextDownload(book,gate))return;
 requested=book;activeGeneration=null;pendingReady=null;phase='importing';message='Descargando '+book.title+'…';emit();
 void requestNativeBook(book,owner);
 }
 const canDownload=b=>transferAvailable()&&stageReady&&b.importable!==false&&((protocol===2&&supportsV2())||!nativeAuthority&&b.format==='pdf'&&b.modifiedTime==='legacy-v1')&&!!limits[b.format]&&(b.modifiedTime==='legacy-v1'||b.size<=limits[b.format]);
 function constraints(){return Date.now()-observedAt<=5000?{...observed}:{network:'unknown',bytes:null};}
 function refreshConstraints(){
 if(!transferAvailable()){stageReady=false;message='La transferencia segura no está disponible en este Android.';return Promise.resolve({network:'unknown',bytes:null});}
 if(constraintFlight)return constraintFlight;
 constraintFlight=Promise.all([transferPort.constraints(),nativeAuthority?Promise.resolve(Number.MAX_SAFE_INTEGER):stage.availableBytes()]).then(([value,available])=>{stageReady=available!==null;if(!stageReady)message='Este Android no admite el almacenamiento temporal seguro para descargar libros.';observed=stageReady?{network:value.network,bytes:Math.min(Math.floor(value.bytes/3),available)}:{network:'unknown',bytes:null};observedAt=Date.now();return {...observed};})
 .catch(()=>{observed={network:'unknown',bytes:null};observedAt=0;return {...observed};})
 .finally(()=>{constraintFlight=null;});
 return constraintFlight;
 }
 function admitBatch(gate,valid){
 if(wifiOnly&&gate.network!=='wifi'){message='Descarga detenida: no se confirmó Wi-Fi.';emit();return false;}
 if(['offline','unknown'].includes(gate.network)||gate.bytes==null){message='No se confirmó conexión o espacio local: no se inició la descarga.';emit();return false;}
 if(gate.network!=='wifi'&&!mobileAuthorized){message='Confirma el uso de datos móviles.';emit();return false;}
 if(gate.bytes!=null&&valid.reduce((n,b)=>n+b.size,0)>gate.bytes){message='No hay espacio local suficiente para las descargas seleccionadas.';emit();return false;}

 return true;
 }
 function download(items,{wifiOnly:onlyWifi=false,allowMobile=false}={}){
 if(!transferAvailable()||!stageReady){message='El almacenamiento temporal seguro no está disponible.';emit();return false;}if(state().busy||!connected||!Array.isArray(items)||!items.length)return false;
 // Only entries returned by the current verified native catalog. A cached
 // metadata-only record must refresh first if the new session has no membership.
 const map=new Map(catalog.map(b=>[b.id,b]));const ids=new Set(items.map(b=>b.id));
 const valid=[...ids].map(id=>map.get(id)).filter(b=>b&&canDownload(b)&&!alreadyImported(b.id,b));
 if(!valid.length){message='No hay descargas elegibles en este catálogo. Actualízalo primero.';emit();return false;}
 const gate=constraints();wifiOnly=Boolean(onlyWifi);mobileAuthorized=Boolean(allowMobile)&&!wifiOnly;boundWifi=false;networkPaused=false;
 if(!stageReady||!admitBatch(gate,valid))return false;
 batch={total:valid.length,done:0,imported:0,duplicates:0,failed:0,cancelled:0,lastError:''};last=null;queue=valid;paused=false;cancelled=false;phase='idle';next();return true;
 }
 function validZipHead(head){return head[0]===0x50&&head[1]===0x4b&&head[2]===3&&head[3]===4;}
 function validateNativeMagic(b,head){
 if(b.format==='pdf'&&new TextDecoder().decode(head.slice(0,5))!=='%PDF-')throw Error('PDF inválido.');
 if(['epub','cbz'].includes(b.format)&&!validZipHead(head))throw Error('Contenedor ZIP inválido.');
 if(b.format==='cbr'&&!validRarSignature(head))throw Error('Contenedor RAR inválido.');
 }
 async function readOnce(data,b,signal){
  if(typeof data.handle!=='string'||!/^[a-f0-9]{32}$/.test(data.handle)||data.format&&data.format!==b.format)throw Error('Android no devolvió un archivo local válido.');
  if(!Number.isSafeInteger(data.size)||data.size<1||data.size>limits[b.format]||b.modifiedTime!=='legacy-v1'&&data.size!==b.size)throw Error('Archivo incompleto o versión modificada.');
  const staged=await stage.fromWindow(windowPort,{handle:data.handle,generation:data.generation,size:data.size,name:b.title.replace(/\.(pdf|epub|cbz|cbr|txt)$/i,'')+'.'+b.format,type:mimes[b.format]},signal);
  try{const head=new Uint8Array(await staged.file.slice(0,8).arrayBuffer());validateNativeMagic(b,head);return staged;}catch(error){await staged.cleanup();throw error;}
 }
 const currentImportError=data=>batch&&requested&&phase==='importing'&&(!data.id||data.id===requested.id);
 async function handleNativeError(data){
 if(currentImportError(data)){
 const owner=batch,book=requested;
 if(boundWifi){const gate=await refreshConstraints();if(batch!==owner||requested!==book)return;
 if(gate.network!=='wifi'||/wi[ -]?fi|WIFI_REQUIRED/i.test(data.message||'')){queue.unshift(book);requested=null;activeGeneration=null;pendingReady=null;paused=true;networkPaused=true;mobileAuthorized=false;phase='paused';message='No se confirmó Wi-Fi. La descarga se pausó sin usar datos móviles.';emit();return;}}
 fail(data.message||'No se pudo descargar.');return;}
 if(!batch&&phase!=='idle')stopScan(safeText(data.message,220)||'No se pudo consultar Drive.',catalog.length?'partial':'error');return;
 }
 function clearRemoteSession(){
  catalog=[];folders=[];pending=[];current=null;scanToken++;seenFolders.clear();seenBooks.clear();seenPages.clear();last=null;
  try{onRemoteSessionCleared?.();}catch{}
 }
 function handleNativeDisconnect(data){
  const cancelling=phase==='cancelling';connected=false;clearRemoteSession();
  if(cancelling&&!batch){stopScan('Consulta cancelada; vuelve a conectar.','partial');return;}
  if(!batch){stopScan(safeText(data.message,220)||'Drive desconectado. Vuelve a conectar.','error');return;}
  cancelled=true;paused=false;
  if(phase==='reading'){if(!committing)activeRead?.abort();emit();return;}
  if(requested){batch.cancelled++;requested=null;}phase='idle';next();
 }
 function acceptsGeneration(data){
  const generation=data.generation;
  if(generation===undefined)return false;
  if(!Number.isSafeInteger(generation)||generation<0||lastGeneration!==null&&generation<lastGeneration)return false;
  lastGeneration=generation;return true;
 }
 async function commitReceived(data,book){
  if(nativeAuthority){
   if(!/^[a-f0-9]{32}$/.test(data.handle)||data.generation!==activeGeneration||data.format!==book.format||data.size!==book.size)throw Error('Recibo nativo no confirmado.');
   const token=data.handle.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
   if(cancelled)throw Error('Descarga cancelada.');committing=true;return importNative(token,data.generation);
  }
  const staged=await readOnce(data,book,activeRead.signal);try{if(cancelled)throw Error('Descarga cancelada.');committing=true;return await importBook(staged.file,book);}finally{await staged.cleanup();}
 }
 async function commitNativeImport(data){
 const book=requested;phase='reading';activeRead=new AbortController();committing=false;message='Guardando '+book.title+'…';emit();
 try{if(alreadyImported(book.id,book)){await transferPort.cancel(activeGeneration);batch.duplicates++;}else{const rec=await commitReceived(data,book);if(!alreadyImported(book.id,book))throw Error('No se confirmó el archivo local.');if(rec?.duplicate)batch.duplicates++;else batch.imported++;try{await onImported?.(rec,book);}catch{}}batch.done++;}
 catch(error){if(!committing&&activeGeneration!==null)try{await transferPort.cancel(activeGeneration);}catch{}if(cancelled&&!committing){batch.cancelled++;}else{batch.failed++;batch.done++;batch.lastError=safeText(error.message,220);}}
 finally{activeRead=null;committing=false;requested=null;activeGeneration=null;pendingReady=null;phase='idle';emit();queueMicrotask(next);}
 }
 function acceptCatalogPage(data){if(phase==='refreshing'&&current&&connected)handlePage(data);}
 function handleCatalogEvent(data,s){
 if(s==='connecting'){if(phase==='connecting'){clearRemoteSession();armCatalogTimer(scanToken);}emit();return true;}
 if(s==='connected'){clearCatalogTimer();connected=true;if(phase==='connecting'&&supportsV2())beginScan();else emit();return true;}
 if(s==='catalogLegacy'&&data.legacyFallback===true&&phase==='refreshing'&&current?.folder===''){legacyCatalog(data);return true;}
 if(s==='catalogV2'){acceptCatalogPage(data);return true;}
 return false;
 }
 catalogPort?.subscribe(async data=>{
 const s=data.state;
 if(!acceptsGeneration(data))return;
 if(handleCatalogEvent(data,s))return;
 if(s==='error'){await handleNativeError(data);return;}
 if(s==='disconnected'){handleNativeDisconnect(data);return;}
 if(s==='importReady'&&batch&&requested&&data.id===requested.id&&phase==='importing'){if(activeGeneration===null){pendingReady=data;return;}if(data.generation===activeGeneration)await commitNativeImport(data);}
 });
 function pause(){if(!batch||cancelled)return false;paused=true;emit();return true;}
 function resume({allowMobile=false}={}){if(!batch||!paused)return false;const gate=constraints();if(['offline','unknown'].includes(gate.network)||gate.bytes==null)return false;if(networkPaused&&gate.network!=='wifi'){if(wifiOnly||!allowMobile)return false;mobileAuthorized=true;boundWifi=false;}networkPaused=false;paused=false;if(phase==='paused'){phase='idle';queueMicrotask(next);}emit();return true;}
 async function cancelAdmitted(){
 const generation=activeGeneration,owner=batch;if(generation===null||!owner||cancelFlight)return;
 cancelFlight=true;const reading=phase==='reading';if(!reading){phase='cancellingTransfer';message='Cancelando descarga…';emit();}
 try{await transferPort.cancel(generation);
  if(batch!==owner)return;
  if(!reading&&requested){batch.cancelled++;requested=null;activeGeneration=null;pendingReady=null;phase='idle';next();}
 }catch{if(batch===owner){message='No se confirmó la cancelación. Reintenta.';emit();}}finally{cancelFlight=false;}
 }
 function cancelBatch(){
 cancelled=true;paused=false;
 if(phase==='transferUnknown'){
   phase='cancellingTransfer';message='Cerrando conexión para revocar la descarga…';emit();
   void catalogPort.disconnect().then(()=>{if(batch&&phase==='cancellingTransfer'){phase='transferUnknown';message='Esperando confirmación de cierre. Puedes reintentar cancelar.';emit();}}).catch(()=>{if(batch){phase='transferUnknown';message='No se confirmó la desconexión. Reintenta cancelar.';emit();}});
 }else if(phase==='importing'||phase==='cancellingTransfer'){
   // A command in flight is revoked only after native generation ACK; no premature success.
   if(activeGeneration!==null)void cancelAdmitted();else{message='Esperando confirmación para cancelar…';emit();}
 }else if(phase==='reading'&&!committing){activeRead?.abort();void cancelAdmitted();emit();}
 else if(phase==='paused'){phase='idle';next();}else emit();return true;
 }
 function cancel(){if(!state().busy)return false;
 if(batch)return cancelBatch();
 scanToken++;clearCatalogTimer();phase='cancelling';message='Cancelando consulta…';emit();void catalogPort?.cancelCatalog().then(()=>{if(phase==='cancelling')stopScan('Consulta cancelada · catálogo parcial.','partial');}).catch(()=>{if(phase==='cancelling')stopScan('No se confirmó la cancelación.','partial');});return true;}
 function disconnect(){if(!catalogPort||!connected||state().busy)return false;phase='disconnecting';message='Cerrando conexión…';emit();void catalogPort.disconnect().catch(()=>stopScan('No se confirmó la desconexión.','error'));return true;}
 return {startSync,getState:state,getCatalog:()=>catalog.slice(),getFolders:()=>folders.slice(),constraints,refreshConstraints,download,canDownload,pause,resume,cancel,disconnect};
}
