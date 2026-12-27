/** Cut 1: explicit async durability; never install legacy bridges when secure capability absent. */
export function createSecureNative(channel,nav,{timeout=5000,maxPending=32,fixtureDrive=false}={}){
  if(!channel||typeof channel.postMessage!=='function'||typeof nav!=='string'||!/^[a-f0-9-]{36}$/.test(nav))throw new Error('SECURE_BRIDGE_UNAVAILABLE');
  let sequence=0,closed=false,snapshot=null,eventSequence=0,driveGeneration=-1,disconnectedAt=-1;
  let updateRevision=0,lastUpdate=null,refreshOrder=0,appliedRefresh=0,readingRevision=0;
  const subscribers=new Set();
  const pending=new Map();
  const finish=(id,fn,value)=>{const item=pending.get(id);if(!item)return;pending.delete(id);clearTimeout(item.timer);item[fn](value);};
  channel.onmessage=event=>{
    let reply;try{if(typeof event.data!=='string'||new TextEncoder().encode(event.data).length>524288)return;reply=JSON.parse(event.data);}catch{return;}
    if(closed||reply?.nav!==nav)return;
    if(typeof reply.event==='string'){receiveEvent(reply);return;}
    if(closed||reply?.nav!==nav||!Number.isSafeInteger(reply.id)||!pending.has(reply.id)||typeof reply.ok!=='boolean')return;
    finish(reply.id,reply.ok?'resolve':'reject',reply.ok?reply.value:new Error(String(reply.error||'DENIED')));
  };
  const eventNames=new Set(['bh-original-library','bh-private-update','bh-native-tts','bh-wav-export','bh-media-control','bh-local-speech','bh-native-resume']);
  function receiveEvent(reply){
    if(!eventNames.has(reply.event)||!Number.isSafeInteger(reply.sequence)||reply.sequence<=eventSequence||!Object.hasOwn(reply,'detail'))return;
    const detail=reply.detail,name=reply.event;
    if(!validEventDetail(name,detail))return;
    if(name==='bh-original-library'){
      if(!detail||!Number.isSafeInteger(detail.generation)||detail.generation<0||detail.generation<driveGeneration||typeof detail.state!=='string')return;
      if(detail.generation===disconnectedAt&&!['disconnected','error'].includes(detail.state))return;
      driveGeneration=detail.generation;
      if(detail.state==='disconnected')disconnectedAt=detail.generation;
    }
    eventSequence=reply.sequence;
    if(name==='bh-private-update'){
      lastUpdate=JSON.stringify(detail);updateRevision++;
      if(snapshot)snapshot=Object.freeze({...snapshot,updateStatus:lastUpdate});
    }
    for(const subscriber of subscribers){try{subscriber(name,detail);}catch{}}
  }
  function subscribe(listener){if(closed||typeof listener!=='function')throw new Error('BRIDGE_CLOSED_OR_INVALID');subscribers.add(listener);return ()=>subscribers.delete(listener);}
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
  function parseShape(value,predicate){
    if(typeof value!=='string')return false;
    try{return predicate(JSON.parse(value));}catch{return false;}
  }
  const object=value=>!!value&&typeof value==='object'&&!Array.isArray(value);
  const validUpdate=value=>object(value)&&typeof value.state==='string'&&typeof value.linked==='boolean';
  function validEventDetail(name,value){
    if(name==='bh-native-resume')return value===null;
    if(name==='bh-media-control')return typeof value==='string'&&/^(play|pause|stop|previous|next|open)$/.test(value);
    if(!object(value))return false;
    if(name==='bh-private-update')return validUpdate(value);
    if(name==='bh-original-library')return typeof value.state==='string'&&value.state.length<=32
      &&Number.isSafeInteger(value.generation)&&value.generation>=0&&(!fixtureDrive||validFixtureDrive(value));
    if(name==='bh-wav-export')return typeof value.state==='string'&&/^(synthesizing|saving|saved|cancelled|error)$/.test(value.state)
      &&typeof value.message==='string'&&value.message.length<=1024;
    if(name==='bh-native-tts'&&value.type==='voices')return value.id==='';
    if(!['bh-native-tts','bh-local-speech'].includes(name)||typeof value.id!=='string')return false;
    if(!(name==='bh-local-speech'?/^bookhaven-[0-9]{1,12}$/:/^(bh|kids)-[0-9]{1,12}$/).test(value.id))return false;
    return name==='bh-native-tts'&&value.type==='range'?
      Number.isSafeInteger(value.offset)&&value.offset>=0&&value.offset<=4000:['start','end','error'].includes(value.type);
  }
  function validFixtureDrive(value){
    const states=['error','disconnected','connecting','connected','importing'];
    if(typeof value.message!=='string'||value.message.length>1024)return false;
    if(states.includes(value.state))return true;
    const asset=b=>object(b)&&['fixture-good-cbz','fixture-bad-cbz','fixture-slow-cbz'].includes(b.id)
      &&typeof b.title==='string'&&b.title.length<=160&&b.format==='cbz'&&Number.isSafeInteger(b.size)&&b.size>0&&b.size<=2097152;
    if(value.state==='importReady')return asset(value)&&typeof value.url==='string'&&/^\/__native_drive\/[a-f0-9]{32}$/.test(value.url);
    if(value.state!=='catalogV2'||!['','fixture-folder'].includes(value.folder)||!['fixture-next',null].includes(value.nextCursor))return false;
    return Array.isArray(value.folders)&&value.folders.length<=1&&value.folders.every(f=>object(f)&&f.id==='fixture-folder'&&typeof f.title==='string'&&f.title.length<=160)
      &&Array.isArray(value.books)&&value.books.length<=3&&value.books.every(b=>asset(b)&&b.modifiedTime==='fixture-v1'&&b.importable===true);
  }
  function validSnapshot(value){
    return object(value)&&Object.keys(value).length===8&&typeof value.speechReady==='boolean'
      &&parseShape(value.readingPositions,object)&&parseShape(value.availableVoices,Array.isArray)
      &&parseShape(value.voices,Array.isArray)&&parseShape(value.roomMusicState,object)
      &&parseShape(value.updateStatus,validUpdate)
      &&['wifi','other','offline','unknown'].includes(value.downloadNetworkState)
      &&Number.isSafeInteger(value.availableDownloadBytes)&&value.availableDownloadBytes>=0;
  }
  function ensureOpen(){if(closed)throw new Error('BRIDGE_CLOSED');}
  async function refresh(){
    const order=++refreshOrder,updateAt=updateRevision,readingAt=readingRevision;
    const value=await call('snapshot');ensureOpen();
    if(!validSnapshot(value))throw new Error('INVALID_SNAPSHOT');
    if(order<appliedRefresh)return snapshot;
    const next={...value};
    if(updateRevision!==updateAt)next.updateStatus=lastUpdate;
    if(snapshot&&readingRevision!==readingAt)next.readingPositions=snapshot.readingPositions;
    appliedRefresh=order;snapshot=Object.freeze(next);return snapshot;
  }
  async function saveReadingPosition(...args){
    const value=await call('saveReadingPosition',...args);ensureOpen();
    if(typeof value?.saved!=='boolean'||!parseShape(value.readingPositions,object))throw new Error('INVALID_SAVE_REPLY');
    readingRevision++;if(snapshot)snapshot=Object.freeze({...snapshot,readingPositions:value.readingPositions});
    return value.saved;
  }
  async function forgetReadingPosition(id){
    const value=await call('forgetReadingPosition',id);ensureOpen();
    if(!parseShape(value,object))throw new Error('INVALID_FORGET_REPLY');
    readingRevision++;if(snapshot)snapshot=Object.freeze({...snapshot,readingPositions:value});
  }
  function close(){closed=true;snapshot=null;lastUpdate=null;subscribers.clear();for(const id of pending.keys())finish(id,'reject',new Error('BRIDGE_CLOSED'));channel.onmessage=null;}
  return Object.freeze({call,refresh,close,subscribe,saveReadingPosition,forgetReadingPosition,
    readingPositions:()=>snapshot?.readingPositions??'{}',
    speechReady:()=>snapshot?.speechReady??false,
    availableVoices:()=>snapshot?.availableVoices??'[]',
    voices:()=>snapshot?.voices??'[]',
    roomMusicState:()=>snapshot?.roomMusicState??'{}',
    updateStatus:()=>snapshot?.updateStatus??'{}',
    getNetworkState:()=>call('downloadNetworkState'),availableDownloadBytes:()=>call('availableDownloadBytes')});
}

