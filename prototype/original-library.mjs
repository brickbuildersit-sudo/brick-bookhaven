/** R27 — the Drive icon is an explicit sync request. The authorised native
 * bridge owns authentication and individual PDF transfers; there is no second
 * bookshelf and no automatic network activity on startup. */
const METHODS=['connectOriginalLibrary','refreshOriginalLibrary','disconnectOriginalLibrary','importOriginalPdf'];
const PDF_MAX=64*1024*1024,TOKEN=/^\/__native_drive\/[a-f0-9]{32}$/,ID=/^[a-z0-9][a-z0-9-]{0,47}$/;
const bounded=(v,max)=>typeof v==='string'?v.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max):'';
const CATALOG_STATES=new Set(['connected','catalog','importing','importReady','disconnected','connecting','error']);
export function createOriginalLibrary({importPdf,alreadyImported,onImported,onBatchComplete,onStateChange},host=window){
  let connected=false,phase='idle',catalog=[],message='',requested=null,syncRequested=false,pauseRequested=false,cancelRequested=false,queue=[],batch=null,last=null;
  const api=()=>METHODS.every(name=>typeof host.BookhavenAndroid?.[name]==='function')?host.BookhavenAndroid:null;
  const fresh=total=>({total,imported:[],failed:[],skipped:[],cancelled:[],interrupted:false});
  function batchCounts(b){
    const imported=b?.imported.length??0,failed=b?.failed.length??0,skipped=b?.skipped.length??0,cancelled=b?.cancelled.length??0;
    return {total:b?.total??0,done:imported+failed+skipped,imported,failed,duplicates:skipped,skipped,cancelled};
  }
  const getState=()=>{
    const b=batch||last;
    return {connected,phase,busy:phase!=='idle'||syncRequested||!!batch,catalogCount:catalog.length,
      ...batchCounts(b),lastError:b?.failed.at(-1)?.error??'',currentTitle:requested?.title??'',paused:phase==='paused',pauseRequested,cancelRequested,message};
  };
  function emit(){try{onStateChange?.(getState());}catch{}}
  function finishBatch(){
    const result=batch||fresh(0);
    batch=null;queue=[];requested=null;syncRequested=false;phase='idle';
    pauseRequested=false;cancelRequested=false;last=result;
    if(result.interrupted)message='Drive desconectado. Los libros ya importados permanecen en tu librero.';
    else if(result.cancelled.length)message='Importación cancelada · '+result.imported.length+' añadido(s), '+result.failed.length+' fallido(s), '+result.cancelled.length+' pendiente(s).';
    else if(result.total===0)message='Tu librero ya tiene todos los libros de Drive.';
    else message=result.imported.length+' libro(s) añadido(s) al librero'+(result.skipped.length?' · '+result.skipped.length+' ya existente(s)':'')+(result.failed.length?' · '+result.failed.length+' no se pudieron importar.':result.skipped.length?'.':' correctamente.');
    emit();
    try{onBatchComplete?.({imported:[...result.imported],failed:[...result.failed],cancelled:[...result.cancelled],skipped:[...result.skipped],interrupted:result.interrupted});}catch{}
  }
  function invokeCatalog(method,next,text){
    const bridge=api();
    if(!bridge){phase='idle';syncRequested=false;message='Disponible en la aplicación Android.';emit();return false;}
    phase=next;message=text;emit();
    try{bridge[method]();return true;}
    catch{phase='idle';syncRequested=false;pauseRequested=false;cancelRequested=false;message='No se pudo iniciar la operación en Android.';emit();return false;}
  }
  function startSync(){
    if(getState().busy)return false;
    last=null;queue=[];batch=null;requested=null;syncRequested=true;pauseRequested=false;cancelRequested=false;
    return connected?invokeCatalog('refreshOriginalLibrary','refreshing','Consultando libros de Drive…'):
      invokeCatalog('connectOriginalLibrary','connecting','Conectando a Drive…');
  }
  function refresh(){return startSync();}
  function disconnect(){
    if(!connected||getState().busy)return false;
    return invokeCatalog('disconnectOriginalLibrary','disconnecting','Cerrando conexión…');
  }
  function pause(){
    if(!getState().busy||cancelRequested||phase==='paused'||phase==='disconnecting')return false;
    pauseRequested=true;
    if(batch&&phase==='idle')nextBook();
    else {message=requested?'Pausando después del libro actual…':'La importación se pausará al recibir el catálogo.';emit();}
    return true;
  }
  function resume(){
    if(cancelRequested||!pauseRequested||!getState().busy)return false;
    pauseRequested=false;
    if(phase==='paused'){phase='idle';message='Reanudando importación…';emit();queueMicrotask(nextBook);}
    else{message=requested?'Continuando '+requested.title+'…':'Continuando importación…';emit();}
    return true;
  }
  function cancel(){
    if(!getState().busy||phase==='disconnecting')return false;
    cancelRequested=true;pauseRequested=false;
    if(batch&&(phase==='paused'||phase==='idle')){
      phase='idle';nextBook();return true;
    }
    message=requested?'Cancelando después del libro actual…':'Cancelando solicitud; no se descargarán libros.';emit();return true;
  }
  function beginQueue(){
    if(!syncRequested||batch)return;
    syncRequested=false;
    queue=catalog.filter(b=>!alreadyImported(b.id));
    batch=fresh(queue.length);phase='idle';
    nextBook();
  }
  function nextBook(){
    if(!batch||phase!=='idle')return;
    if(cancelRequested||!connected){
      if(!connected)batch.interrupted=true;
      batch.cancelled.push(...queue.map(({id,title})=>({id,title})));finishBatch();return;
    }
    if(!queue.length){finishBatch();return;}
    if(pauseRequested){phase='paused';message='Importación en pausa. Los libros guardados están en tu librero.';emit();return;}
    const bridge=api();
    if(!bridge){batch.interrupted=true;batch.cancelled.push(...queue);finishBatch();return;}
    const book=queue.shift();
    if(alreadyImported(book.id)){batch.skipped.push({id:book.id,title:book.title});queueMicrotask(nextBook);return;}
    requested=book;phase='importing';
    message='Descargando '+book.title+'…';emit();
    try{bridge.importOriginalPdf(book.id);}
    catch(error){failCurrent(bounded(error?.message,240)||'No se pudo iniciar la descarga.');}
  }
  function failCurrent(error){
    if(!batch||!requested)return;
    batch.failed.push({id:requested.id,title:requested.title,error});
    requested=null;phase='idle';message=error;emit();queueMicrotask(nextBook);
  }
  function validPdfResponse(r,declared){
    return r.ok&&/^application\/pdf(?:;|$)/i.test(r.headers.get('content-type')||'')&&!(declared>PDF_MAX)&&!!r.body;
  }
  async function readPdfChunks(r,declared){
    const reader=r.body.getReader(),chunks=[];let size=0;
    try{
      while(true){const result=await reader.read();if(result.done)break;size+=result.value.byteLength;
        if(size>PDF_MAX){await reader.cancel();throw Error('El PDF de Drive supera el límite de 64 MiB.');}
        chunks.push(result.value);}
    }finally{reader.releaseLock();}
    if(!size)throw Error('El PDF está vacío.');
    if(declared>0&&declared!==size)throw Error('El archivo de Drive está incompleto.');
    return chunks;
  }
  async function readOnce(url,title){
    if(typeof url!=='string'||!TOKEN.test(url))throw Error('Android no devolvió un archivo local válido.');
    const r=await host.fetch(url,{credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer'});
    const declared=Number(r.headers.get('content-length')||0);
    if(!validPdfResponse(r,declared))throw Error('No se pudo abrir el PDF de Drive.');
    const chunks=await readPdfChunks(r,declared);
    const file=new File(chunks,[bounded(title,160)||'Libro de Drive','.pdf'].join(''),{type:'application/pdf'});
    if(new TextDecoder().decode(await file.slice(0,5).arrayBuffer())!=='%PDF-')throw Error('El archivo recibido no es un PDF válido.');
    return file;
  }
  function connectedEvent(){
    connected=true;if(syncRequested&&!batch){phase='refreshing';message='Consultando catálogo de Drive…';}emit();
  }
  function catalogEvent(data,detail){
    connected=true;
    const found=new Set();
    catalog=(Array.isArray(data.books)?data.books.slice(0,200):[]).filter(b=>{
      if(typeof b?.id!=='string'||!ID.test(b.id)||found.has(b.id)||!bounded(b.title,160))return false;
      found.add(b.id);return true;
    }).map(({id,title,theme})=>({id,title:bounded(title,160),theme:bounded(theme,80)}));
    if(syncRequested&&!batch){beginQueue();return;}
    if(!batch){phase='idle';message=detail||'Catálogo de Drive conectado.';}
    emit();
  }
  function disconnectedEvent(detail){
    connected=false;catalog=[];
    if(batch){
      batch.interrupted=true;
      // A local read/store that already started finishes safely, without
      // attempting another native transfer; its completion drives finishBatch.
      if(phase==='reading'){message='Drive desconectado. Terminando el libro actual…';emit();return;}
      if(requested){batch.failed.push({id:requested.id,title:requested.title,error:detail||'Drive desconectado.'});requested=null;}
      phase='idle';nextBook();return;
    }
    syncRequested=false;pauseRequested=false;cancelRequested=false;requested=null;phase='idle';
    message=detail||'Drive desconectado. Los libros ya importados permanecen en el dispositivo.';emit();
  }
  function errorEvent(data,detail){
    if(batch&&requested&&phase==='importing'&&(!data.id||data.id===requested.id)){failCurrent(detail||'No se pudo descargar el PDF.');return;}
    if(batch)return; // Never invalidate a PDF already being saved because of an unrelated callback.
    phase='idle';syncRequested=false;requested=null;pauseRequested=false;cancelRequested=false;message=detail||'No se pudo acceder a Drive.';emit();
  }
  async function importReadyEvent(data){
    if(!batch||!requested||requested.id!==data.id||phase!=='importing')return;
    const book=requested;
    phase='reading';message='Guardando '+book.title+' y sus cubiertas…';emit();
    try{
      const title=bounded(data.title,160)||book.title;
      const file=await readOnce(data.url,title);
      if(!alreadyImported(book.id)){
        const record=await importPdf(file,{id:book.id,title});
        if(!alreadyImported(book.id))throw Error('No se confirmó la incorporación al librero.');
        if(record?.duplicate)batch.skipped.push({id:book.id,title});else batch.imported.push({id:book.id,title});try{onImported?.(record,{id:book.id,title});}catch{}
      }else batch.skipped.push({id:book.id,title});
    }catch(error){batch.failed.push({id:book.id,title:book.title,error:bounded(error?.message,240)||'No se pudo importar el libro.'});}
    finally{requested=null;phase='idle';emit();queueMicrotask(nextBook);}
  }
  host.addEventListener('bh-original-library',async e=>{
    if(!api())return;
    const data=e.detail||{},state=data.state;
    if(!CATALOG_STATES.has(state))return;
    const detail=bounded(data.message,240);
    switch(state){
      case 'connected':connectedEvent();return;
      case 'catalog':catalogEvent(data,detail);return;
      case 'disconnected':disconnectedEvent(detail);return;
      case 'error':errorEvent(data,detail);return;
      case 'importReady':await importReadyEvent(data);return;
    }
  });
  return {startSync,getState,refresh,disconnect,pause,resume,cancel};
}
