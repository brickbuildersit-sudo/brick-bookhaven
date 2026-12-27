// Explicit LAB-only facades for the real V2 catalog. Native owns every grant.
export function installNativeDrive(secure,host=window){
 let generation=0,closed=false,active=null;
 const call=(...args)=>secure.call(...args);
 const event=(state,extra={},epoch=generation)=>{if(!closed&&epoch===generation)host.dispatchEvent(new CustomEvent('bh-original-library',{detail:{...extra,state,generation:epoch}}));};
 const fail=(error,epoch,id)=>event('error',{message:error?.message||'Drive denied',id},epoch);
 const invoke=(job,epoch,id)=>Promise.resolve().then(job).catch(error=>fail(error,epoch,id));
 const connect=()=>{const epoch=++generation;event('connecting');void invoke(async()=>{await call('libraryDriveConnect');event('connected',{},epoch);},epoch);};
 const page=(folder,cursor)=>{const epoch=generation;void invoke(async()=>event('catalogV2',await call('libraryDrivePage',folder,cursor),epoch),epoch);};
 function download(id,kind,version,size){
  const epoch=generation;active=id;void invoke(async()=>{
   const request=await call('libraryDriveStart',id,kind,version,size);
   for(let n=0;n<100&&active===id&&epoch===generation&&!closed;n++){
    const result=await call('libraryDrivePoll',request);if(active!==id||epoch!==generation||closed)return;
    if(result?.status==='READY'){active=null;event('importReady',{id,format:kind,url:result.url},epoch);return;}
    if(result?.status!=='PENDING')throw Error('Invalid Drive transfer state');
    await new Promise(resolve=>setTimeout(resolve,300));
   }
   if(active===id&&epoch===generation){active=null;await call('libraryDriveCancel');throw Error('Drive transfer expired');}
  },epoch,id);
 }
 function cancel(){active=null;const epoch=++generation;void invoke(()=>call('libraryDriveCancel'),epoch);}
 function disconnect(){cancel();const epoch=generation;void invoke(async()=>{await call('libraryDriveDisconnect');event('disconnected',{},epoch);},epoch);}
 host.BookhavenAndroid=Object.freeze({connectOriginalLibraryV2:connect,refreshOriginalLibraryV2:page,importOriginalBook:download,cancelOriginalLibraryV2:cancel,disconnectOriginalLibrary:disconnect,downloadNetworkState:()=> 'wifi',availableDownloadBytes:()=> 4*1024*1024,setOriginalWifiOnly:()=>{}});
 return {close(){closed=true;generation++;active=null;delete host.BookhavenAndroid;}};
}
