import {createNarrator} from './reader-narrator.mjs';
import {localVoiceInventory} from './voice-policy.mjs';
// Browser / native platform adapter. Reader UI receives capabilities and events,
// never the bridge object itself.
export function createReaderMediaPort(host){
 const bridge=()=>host.BookhavenAndroid;
 return Object.freeze({
  createSpeech:(queue,hooks)=>createNarrator(host,queue,hooks),
  getVoices:()=>localVoiceInventory(host),
  get canExport(){return typeof bridge()?.exportPassageWav==='function';},
  get canInstallVoice(){return typeof bridge()?.installLocalVoices==='function';},
  exportWav:(text,voice,title)=>bridge().exportPassageWav(text,voice,title),
  installVoice:()=>bridge().installLocalVoices(),
  endMedia:()=>bridge()?.endMedia?.(),
  mediaState:args=>bridge()?.mediaState?.(...args),
  subscribe:(transport,wav)=>{
   host.addEventListener('bh-media-control',transport);host.addEventListener('bh-wav-export',wav);
   return ()=>{host.removeEventListener('bh-media-control',transport);host.removeEventListener('bh-wav-export',wav);};
  }
 });
}
export function browserReaderMedia(){return createReaderMediaPort(globalThis.window);}