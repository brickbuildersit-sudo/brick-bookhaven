#!/usr/bin/env python3
"""Lab-only typed async adaptation of actual product Drive use-case/UI modules."""
import pathlib,hashlib,sys
src,dest=map(pathlib.Path,sys.argv[1:]);src=src/'prototype'
pins={'original-catalog-r49.mjs':'51b85f154cd132186d4df1b1c74639eeb54b77c8','library-download-use-case.mjs':'d1586690d0b32098eb727565a5079a86adc4a59e',
 'library-import-workflow.mjs':'dc391d3c917fdd7ef20bb6bdfab85f3a957cd3a7','library-drive-dialog-r49.mjs':'2775cf1fdb7a3c8d2556f125e2e3fdcc5a751b73','library-screen.mjs':'703e3cbcb29ba2e4ca7ca50b5108564eb00bdd24'}
for name,expected in pins.items():
 raw=(src/name).read_bytes()
 if hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()!=expected:raise SystemExit('Async Drive source drift: '+name)
def replace(s,a,b):
 if s.count(a)!=1:raise SystemExit('Async Drive anchor mismatch: '+a[:80])
 return s.replace(a,b)
def cut(s,start,end,body):
 i=s.index(start);j=s.index(end,i+len(start));return s[:i]+body+'\n'+s[j:]
p=dest/'original-catalog-r49.mjs';s=p.read_text()
s=replace(s,'let activeRead=null,committing=false,lastGeneration=null;','let activeRead=null,committing=false,lastGeneration=null,gateCache={network:"unknown",bytes:null},gateOrder=0;')
s=replace(s,'function requestPage(){','async function requestPage(){')
s=replace(s,"try{api().refreshOriginalLibraryV2(next.folder,next.cursor);}catch{stopScan('No se pudo consultar el catálogo.',catalog.length?'partial':'error');}",
"const epoch=scanToken;try{await api().refreshOriginalLibraryV2(next.folder,next.cursor);}catch{if(epoch===scanToken&&phase==='refreshing'&&current===next)stopScan('No se pudo consultar el catálogo.',catalog.length?'partial':'error');}")
s=replace(s,'function startSync(){','async function startSync(){')
s=replace(s,"try{if(connected){if(supportsV2())beginScan();else api().refreshOriginalLibrary();}else if(supportsV2()&&typeof api().connectOriginalLibraryV2==='function')api().connectOriginalLibraryV2();else api().connectOriginalLibrary();return true;}catch{stopScan('No se pudo conectar Drive.','error');return false;}",
"const epoch=scanToken;try{if(connected){if(supportsV2())beginScan();else await api().refreshOriginalLibrary();}else if(supportsV2()&&typeof api().connectOriginalLibraryV2==='function')await api().connectOriginalLibraryV2();else await api().connectOriginalLibrary();return true;}catch{if(epoch===scanToken)stopScan('No se pudo conectar Drive.','error');return false;}")
s=cut(s,' function admitNextDownload(',' const canDownload=', ''' async function admitNextDownload(b,gate,activeBatch){
 if(gate.network==='unknown'||gate.network==='offline'||gate.network!=='wifi'&&(wifiOnly||!mobileAuthorized||boundWifi)){
   requested=null;queue.unshift(b);paused=true;networkPaused=true;mobileAuthorized=false;phase='paused';message='Conexión no confirmada. Descarga en pausa.';emit();return false;
 }
 if(gate.bytes==null||b.size>gate.bytes){requested=null;queue.unshift(b);batch.lastError='Espacio local insuficiente o no verificado.';batch.cancelled+=queue.length;finish();return false;}
 boundWifi=gate.network==='wifi';if(boundWifi)mobileAuthorized=false;
 try{await api()?.setOriginalWifiOnly?.(boundWifi||wifiOnly);}catch{
   if(batch===activeBatch&&requested===b){requested=null;queue.unshift(b);batch.lastError='No se pudo aplicar la preferencia de red.';batch.cancelled+=queue.length;finish();}return false;
 }
 return batch===activeBatch&&requested===b&&phase==='preflight'&&!cancelled&&connected;
 }
 async function requestNativeBook(b,activeBatch){
 try{
   if(protocol===2&&supportsV2()&&b.modifiedTime!=='legacy-v1')await api().importOriginalBook(b.id,b.format,b.modifiedTime,b.size);
   else if(b.format==='pdf'&&typeof api()?.importOriginalPdf==='function')await api().importOriginalPdf(b.id);
   else throw Error('Formato no disponible en esta conexión.');
   return true; // submitted only; importReady + actual durable import confirm completion
 }catch(error){if(batch===activeBatch&&requested===b)fail(error.message);return false;}
 }
 async function next(){
 if(!batch||phase!=='idle')return false;
 if(cancelled||!connected){batch.cancelled+=queue.length;finish();return false;}
 if(!queue.length){finish();return false;}
 if(paused){phase='paused';message='Descargas en pausa.';emit();return false;}
 const b=queue.shift(),activeBatch=batch;
 if(alreadyImported(b.id,b)){batch.duplicates++;batch.done++;return next();}
 requested=b;phase='preflight';emit();
 let gate;try{gate=await freshConstraints();}catch{gate={network:'unknown',bytes:null};}
 if(batch!==activeBatch||requested!==b||phase!=='preflight')return false;
 if(cancelled||!connected){batch.cancelled++;requested=null;phase='idle';return next();}
 if(!await admitNextDownload(b,gate,activeBatch))return false;
 if(batch!==activeBatch||requested!==b||cancelled||!connected)return false;
 phase='importing';message='Descargando '+b.title+'…';emit();
 return requestNativeBook(b,activeBatch);
 }''')
