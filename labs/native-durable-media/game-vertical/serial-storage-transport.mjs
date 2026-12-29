export function serialStorageTransport(underlying){
 let tail=Promise.resolve(),closed=false,pending=0;
 return {call(op,...args){
  if(closed||pending>=8)return Promise.reject(Error('Storage transport closed or busy'));
  pending++;
  const job=tail.then(()=>{if(closed)throw Error('Storage transport closed');return underlying.call(op,...args);}).then(value=>{if(closed)throw Error('Storage transport closed');return value;});
  tail=job.catch(()=>{});return job.finally(()=>pending--);
 },close(){closed=true;underlying.close?.();}};
}

// A lost read-only grant reply has no durable side effect. Never retry a mutation
// or a stale/denied owner; the old unused capability remains short-lived.
export async function readGrantWithRetry(secure,args,stillCurrent,wait=()=>new Promise(r=>setTimeout(r,250))){
 const fixed=[...args];try{return await secure.call('libraryRead',...fixed);}
 catch(error){if(error?.message!=='BRIDGE_TIMEOUT'||!stillCurrent())throw error;await wait();if(!stillCurrent())throw Error('Stale native read retry');return secure.call('libraryRead',...fixed);}
}

// Opening an immutable source is idempotent for exactly the same native owner.
// If the reply was lost, either recover the same handle once or revoke that owner.
export async function cancelSourceRange(secure,owner){
 try{if(await secure.call('libraryCancelSourceRange',...owner)!==true)throw Error('Range cancellation unconfirmed');}
 catch(error){secure.close?.();throw error;}
}
export async function openSourceRangeWithRetry(secure,args,stillCurrent,wait=()=>new Promise(r=>setTimeout(r,250)),onRetry=()=>{}){
 const fixed=[...args];try{return await secure.call('libraryOpenSourceRange',...fixed);}
 catch(error){if(error?.message!=='BRIDGE_TIMEOUT')throw error;
  try{if(!stillCurrent())throw Error('Stale native range retry');await wait();if(!stillCurrent())throw Error('Stale native range retry');onRetry();return await secure.call('libraryOpenSourceRange',...fixed);}
  catch(failure){await cancelSourceRange(secure,fixed).catch(()=>{});throw failure;}
 }
}
export async function closeSourceRangeRecover(secure,owner,handle){
 try{if(await secure.call('libraryCloseSourceRange',handle)!==true)throw Error('Range close unconfirmed');}
 catch(error){if(error?.message!=='BRIDGE_TIMEOUT')throw error;await cancelSourceRange(secure,owner);}
}


/** One exact native window, bounded before allocation. Keep the native grant,
 * authorization, response headers and close protocol in the caller. */
export async function readExactNativeRange(response,size,signal){
 if(!Number.isSafeInteger(size)||size<1||size>4*1024*1024)throw Error('Native range bounds');
 const reader=response.body?.getReader();if(!reader)throw Error('Native stream unavailable');
 const check=()=>{if(signal?.aborted)throw signal.reason||Error('Cancelled');};
 let cancelled=false;
 const stop=()=>{if(cancelled)return;cancelled=true;void reader.cancel(signal?.reason).catch(()=>{});};
 signal?.addEventListener('abort',stop,{once:true});
 try{
  const output=new Uint8Array(size);let bytes=0;
  while(true){
   check();const {value,done}=await reader.read();check();
   if(done)break;
   if(!(value instanceof Uint8Array)||!value.byteLength||value.byteLength>size-bytes)throw Error('Native range oversized or invalid');
   output.set(value,bytes);bytes+=value.byteLength;
  }
  if(bytes!==size)throw Error('Native range truncated');
  return output;
 }finally{
  signal?.removeEventListener('abort',stop);
  // Stream cancellation closes pending reads synchronously. Do not keep the
  // native owner lock waiting for a stalled cancel promise. The outer native
  // close/revoke protocol independently awaits confirmed lease cleanup.
  stop();reader.releaseLock();
 }
}
