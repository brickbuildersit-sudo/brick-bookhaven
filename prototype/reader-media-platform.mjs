import {createNarrator} from './reader-narrator.mjs';
import {localVoiceInventory} from './voice-policy.mjs';
import {nativeReaderSpeech,readerSpeechPort} from './reader-speech-port.mjs';
/** Browser/native reader platform capability adapter. Native commands are owner scoped. */
export function createReaderMediaPort(host){
 const typed=readerSpeechPort(host),owner=typed?.createOwner();if(typed)void typed.refresh().catch(()=>{});
 return Object.freeze({
  createSpeech:(queue,hooks)=>createNarrator(host,queue,{...hooks,speechOwner:owner}),
  getVoices:()=>nativeReaderSpeech(host)?(typed?.current.voices||[]):localVoiceInventory(host),
  get canExport(){return !!owner;},get canInstallVoice(){return !!owner;},
  exportWav:(text,voice,title)=>owner?owner.cancel().then(()=>owner.endMedia()).then(()=>owner.exportWav(text,voice,title)):Promise.reject(Error('READER_NATIVE_UNAVAILABLE')),
  installVoice:()=>owner?owner.installVoice():Promise.reject(Error('READER_NATIVE_UNAVAILABLE')),endMedia:()=>owner?.endMedia().catch(()=>{}),mediaState:args=>owner?.mediaState(args),
  subscribe:(transport,wav)=>owner?owner.subscribe(e=>{if(e.transport)transport({detail:e.transport});if(e.wav)wav({detail:e.wav});}):()=>{}
 });
}
export function browserReaderMedia(){return createReaderMediaPort(globalThis.window);}