s=cut(s,' function constraints(){',' function admitBatch(',''' function constraints(){return {...gateCache};} // UI display only, never security admission
 async function freshConstraints(){
  const order=++gateOrder;
  const [network,bytes]=await Promise.all([api()?.downloadNetworkState?.(),api()?.availableDownloadBytes?.()]);
  if(!['wifi','other','offline','unknown'].includes(network)||!Number.isSafeInteger(bytes)||bytes<0)throw Error('No se verificó la conexión o espacio local.');
  const result={network,bytes};if(order===gateOrder){gateCache=result;emit();}return result;
 }''')
s=replace(s,"if(gate.network==='offline'){message='Sin conexión: no se inició la descarga.';emit();return false;}","if(gate.network==='offline'||gate.network==='unknown'){message='Conexión no confirmada: no se inició la descarga.';emit();return false;}")
s=replace(s,' function download(items,{wifiOnly:onlyWifi=false,allowMobile=false}={}){',' async function download(items,{wifiOnly:onlyWifi=false,allowMobile=false}={}){')
s=replace(s,"const gate=constraints();wifiOnly=Boolean(onlyWifi);mobileAuthorized=Boolean(allowMobile)&&!wifiOnly;boundWifi=false;networkPaused=false;",
"""if(valid.length!==1){message='El laboratorio admite un archivo sintético por vez.';emit();return false;}
 const epoch=++scanToken;phase='admitting';emit();
 let gate;try{gate=await freshConstraints();}catch{if(epoch===scanToken){phase='idle';message='No se verificó la conexión o espacio.';emit();}return false;}
 if(epoch!==scanToken||phase!=='admitting'||!connected)return false;
 phase='idle';wifiOnly=Boolean(onlyWifi);mobileAuthorized=Boolean(allowMobile)&&!wifiOnly;boundWifi=false;networkPaused=false;""")
