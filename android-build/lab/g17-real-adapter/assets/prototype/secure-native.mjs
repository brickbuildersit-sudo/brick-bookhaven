/** Cut 1: explicit async durability; never install legacy bridges when secure capability absent. */
export function createSecureNative(channel,nav,{timeout=5000,maxPending=32}={}){
  if(!channel||typeof channel.postMessage!=='function'||typeof nav!=='string'||!/^[a-f0-9-]{36}$/.test(nav))throw new Error('SECURE_BRIDGE_UNAVAILABLE');
  let sequence=0,closed=false,snapshot=null;
  const pending=new Map();
  const finish=(id,fn,value)=>{const item=pending.get(id);if(!item)return;pending.delete(id);clearTimeout(item.timer);item[fn](value);};
  channel.onmessage=event=>{
    let reply;try{reply=JSON.parse(event.data);}catch{return;}
    if(closed||reply?.nav!==nav||!Number.isSafeInteger(reply.id)||!pending.has(reply.id)||typeof reply.ok!=='boolean')return;
    finish(reply.id,reply.ok?'resolve':'reject',reply.ok?reply.value:new Error(String(reply.error||'DENIED')));
  };
  function call(op,...args){
    if(closed||pending.size>=maxPending||sequence>=Number.MAX_SAFE_INTEGER)return Promise.reject(new Error('SECURE_BRIDGE_CLOSED_OR_BUSY'));
    const id=++sequence,request=JSON.stringify({nav,id,op,args});
    if(new TextEncoder().encode(request).length>32768)return Promise.reject(new Error('MESSAGE_TOO_LARGE'));
    return new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>finish(id,'reject',new Error('BRIDGE_TIMEOUT')),timeout);
      pending.set(id,{resolve,reject,timer});
      try{channel.postMessage(request);}catch(err){finish(id,'reject',err);}
    });
  }
  async function refresh(){
    const value=await call('snapshot');
    if(!value||typeof value.readingPositions!=='string'||typeof value.availableVoices!=='string'||typeof value.speechReady!=='boolean')throw new Error('INVALID_SNAPSHOT');
    snapshot=Object.freeze({...value});return snapshot;
  }
  async function saveReadingPosition(...args){
    const value=await call('saveReadingPosition',...args);
    if(typeof value?.saved!=='boolean'||typeof value.readingPositions!=='string')throw new Error('INVALID_SAVE_REPLY');
    if(snapshot)snapshot=Object.freeze({...snapshot,readingPositions:value.readingPositions});
    return value.saved;
  }
  async function forgetReadingPosition(id){
    const value=await call('forgetReadingPosition',id);
    if(typeof value!=='string')throw new Error('INVALID_FORGET_REPLY');
    if(snapshot)snapshot=Object.freeze({...snapshot,readingPositions:value});
  }
  function close(){closed=true;snapshot=null;for(const id of pending.keys())finish(id,'reject',new Error('BRIDGE_CLOSED'));channel.onmessage=null;}
  return Object.freeze({call,refresh,close,saveReadingPosition,forgetReadingPosition,
    readingPositions:()=>snapshot?.readingPositions??'{}',
    speechReady:()=>snapshot?.speechReady??false,
    availableVoices:()=>snapshot?.availableVoices??'[]',
    voices:()=>snapshot?.voices??'[]',
    roomMusicState:()=>snapshot?.roomMusicState??'{}',
    updateStatus:()=>snapshot?.updateStatus??'{}'});
}
