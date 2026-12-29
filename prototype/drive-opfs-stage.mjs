/** Bounded binary transport staged to origin-private disk; never collect source chunks in JS.
 * Existing importer still owns final validation and commit. OPFS is transient, not the normalized vault. */
const DIRECTORY='bookhaven-drive-stage-v1',NAME=/^drive-[0-9a-f]{32}\.tmp$/;
export function createDriveOpfsStage(host=window){
 let directory=null,initializing=null,active=null;
 async function ready(){if(directory)return true;if(initializing)return initializing;
  initializing=(async()=>{try{if(typeof host.navigator?.storage?.getDirectory!=='function')return false;const root=await host.navigator.storage.getDirectory();const dir=await root.getDirectoryHandle(DIRECTORY,{create:true});
   // Single trusted product document, one operation. Remove only our own stale staging names.
   for await(const [name,entry]of dir.entries())if(entry.kind==='file'&&NAME.test(name))await dir.removeEntry(name);await verifyWritable(dir);directory=dir;return true;
  }catch{return false;}finally{initializing=null;}})();return initializing;
 }
 async function verifyWritable(dir){const probe='drive-00000000000000000000000000000000.tmp';let writer=null;try{const f=await dir.getFileHandle(probe,{create:true});if(typeof f.createWritable!=='function')throw Error('Unsupported OPFS');writer=await f.createWritable({keepExistingData:false});await writer.abort();writer=null;}finally{try{await writer?.abort();}catch{}await dir.removeEntry(probe);}}
 async function availableBytes(){if(!await ready())return null;try{const {quota,usage}=await host.navigator.storage.estimate();return Number.isFinite(quota)&&Number.isFinite(usage)&&quota>=usage?Math.floor((quota-usage)/2):null;}catch{return null;}}
 async function admit(windowPort,descriptor,signal){if(active||!windowPort||signal?.aborted||!Number.isSafeInteger(descriptor.size)||descriptor.size<1)return false;const capacity=await availableBytes();return capacity!==null&&descriptor.size<=capacity&&!active&&!signal?.aborted;}
 async function cleanup(owner){if(active!==owner)return false;try{await owner.directory.removeEntry(owner.path);return true;}catch{directory=null;return false;}finally{if(active===owner)active=null;}}
 async function cancelResources(session,writer,owner){try{await session?.cancel();}catch{}try{await writer?.abort();}catch{}await cleanup(owner);}
 async function openWriter(path){if(!NAME.test(path))throw Error('Identificador temporal inválido.');const file=await directory.getFileHandle(path,{create:true});if(typeof file.createWritable!=='function')throw Error('El almacenamiento temporal no admite escritura segura.');return {file,writer:await file.createWritable({keepExistingData:false})};}
 async function fromWindow(windowPort,descriptor,signal){
  if(!await admit(windowPort,descriptor,signal))throw Error('No hay almacenamiento temporal seguro disponible.');
  const {handle,generation,size,name,type}=descriptor;const path='drive-'+handle+'.tmp',owner={path,directory};active=owner;let session=null,writer=null,success=false;
  try{const opened=await openWriter(path);writer=opened.writer;session=await windowPort.open(handle,generation);if(session.size!==size)throw Error('Longitud de archivo no coincide con la descarga.');
   if(signal?.aborted)throw Error('Descarga cancelada.');await session.stream.pipeTo(writer,{signal});writer=null;const staged=await opened.file.getFile();if(staged.size!==size||signal?.aborted)throw Error('Copia temporal incompleta o cancelada.');
   success=true;return Object.freeze({file:new File([staged],name,{type}),cleanup:()=>cleanup(owner)});
  }finally{if(!success)await cancelResources(session,writer,owner);}
 }
 return Object.freeze({ready,availableBytes,fromWindow});
}