s=replace(s,"phase='idle';next();return true;","phase='idle';return await next();")
s=replace(s,"function handleNativeError(data){","async function handleNativeError(data){")
s=replace(s,"if(boundWifi&&(constraints().network!=='wifi'||/wi[ -]?fi|WIFI_REQUIRED/i.test(data.message||'')))","const activeBatch=batch,activeBook=requested;let gate;try{gate=await freshConstraints();}catch{gate={network:'unknown'};}\n if(batch!==activeBatch||requested!==activeBook||phase!=='importing')return;\n if(boundWifi&&(gate.network!=='wifi'||/wi[ -]?fi|WIFI_REQUIRED/i.test(data.message||'')))")
s=replace(s,"if(s==='connected'){connected=true;if(phase==='connecting'&&supportsV2())beginScan();else emit();return true;}","if(s==='connected'){if(phase==='connecting'){connected=true;if(supportsV2())beginScan();else emit();}return true;}")
s=replace(s,"if(s==='error'){handleNativeError(data);return;}","if(s==='error'){await handleNativeError(data);return;}")
s=replace(s,"function resume({allowMobile=false}={}){if(!batch||!paused)return false;const gate=constraints();","async function resume({allowMobile=false}={}){if(!batch||!paused)return false;const activeBatch=batch;let gate;try{gate=await freshConstraints();}catch{return false;}if(batch!==activeBatch||!paused||cancelled)return false;")
s=replace(s,"phase='idle';try{api().cancelOriginalLibraryV2();}catch{}next();","phase='idle';try{void Promise.resolve(api().cancelOriginalLibraryV2()).catch(()=>{});}catch{}next();")
s=replace(s,"try{api()?.cancelOriginalLibraryV2?.();}catch{}emit();","try{void Promise.resolve(api()?.cancelOriginalLibraryV2?.()).catch(()=>{});}catch{}emit();")
s=replace(s,"else if(phase==='paused'){phase='idle';next();}else emit();return true;","else if(phase==='paused'||phase==='preflight'){if(requested){batch.cancelled++;requested=null;}phase='idle';next();}else emit();return true;")
s=replace(s,"scanToken++;try{api()?.cancelOriginalLibraryV2?.();}catch{}stopScan('Consulta cancelada · catálogo parcial.','partial');return true;}","scanToken++;try{const operation=phase==='connecting'?api()?.disconnectOriginalLibrary?.():api()?.cancelOriginalLibraryV2?.();void Promise.resolve(operation).catch(()=>{});}catch{}stopScan('Consulta cancelada · catálogo parcial.','partial');return true;}")
s=replace(s,"return {startSync,getState:state,getCatalog:()=>catalog.slice(),getFolders:()=>folders.slice(),constraints,download,canDownload,pause,resume,cancel};",
"""async function disconnect(){
   scanToken++;if(!batch){phase='disconnecting';message='Cerrando sesion sintetica…';emit();}
   if(activeRead&&!committing)activeRead.abort();
   try{await api().disconnectOriginalLibrary();return true;}catch{handleNativeDisconnect({message:'No se confirmó el cierre nativo; caché remota descartada.'});return false;}
 }
 void freshConstraints().catch(()=>{});
 return {startSync,getState:state,getCatalog:()=>catalog.slice(),getFolders:()=>folders.slice(),constraints,freshConstraints,download,canDownload,pause,resume,cancel,disconnect};""")
s=cut(s,' function cancelBatch(){',' async function disconnect(){',""" async function cancelBatch(){
 const activeBatch=batch;cancelled=true;paused=false;
 if(phase==='importing'&&typeof api()?.cancelOriginalLibraryV2==='function'){
   if(requested){batch.cancelled++;requested=null;}phase='canceling';emit();
   try{await api().cancelOriginalLibraryV2();}catch{if(batch===activeBatch){batch.lastError='No se confirmó la cancelación nativa; cerrando sesión.';await disconnect();}}
   if(batch===activeBatch){phase='idle';next();}
 }else if(phase==='reading'&&!committing){activeRead?.abort();try{await api()?.cancelOriginalLibraryV2?.();}catch{}emit();}
 else if(phase==='paused'||phase==='preflight'){if(requested){batch.cancelled++;requested=null;}phase='idle';next();}else emit();
 return true;
 }
 async function cancel(){if(!state().busy)return false;
 if(batch)return cancelBatch();
 const previous=phase,epoch=++scanToken;phase='canceling-scan';emit();
 try{if(previous==='connecting')await api()?.disconnectOriginalLibrary?.();else await api()?.cancelOriginalLibraryV2?.();}
 catch{if(epoch===scanToken)stopScan('No se confirmó la cancelación nativa.','error');return false;}
 if(epoch===scanToken&&phase==='canceling-scan')stopScan('Consulta cancelada · catálogo parcial.','partial');return true;
 }""")
