import {emitNarration} from './sound-mixer.mjs';
import {autoBookLanguage,pickLocalVoices,localVoiceInventory,languageLabel} from './voice-policy.mjs';
/** Page narration only. Never select a browser voice that might need network. */
let nextNativeId=Date.now()%100000000000;
export function createLocalPlayer(controls, host=window) {
  const {play,pause,stop,status,exportButton,exportStatus,title,onPageEnd,bookLanguage} = controls;
  let phase='ready', offset=0, token=0, nativeId=null, utterance=null, pageText='', startTimer=0, exporting=false;
  const bridge=()=>host.BookhavenAndroid;
  const synth=()=>host.speechSynthesis;
  const language=()=>autoBookLanguage({doc:{blocks:[{kind:'paragraph',text:pageText}],language:bookLanguage}});
  const voices=()=>pickLocalVoices(localVoiceInventory(host),language());
  const render=(message='')=>{emitNarration(phase);
    if(exporting){play.disabled=true;pause.disabled=true;stop.disabled=true;return;}
    if(exportButton)exportButton.disabled=typeof bridge()?.exportPassageWav!=='function'||!voices().length||!pageText.trim()||pageText.length>3000;
    play.disabled=phase==='starting'||phase==='playing'||!pageText.trim()||!voices().length;
    pause.disabled=phase!=='playing';
    stop.disabled=phase==='ready';
    play.textContent=phase==='paused'?'Continuar':'Reproducir';
    status.textContent=message||(!pageText.trim()?'Esta página no contiene texto narrable.':voices().length?'Voz local · '+languageLabel(language())+' · sin conexión.':'No hay una voz local para '+languageLabel(language())+'. Instala una voz sin conexión en Android.');
  };
  const cancel=()=>{
    host.clearTimeout(startTimer);token++;nativeId=null;utterance=null;
    try {if(bridge())bridge().cancel(); else synth()?.cancel();} catch {}
  };
  const end=(error=false)=>{
    host.clearTimeout(startTimer);phase='ready';offset=0;nativeId=null;utterance=null;
    if(!error&&typeof onPageEnd==='function'){
      const next=onPageEnd();
      if(typeof next==='string'&&next.trim()){
        pageText=next;nativeOffset=0;run();return;
      }
    }
    render(error?'No se pudo reproducir con la voz local. Puedes volver a intentarlo.':onPageEnd?'Fin del libro.':'Página terminada.');
  };
  const run=()=>{
    const voice=voices()[0];
    if(!voice||!pageText.trim())return render();
    cancel();
    const now=token, start=offset, text=pageText.slice(start);
    const whenStart=()=>{if(now===token){host.clearTimeout(startTimer);phase='playing';render('Narrando esta página…');}};
    const whenEnd=error=>{if(now===token)end(error);};
    phase='starting';render('Preparando voz local…');
    startTimer=host.setTimeout(()=>{if(now===token&&phase==='starting'){cancel();end(true);}},8000);
    try {
      if(bridge()) {
        nativeId='bh-'+String(++nextNativeId);
        bridge().speak(text,nativeId,voice.voiceURI,1);
      } else if(synth()&&host.SpeechSynthesisUtterance) {
        const u=new host.SpeechSynthesisUtterance(text);utterance=u;
        u.voice=voice;u.lang=voice.lang;u.onstart=whenStart;u.onend=()=>whenEnd(false);u.onerror=()=>whenEnd(true);
        u.onboundary=e=>{if(now===token&&Number.isFinite(e.charIndex))offset=start+e.charIndex;};
        synth().speak(u);
      } else whenEnd(true);
    } catch {whenEnd(true);}
  };
  let nativeOffset=0;
  const nativeEvents=e=>{
    const d=e.detail||{};
    if(d.type==='voices'){if(phase==='ready'||phase==='paused')render();return;}
    if(!nativeId||d.id!==nativeId)return;
    if(d.type==='start'){host.clearTimeout(startTimer);phase='playing';render('Narrando esta página…');}
    if(d.type==='range'&&Number.isFinite(d.offset))offset=nativeOffset+d.offset;
    if(d.type==='end'||d.type==='error')end(d.type==='error');
  };
  const onVoices=()=>{if(phase==='ready'||phase==='paused')render();};
  play.onclick=()=>{nativeOffset=offset;run();};
  pause.onclick=()=>{cancel();phase='paused';render('En pausa. Continúa desde la última posición disponible.');};
  stop.onclick=()=>{cancel();phase='ready';offset=0;render('Reproducción detenida.');};
  const wavEvent=e=>{
    if(!exporting)return;
    const {state,message}=e.detail||{};
    if(!['synthesizing','saving','saved','cancelled','error'].includes(state))return;
    exportStatus.textContent=message||'La aplicación no devolvió más detalles.';
    if(['saved','cancelled','error'].includes(state)){exporting=false;render();}
  };
  if(exportButton){
    if(typeof bridge()?.exportPassageWav!=='function')exportStatus.textContent='La exportación WAV está disponible solo en la aplicación Android.';
    exportButton.onclick=()=>{
      const voice=voices()[0],native=bridge();
      if(exporting||!voice||typeof native?.exportPassageWav!=='function'||!pageText.trim()||pageText.length>3000)return;
      if(phase==='starting'||phase==='playing')cancel();
      phase='ready';offset=0;exporting=true;exportButton.disabled=true;render('Exportando…');
      exportStatus.textContent='Preparando WAV en este dispositivo…';
      try{if(native.exportPassageWav(pageText,voice.voiceURI,title)===false)throw Error('Exportación no iniciada');}
      catch{wavEvent({detail:{state:'error',message:'No se pudo iniciar la exportación WAV.'}});}
    };
    host.addEventListener('bh-wav-export',wavEvent);
  }
  host.addEventListener('bh-native-tts',nativeEvents);
  synth()?.addEventListener?.('voiceschanged',onVoices);
  return {
    setPage(text){pageText=text;render();},
    destroy(){emitNarration('destroyed');
      if(phase==='starting'||phase==='playing')cancel();
      host.removeEventListener('bh-native-tts',nativeEvents);
      host.removeEventListener('bh-wav-export',wavEvent);
      synth()?.removeEventListener?.('voiceschanged',onVoices);
    },
  };
}
