// Both ports belong to one authenticated document; storage/Drive commands serialize,
// foreground voice uses the same wire without sharing its storage queue.
import {createForegroundSpeechFacade} from './foreground-game-speech.mjs';
import {createNativeDriveFacade} from './native-drive-facade.mjs';
import {createOfflineUpdateFacade} from './offline-update-facade.mjs';
function assertFresh(host){
 if(['BookhavenAndroid','BookhavenLocalSpeech','BookhavenUpdates'].some(k=>k in host))throw Error('Existing native facade');
}
export async function installComposedHost(secure,storage,host,{updateStatus=false}={}){
 assertFresh(host);
 let closed=false,voice,drive,update;
 const close=()=>{if(!closed){closed=true;voice?.close();drive?.close();update?.close();}};
 host.addEventListener('pagehide',close,{once:true});
 try{
  voice=await createForegroundSpeechFacade(secure,host);
  if(closed){voice.close();throw Error('Composed host closed');}
  drive=createNativeDriveFacade(storage,host);
  if(updateStatus){update=await createOfflineUpdateFacade(secure,host);if(closed){update.close();throw Error("Composed host closed");}}
  assertFresh(host);
  if(Object.keys(voice.api).some(k=>Object.hasOwn(drive.api,k)))throw Error('Overlapping native capabilities');
  const api=Object.freeze({...voice.api,...drive.api});
  Object.defineProperty(host,'BookhavenAndroid',{value:api,writable:false,configurable:false});
  if(update)Object.defineProperty(host,'BookhavenUpdates',{value:update.api,writable:false,configurable:false});
  return {close};
 }catch(error){close();throw error;}
}
