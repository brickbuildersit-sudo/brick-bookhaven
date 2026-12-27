export function serialStorageTransport(underlying){
 let tail=Promise.resolve(),closed=false,pending=0;
 return {call(op,...args){
  if(closed||pending>=8)return Promise.reject(Error('Storage transport closed or busy'));
  pending++;
  const job=tail.then(()=>{if(closed)throw Error('Storage transport closed');return underlying.call(op,...args);}).then(value=>{if(closed)throw Error('Storage transport closed');return value;});
  tail=job.catch(()=>{});return job.finally(()=>pending--);
 },close(){closed=true;underlying.close?.();}};
}
