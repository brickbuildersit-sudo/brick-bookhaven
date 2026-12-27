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
