// Both ports belong to one authenticated document; storage/Drive commands serialize,
// foreground voice uses the same wire without sharing its storage queue.
import {createForegroundSpeechFacade} from './foreground-game-speech.mjs';
import {createNativeDriveFacade} from './native-drive-facade.mjs';
function assertFresh(host){
 if(['BookhavenAndroid','BookhavenLocalSpeech','BookhavenUpdates'].some(k=>k in host))throw Error('Existing native facade');
}
export async function installComposedHost(secure,storage,host){
 assertFresh(host);
 let closed=false,voice,drive;
 const close=()=>{if(!closed){closed=true;voice?.close();drive?.close();}};
 host.addEventListener('pagehide',close,{once:true});
 try{
  voice=await createForegroundSpeechFacade(secure,host);
  if(closed){voice.close();throw Error('Composed host closed');}
  drive=createNativeDriveFacade(storage,host);
  assertFresh(host);
  if(Object.keys(voice.api).some(k=>Object.hasOwn(drive.api,k)))throw Error('Overlapping native capabilities');
  const api=Object.freeze({...voice.api,...drive.api});
  Object.defineProperty(host,'BookhavenAndroid',{value:api,writable:false,configurable:false});
  return {close};
 }catch(error){close();throw error;}
}
