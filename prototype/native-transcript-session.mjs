import {BOOK_IMPORT_LIMITS} from './local-books.mjs';
import {WINDOW,require,int,pause,check,bytes,sameSource,sameOwner,args,validOwner} from './native-transcript-contract.mjs';
const BINARY_WINDOW=512*1024;
export async function readBoundedWindows(bound,offset,count,signal,readRange){
 require(int(offset,0,bound.owner.size)&&int(count,1,WINDOW)&&offset<=bound.owner.size-count,"Transcript binary logical bounds");
 const output=new Uint8Array(count);
 for(let at=0;at<count;){
  check(signal);const n=Math.min(BINARY_WINDOW,count-at);
  const data=await readRange({purpose:'transcript',handle:bound.handle,revision:bound.owner.revision,offset:offset+at,count:n,signal});
  check(signal);require(data instanceof Uint8Array&&data.length===n,'Transcript binary window length');
  output.set(data,at);at+=n;
 }
 return output;
}
export function createTranscriptSession({secure,resolveOwner,coordinate,readRange}){
 let active=null,acquiring=null,closing=Promise.resolve(),closed=false,lastWire=0;
 // Keep below existing raw-port token bucket without changing its global policy.
 async function call(op,...a){
  const elapsed=performance.now()-lastWire;if(elapsed<150)await pause(150-elapsed);
  require(bytes(JSON.stringify({id:Number.MAX_SAFE_INTEGER,nav:'00000000-0000-4000-8000-000000000000',op,args:a})).length<=16384,'Transcript wire bound');
  lastWire=performance.now();return secure.call(op,...a);
 }
 function exactOwner(key){const o=resolveOwner(key);require(validOwner(o),'Native transcript owner');return o;}
 async function cleanup(fixed){
  try{let result;try{result=await call('libraryTranscript2Close',...fixed)}catch(e){if(e.message!=='BRIDGE_TIMEOUT')throw e;result=await call('libraryTranscript2Close',...fixed)}require(result===true,'Transcript close uncertain');}
  catch(e){closed=true;secure.close?.();throw e;}
 }
 async function lease(key,expected,signal){
  require(!closed,'Transcript port closed');check(signal);
  const request=crypto.randomUUID(),fixed=args(request,expected);let ready=false;
  const started=performance.now();
  try{
   let result;
   // Retry only the same idempotent native proof operation, never another owner/task.
   try{result=await call('libraryTranscript2Open',...fixed)}catch(e){if(e.message!=='BRIDGE_TIMEOUT')throw e;check(signal);require(sameOwner(expected,exactOwner(key)),'Owner changed');result=await call('libraryTranscript2Open',...fixed)}
   for(;;){
    check(signal);require(sameOwner(expected,exactOwner(key)),'Owner changed');
    require(result?.request===request,'Transcript proof task mismatch');
    if(result.status==='ready'){
     require(result.handle===request&&sameOwner(result.owner,expected)&&int(result.owner.pages,1,BOOK_IMPORT_LIMITS.pdfPages),'Native physical count proof');
     ready=true;return {fixed,handle:request,owner:Object.freeze({...result.owner})};
    }
    require(result.status==='pending','Native PDF proof failed');
    require(performance.now()-started<BOOK_IMPORT_LIMITS.pdfTimeoutMs,'PDF proof expired');await pause(250);
    try{result=await call('libraryTranscript2Status',...fixed)}catch(e){if(e.message!=='BRIDGE_TIMEOUT')throw e;continue}
   }
  }finally{if(!ready)await cleanup(fixed)}
 }
 // This descriptor owns the native task for one visual/preparation/prepared phase.
 // Only visual read may refresh after a reader-position CAS; preparation/commit
 // holds the same catalog revision and fails closed on any concurrent source mutation.
 async function descriptor(key,{signal}={}){
  await closing;require(!active&&!acquiring&&!closed,'Transcript lease already active');
  const pending=coordinate(()=>lease(key,exactOwner(key),signal));acquiring=pending;
  let bound;
  try{bound=await pending;if(closed){await (closing=coordinate(()=>cleanup(bound.fixed)));throw Error('Transcript port closed');}}
  finally{acquiring=null;}
  let retired=false,locked=false,closePromise=null;
  const own=bound.owner;
  async function fresh(signal){
   require(!retired&&!closed,'Transcript descriptor retired');check(signal);
   const now=exactOwner(key);require(sameSource(own,now),'Transcript source changed');
   if(!sameOwner(bound.owner,now)){require(!locked,'Preparation revision changed');await cleanup(bound.fixed);bound=await lease(key,now,signal);require(bound.owner.pages===own.pages,'Physical page proof changed');}
   return bound;
  }
  const object={
   size:own.size,preparationSupported:true,get owner(){return bound.owner;},
   lockPreparation(){require(!retired,'Retired preparation source');locked=true;},
   async transact(action,signal){return coordinate(async()=>action(await fresh(signal)))},
   read(offset,count,{signal}={}){
    require(int(offset,0,own.size)&&int(count,1,WINDOW)&&offset+count<=own.size,'Transcript range bound');
    return object.transact(async b=>{
     return readBoundedWindows(b,offset,count,signal,readRange);
    },signal);
   },
   close(){
    if(retired)return closePromise||Promise.resolve();
    retired=true;if(active===object)active=null;
    closePromise=closing=coordinate(()=>cleanup(bound.fixed));return closePromise;
   }
  };
  Object.freeze(object);active=object;return object;
 }

 return {get active(){return active;},descriptor,call,exactOwner,async close(){closed=true;const pending=acquiring;if(pending)await pending.catch(()=>{});if(active)await active.close();await closing;}};
}