/** Explicit adapter for callers migrating to asynchronous commands. No global installation or fallback. */
export function makeTypedFacade(secure){
  const command=name=>(...args)=>secure.call(name,...args);
  const android=Object.freeze({
    connectOriginalLibrary:command('connectOriginalLibrary'),connectOriginalLibraryV2:command('connectOriginalLibraryV2'),
    refreshOriginalLibrary:command('refreshOriginalLibrary'),disconnectOriginalLibrary:command('disconnectOriginalLibrary'),
    refreshOriginalLibraryV2:command('refreshOriginalLibraryV2'),cancelOriginalLibraryV2:command('cancelOriginalLibraryV2'),
    importOriginalBook:command('importOriginalBook'),importOriginalPdf:command('importOriginalPdf'),
    previewOriginalPdf:command('previewOriginalPdf'),previewOriginalPdfExplicit:command('previewOriginalPdfExplicit'),
    cancelOriginalPreview:command('cancelOriginalPreview'),setOriginalWifiOnly:command('setOriginalWifiOnly'),
    downloadNetworkState:secure.getNetworkState,availableDownloadBytes:secure.availableDownloadBytes,
    saveReadingPosition:secure.saveReadingPosition,readingPositions:secure.readingPositions,forgetReadingPosition:secure.forgetReadingPosition,
    exportPassageWav:command('exportPassageWav'),mediaState:command('mediaState'),silence:command('silence'),endMedia:command('endMedia'),
    setRoomMusic:command('setRoomMusic'),roomMusicState:secure.roomMusicState,installLocalVoices:command('installLocalVoices'),
    speechReady:secure.speechReady,availableVoices:secure.availableVoices,speak:command('speak'),cancel:command('cancel')
  });
  const localSpeech=Object.freeze({voices:secure.voices,speak:command('localSpeak'),stop:command('localStop')});
  const updates=Object.freeze({status:secure.updateStatus,check:command('updateCheck'),link:command('updateLink'),
    download:command('updateDownload'),cancel:command('updateCancel'),install:command('updateInstall')});
  return Object.freeze({android,localSpeech,updates});
}