p.write_text(s)
p=dest/'library-download-use-case.mjs' ;s=p.read_text()
s=replace(s,'function confirm(selected,options){','async function confirm(selected,options){')
s=replace(s,"mergeSelection(selected);\n  const target=collectionTarget(selected,typeOf);\n  if(target)navigate(target);\n  if(!startDownload(eligible,options))throw Error(errorMessage()||'No se inició la descarga. Revisa conexión y espacio.');\n  recordPending(eligible.map(book=>book.id));",
"if(!await startDownload(eligible,options))throw Error(errorMessage()||'No se inició la descarga. Revisa conexión y espacio.');\n  mergeSelection(selected);\n  const target=collectionTarget(selected,typeOf);\n  if(target)navigate(target);\n  recordPending(eligible.filter(book=>!isLocal(book)).map(book=>book.id));")
p.write_text(s)
p=dest/'library-import-workflow.mjs';s=p.read_text()
s=replace(s,'getConstraints:()=>drive.constraints(),getPending,onConfirm:selection.confirm,','getConstraints:()=>drive.constraints(),getFreshConstraints:()=>drive.freshConstraints(),getPending,onConfirm:selection.confirm,onDisconnect:()=>drive.disconnect(),')
s=replace(s,' function resumeDrive(){\n  const d=getDriveState(),gate=drive.constraints();',' async function resumeDrive(){\n  const d=getDriveState();let gate;try{gate=await drive.freshConstraints();}catch{return {kind:"message",message:"Conexión no confirmada."};}')
s=replace(s,"  drive.resume();return {kind:'done'};","  await drive.resume();return {kind:'done'};")
p.write_text(s)
p=dest/'library-screen.mjs';s=p.read_text()
s=replace(s,'function importCommand(source,id){\n    const result=workflow.command(source,id);','async function importCommand(source,id){\n    const result=await workflow.command(source,id);')
p.write_text(s)
p=dest/'library-drive-dialog-r49.mjs';s=p.read_text()
s=replace(s,"onRetry,canDownload,getConstraints=()=>({network:'unknown',bytes:null}),","onRetry,onDisconnect,canDownload,getConstraints=()=>({network:'unknown',bytes:null}),getFreshConstraints=async()=>getConstraints(),")
s=replace(s,"head.append(title,search,retry,close);","const disconnect=circularIcon('close','Desconectar Drive sintetica',()=>{void onDisconnect?.();});disconnect.hidden=true;head.append(title,search,retry,disconnect,close);")
s=replace(s,"modal=null,lastError='';","modal=null,lastError='',submitting=false;")
s=cut(s,' function submit(){',' function choice(',''' async function submit(){
  if(closed||confirm.disabled||submitting)return;
  const list=selected();if(!list.length)return;
  submitting=true;render();let gate;
  try{gate=await getFreshConstraints();}catch(e){lastError=e.message;submitting=false;render();return;}
  submitting=false;if(closed)return;render();
  const begin=async(allowMobile=false)=>{if(closed||submitting)return false;submitting=true;render();try{
    const accepted=await onConfirm(list,{wifiOnly:onlyWifi,allowMobile});submitting=false;if(accepted!==false){done();return true;}render();return false;
  }catch(e){submitting=false;lastError=e.message;render();return false;}};
  if(gate.network==='wifi'&&list.some(b=>b.modifiedTime==='legacy-v1')){modal=themedPrompt(panel,{title:'Tamaño no informado',detail:'El servidor no informa el tamaño de uno o más libros. ¿Descargar?',icon:'drive',confirmIcon:'drive',confirmLabel:'Descargar',onConfirm:()=>begin(false)});}
  else if(gate.network==='wifi')await begin(false);
  else if(!onlyWifi&&gate.network==='other')modal=mobilePrompt(panel,list.length,selectedBytes(list),()=>begin(true),list.some(b=>b.modifiedTime==='legacy-v1'));
  else{lastError='Conexión no confirmada.';render();}
 }''')
s=replace(s,"retry.disabled=s.busy;retry.classList.toggle","disconnect.hidden=!s.connected;disconnect.disabled=submitting;retry.disabled=s.busy;retry.classList.toggle")
s=replace(s,"confirm.disabled=s.busy||!list.length","confirm.disabled=submitting||s.busy||!list.length")
p.write_text(s)
