import {emitNarration} from './sound-mixer.mjs';
import {pickLocalVoices,localVoiceInventory,normalizeLanguageTag,languageLabel} from './voice-policy.mjs';
import {nativeReaderSpeech,readerSpeechPort} from './reader-speech-port.mjs';
/** Local voice, typed native owner for each reader; no remote voice or legacy fallback. */
export function createNarrator(host,segments,{onSegment=()=>{},onState=()=>{},onRange=()=>{},language='es',speechOwner=null}={}){
 let index=0,offset=0,phase='ready',epoch=0,timer=0,u=null,rate=1,destroyed=false,startOffset=0;
 const native=nativeReaderSpeech(host),port=readerSpeechPort(host),owner=speechOwner||port?.createOwner(),locale=normalizeLanguageTag(language);
 const voices=()=>pickLocalVoices(native?(port?.current.voices||[]):localVoiceInventory(host),locale);
 const change=(p,message='')=>{phase=p;emitNarration(p);onState(p,message);};
 let barrier=Promise.resolve();
 function cancel(){epoch++;u=null;host.clearTimeout(timer);if(native){if(owner)barrier=barrier.catch(()=>{}).then(()=>owner.cancel());}else try{host.speechSynthesis?.cancel();}catch{}return barrier;}
 function fail(){void cancel().catch(()=>{});change('error','No se pudo iniciar la voz local.');}
 function finished(){u=null;host.clearTimeout(timer);const segment=segments[index];index++;offset=0;if(index>=segments.length){change('ended');return;}
  change('waiting');const generation=epoch;
  if(native){if(!owner){fail();return;}timer=host.setTimeout(()=>{if(epoch===generation&&phase==='waiting')fail();},segment.pause+8000);void owner.silence(segment.pause,t=>{if(epoch!==generation||destroyed)return;if(t==='end'){host.clearTimeout(timer);void run();}else if(t==='error'||t==='stop')fail();}).catch(()=>{if(epoch===generation)fail();});return;}
  timer=host.setTimeout(()=>{if(epoch===generation&&!destroyed)void run();},segment.pause);
 }
 function receive(generation,segment,type,at){if(generation!==epoch||destroyed)return;if(type==='start'){host.clearTimeout(timer);change('playing');}else if(type==='range'){offset=startOffset+at;onRange(segment,offset);}else if(type==='end')finished();else if(type==='error'||type==='stop')fail();}
 async function prepareNative(generation){try{await barrier;if(!owner||!port)throw Error('unavailable');await port.refresh();}catch{if(generation===epoch)change('unavailable','El motor local seguro no está disponible.');return false;}return generation===epoch&&!destroyed;}
 function noVoice(){if(native&&port&&!port.current.ready)return change('initializing','La voz de Android se está preparando. Vuelve a pulsar reproducir.');const label=languageLabel(locale);return change('unavailable',locale?'No hay una voz sin conexión para '+label+'. Instálala desde Android o elige otra voz en Ajustes de lectura.':'Idioma no identificado; no se elegirá una voz incorrecta.');}
 function speakBrowser(text,voice,generation,segment){u=new host.SpeechSynthesisUtterance(text);u.voice=voice;u.rate=rate;u.lang=voice.lang;u.onstart=()=>receive(generation,segment,'start',0);u.onboundary=e=>receive(generation,segment,'range',e.charIndex||0);u.onend=()=>receive(generation,segment,'end',0);u.onerror=()=>receive(generation,segment,'error',0);host.speechSynthesis.speak(u);}
 async function run(){const generation=epoch;if(destroyed||!segments.length||index>=segments.length)return change('ended');
  if(native&&!await prepareNative(generation))return;
  const voice=voices()[0];if(!voice)return noVoice();
  const segment=segments[index],text=segment.text.slice(offset);if(!text.trim())return finished();startOffset=offset;onSegment(segment,index,offset);change('starting');timer=host.setTimeout(()=>{if(generation===epoch&&phase==='starting')fail();},8000);
  try{if(native){await owner.speak(text,voice.voiceURI||voice.name,rate,(t,at)=>receive(generation,segment,t,at));}else speakBrowser(text,voice,generation,segment);}catch{if(generation===epoch)fail();}
 }
 function voiceEvent(){if(['unavailable','initializing'].includes(phase)&&voices().length)change('ready','Voz local disponible. Pulsa reproducir.');else onState(phase);}
 const unsubscribe=port?.subscribe(voiceEvent);if(port)void port.refresh().catch(()=>{});else host.speechSynthesis?.addEventListener?.('voiceschanged',voiceEvent);
 return {get phase(){return phase;},get index(){return index;},get available(){return voices().length>0;},get preferredVoice(){return voices()[0]||null;},get language(){return locale;},play(at){void cancel().catch(()=>{});if(Number.isInteger(at)){index=Math.max(0,Math.min(segments.length-1,at));offset=0;}if(index>=segments.length){index=0;offset=0;}void run();},pause(){void cancel().catch(()=>{});change('paused');},seek(at,{autoplay=false,within=0}={}){void cancel().catch(()=>{});index=Math.max(0,Math.min(segments.length-1,at));offset=Math.max(0,Math.min(segments[index]?.text.length||0,within));if(autoplay)void run();else change('paused');},setRate(v){rate=Math.max(.5,Math.min(2,Number(v)||1));},destroy(){destroyed=true;void cancel().catch(()=>{});emitNarration('destroyed');unsubscribe?.();host.speechSynthesis?.removeEventListener?.('voiceschanged',voiceEvent);}};
}
