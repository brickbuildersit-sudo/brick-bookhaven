import {emitNarration} from './sound-mixer.mjs';
import {pickLocalVoices,localVoiceInventory,normalizeLanguageTag,languageLabel} from './voice-policy.mjs';
// Local speech adapter. No remote voices; no external network. Explicit silence
// is scheduled as separate work, and cancelled when changing reading position.
export function createNarrator(host,segments,{onSegment=()=>{},onState=()=>{},onRange=()=>{},language='es'}={}){
 let index=0,offset=0,phase='ready',id=null,epoch=0,timer=0,u=null,rate=1,serial=Date.now()%100000000000,destroyed=false,startOffset=0;
 const native=()=>host.BookhavenAndroid;const locale=normalizeLanguageTag(language);
 const voices=()=>pickLocalVoices(localVoiceInventory(host),locale);
 const change=(p,message='')=>{phase=p;emitNarration(p);onState(p,message);};
 function cancel(){epoch++;id=null;u=null;host.clearTimeout(timer);try{native()?native().cancel():host.speechSynthesis?.cancel();}catch{}}
 function fail(){cancel();change('error','No se pudo iniciar la voz local.');}
 function finished(){
  id=null;u=null;host.clearTimeout(timer);const segment=segments[index];index++;offset=0;
  if(index>=segments.length){change('ended');return;}
  change('waiting');const generation=epoch;
  // Native silence is used when available; the timer fallback also works in
  // web mode; no fabricated audio duration.
  if(typeof native()?.silence==='function'){id='bh-'+(++serial);try{native().silence(segment.pause,id);timer=host.setTimeout(()=>{if(epoch===generation&&phase==='waiting'){id=null;run();}},segment.pause+2000);return;}catch{id=null;}}
  timer=host.setTimeout(()=>{if(epoch===generation&&!destroyed)run();},segment.pause);
 }
 function run(){
  if(destroyed||!segments.length||index>=segments.length)return change('ended');
  const voice=voices()[0];if(!voice){if(typeof native()?.speechReady==='function'&&!native().speechReady())return change('initializing','La voz de Android se está preparando. Vuelve a pulsar reproducir.');const label=languageLabel(locale);return change('unavailable',locale?'No hay una voz sin conexión para '+label+'. Instálala desde Android o elige otra voz en Ajustes de lectura.':'Idioma no identificado; el texto está disponible, pero no se elegirá una voz incorrecta.');}
  const segment=segments[index];const text=segment.text.slice(offset);if(!text.trim())return finished();
  const generation=epoch;startOffset=offset;onSegment(segment,index,offset);change('starting');
  timer=host.setTimeout(()=>{if(generation===epoch&&phase==='starting')fail();},8000);
  try{
   if(native()){id='bh-'+(++serial);native().speak(text,id,voice.voiceURI||voice.name,rate);}
   else {u=new host.SpeechSynthesisUtterance(text);u.voice=voice;u.rate=rate;u.lang=voice.lang;
    u.onstart=()=>{if(generation===epoch){host.clearTimeout(timer);change('playing');}};
    u.onboundary=e=>{if(generation===epoch){offset=startOffset+(e.charIndex||0);onRange(segment,offset);}};
    u.onend=()=>{if(generation===epoch)finished();};u.onerror=()=>{if(generation===epoch)fail();};host.speechSynthesis.speak(u);}
  }catch{fail();}
 }
 function voiceEvent(){
  if(['unavailable','initializing'].includes(phase)&&voices().length)change('ready','Voz local disponible. Pulsa reproducir.');
  else onState(phase);
 }
 function waitingEvent(d){
  if(d.type==='end'){host.clearTimeout(timer);id=null;run();}
  else if(d.type==='error'){host.clearTimeout(timer);id=null;timer=host.setTimeout(run,segments[index-1]?.pause||500);}
 }
 const event=e=>{const d=e.detail||{};if(d.type==='voices'){voiceEvent();return;}if(!id||d.id!==id)return;
  if(phase==='waiting'){waitingEvent(d);return;}
  if(d.type==='start'){host.clearTimeout(timer);change('playing');}
  if(d.type==='range'&&Number.isFinite(d.offset)){offset=startOffset+d.offset;onRange(segments[index],offset);}
  if(d.type==='end')finished();else if(d.type==='error')fail();
 };
 host.addEventListener('bh-native-tts',event);
 return {get phase(){return phase;},get index(){return index;},get available(){return voices().length>0;},get preferredVoice(){return voices()[0]||null;},get language(){return locale;},play(at){cancel();if(Number.isInteger(at)){index=Math.max(0,Math.min(segments.length-1,at));offset=0;}if(index>=segments.length){index=0;offset=0;}run();},pause(){cancel();change('paused');},seek(at,{autoplay=false,within=0}={}){cancel();index=Math.max(0,Math.min(segments.length-1,at));offset=Math.max(0,Math.min(segments[index]?.text.length||0,within));if(autoplay)run();else change('paused');},setRate(v){rate=Math.max(.5,Math.min(2,Number(v)||1));},destroy(){destroyed=true;cancel();emitNarration('destroyed');host.removeEventListener('bh-native-tts',event);}};
}
