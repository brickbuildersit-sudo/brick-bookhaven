// Explicit foreground speech compatibility facade; not a native JS interface.
// No legacy position DB, background media, update or Drive authority.
export async function createForegroundSpeechFacade(secure,host){
 let closed=false,snapshot=null,revision=0;
 function validate(value){
  if(!value||Object.keys(value).length!==2||typeof value.speechReady!=='boolean'||typeof value.availableVoices!=='string'||value.availableVoices.length>65536)throw Error('Invalid voice snapshot');
  const voices=JSON.parse(value.availableVoices);
  if(!Array.isArray(voices)||voices.length>512||voices.some(v=>!v||typeof v.name!=='string'||typeof v.voiceURI!=='string'||typeof v.lang!=='string'||v.localService!==true))throw Error('Invalid local voices');
  return Object.freeze({...value});
 }
 async function refresh(){
  const request=++revision,value=validate(await secure.call('voiceSnapshot'));
  if(closed)throw Error('Speech closed');if(request===revision)snapshot=value;
 }
 await refresh();
 const call=op=>(...args)=>{
  if(closed)return;
  void secure.call(op,...args).catch(()=>{
   if(closed)return;
   // The reader consumes typed utterance errors, not returned promises.
   if(op==='speak'||op==='silence')host.dispatchEvent(new host.CustomEvent('bh-native-tts',{detail:{type:'error',id:args[1]}}));
  });
 };
 const facade=Object.freeze({speechReady:()=>!closed&&snapshot?.speechReady===true,availableVoices:()=>!closed?snapshot?.availableVoices??'[]':'[]',speak:call('speak'),cancel:call('cancel'),silence:call('silence')});
 const off=secure.subscribe((name,detail)=>{
  if(closed)return;
  if(name==='bh-native-tts'&&detail?.type==='voices'||name==='bh-native-resume'){
   void refresh().then(()=>{if(!closed)host.dispatchEvent(new host.CustomEvent(name,{detail}));}).catch(()=>{});return;
  }
  if(name==='bh-native-tts')host.dispatchEvent(new host.CustomEvent(name,{detail}));
 });
 const close=()=>{if(!closed){closed=true;snapshot=null;off();}};
 host.addEventListener('pagehide',close,{once:true});
 return {api:facade,close};
}
export async function installForegroundSpeech(secure,host){
 if('BookhavenAndroid' in host||'BookhavenLocalSpeech' in host)throw Error('Existing facade');
 const {api,close}=await createForegroundSpeechFacade(secure,host);
 if('BookhavenAndroid' in host||'BookhavenLocalSpeech' in host){close();throw Error('Existing facade');}
 Object.defineProperty(host,'BookhavenAndroid',{value:api,writable:false,configurable:false});
 return close;
}
