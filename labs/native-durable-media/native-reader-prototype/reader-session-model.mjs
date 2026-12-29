// Private deterministic contract model, not product code, not Android runtime.
// Native host is the sole authority for the current visible reader intent.
// Existing authority supplies a non-extendible deadline, not a new TTL.
const int=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const same=(a,b)=>a&&b&&['entry','incarnation','media','revision','epoch'].every(k=>a[k]===b[k]);
const error=code=>Object.assign(new Error(code),{code});
export class ReaderSessionModel {
 #clock;#authority;#receipt;#active=null;#seen=new Set();#store=new Map();
 constructor({clock,authority,receipt}){this.#clock=clock;this.#authority=authority;this.#receipt=receipt;}
 #check(t){
  if(this.#active!==t||t.cancelled||!same(t.owner,this.#authority.current()))throw error('STALE');
  if(this.#clock()>=t.deadline)throw error('EXPIRED');
 }
 #close(t){if(!t.closed){t.closed=true;t.abort.abort();t.source?.close();}}
 #finish(t,phase,reason='OK'){
  // no secret, source path, range token, pixel or grant in receipt
  const state=Object.freeze({request:t.request,owner:Object.freeze({...t.owner}),phase,reason});
  this.#store.set(t.request,state);this.#receipt(state);return state;
 }
 begin({request,owner,deadline}){
  if(typeof request!=='string'||!/^r[0-9]{1,12}$/.test(request)||this.#seen.has(request)||this.#active||
    !same(owner,this.#authority.current())||deadline!==this.#authority.deadline()||!int(deadline,this.#clock()+1,Number.MAX_SAFE_INTEGER))throw error('DENIED');
  this.#seen.add(request);let t={request,owner:{...owner},deadline,abort:new AbortController(),source:null,closed:false,cancelled:false,pageInFlight:false,pages:0};
  this.#active=t;this.#finish(t,'OPENING');return Object.freeze({request});
 }
 async initialize(request){
  let t=this.#active;if(!t||t.request!==request)throw error('DENIED');
  try{this.#check(t);const source=await this.#authority.openVerified(t.owner,t.abort.signal);
   // close late-arriving source if cancellation raced before assignment
   if(t.closed){source.close();throw error('STALE');}t.source=source;this.#check(t);
   const pages=await source.index(t.abort.signal);this.#check(t);
   if(!int(pages,1,1200))throw error('INDEX');
   t.pages=pages;this.#finish(t,'READY');return true;
  }catch(e){if(this.#active===t){this.#close(t);this.#active=null;this.#finish(t,e.code==='EXPIRED'?'EXPIRED':e.code==='STALE'?'CANCELLED':'FAILED',e.code||'OTHER');}return false;}
 }
 async page(request,ordinal){
  const t=this.#active;if(!t||t.request!==request||!t.pages||t.pageInFlight||!int(ordinal,1,t.pages))throw error('DENIED');
  this.#check(t);t.pageInFlight=true;let decoded=null;
  try{
   decoded=await t.source.decode(ordinal,t.abort.signal);this.#check(t);
   if(decoded.ordinal!==ordinal||!int(decoded.width,1,4096)||!int(decoded.height,1,4096)||!int(decoded.bytes,1,22*1024*1024)||decoded.bytes!==decoded.width*decoded.height*4||decoded.width*decoded.height*4>22*1024*1024)throw error('PIXEL_BOUND');
   // ownership transfer directly to native view; no transport window or cache replay
   this.#authority.present(t.owner,decoded);decoded=null;return true;
  }catch(e){if(this.#active===t){this.#close(t);this.#active=null;this.#finish(t,e.code==='EXPIRED'?'EXPIRED':e.code==='STALE'?'CANCELLED':'FAILED',e.code||'OTHER');}return false;}
  finally{decoded?.close();t.pageInFlight=false;}
 }
 cancel(request,owner){const t=this.#active;if(!t||t.request!==request||!same(owner,t.owner)||!same(owner,this.#authority.current()))return false;return this.#revoke(t,'CANCELLED');}
 ownerChanged(){const t=this.#active;return !!t&&!same(t.owner,this.#authority.current())&&this.#revoke(t,'CANCELLED');}
 sweep(){const t=this.#active;return !!t&&this.#clock()>=t.deadline&&this.#revoke(t,'EXPIRED');}
 #revoke(t,phase){t.cancelled=true;this.#active=null;this.#close(t);this.#authority.clear(t.owner);this.#finish(t,phase);return true;}
 observe(request,owner){const s=this.#store.get(request);if(!s||!same(s.owner,owner)||!same(owner,this.#authority.current()))return null;return s;}
 restart(){const t=this.#active;if(t)this.#revoke(t,'INTERRUPTED');}
}
