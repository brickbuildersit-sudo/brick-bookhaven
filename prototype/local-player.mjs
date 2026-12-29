import {nativeReaderSpeech,readerSpeechPort} from './reader-speech-port.mjs';
import {emitNarration} from './sound-mixer.mjs';
import {autoBookLanguage,pickLocalVoices,localVoiceInventory,languageLabel} from './voice-policy.mjs';
/** Page narration only. Never select a browser voice that might need network. */
export function createLocalPlayer(controls, host=window) {
  const {play,pause,stop,status,exportButton,exportStatus,title,onPageEnd,bookLanguage} = controls;
  let phase='ready', offset=0, token=0, utterance=null, pageText='', startTimer=0, exporting=false;
  const native=nativeReaderSpeech(host),port=readerSpeechPort(host),owner=port?.createOwner();let barrier=Promise.resolve();
  const synth=()=>host.speechSynthesis;
  const language=()=>autoBookLanguage({doc:{blocks:[{kind:'paragraph',text:pageText}],language:bookLanguage}});
  const voices=()=>pickLocalVoices(native?(port?.current.voices||[]):localVoiceInventory(host),language());
  const render=(message='')=>{emitNarration(phase);
    if(exporting){play.disabled=true;pause.disabled=true;stop.disabled=true;return;}
    if(exportButton)exportButton.disabled=!owner||!voices().length||!pageText.trim()||pageText.length>3000;
    play.disabled=phase==='starting'||phase==='playing'||!pageText.trim()||!voices().length;
    pause.disabled=phase!=='playing';
    stop.disabled=phase==='ready';
    play.textContent=phase==='paused'?'Continuar':'Reproducir';
    status.textContent=message||(!pageText.trim()?'Esta página no contiene texto narrable.':voices().length?'Voz local · '+languageLabel(language())+' · sin conexión.':'No hay una voz local para '+languageLabel(language())+'. Instala una voz sin conexión en Android.');
  };
  const cancel=()=>{
    host.clearTimeout(startTimer);token++;utterance=null;
    if(native){if(owner)barrier=barrier.catch(()=>{}).then(()=>owner.cancel());void barrier.catch(()=>{});}else try{synth()?.cancel();}catch{}
  };
  const end=(error=false)=>{
    host.clearTimeout(startTimer);phase='ready';offset=0;utterance=null;
    if(!error&&typeof onPageEnd==='function'){
      const next=onPageEnd();
      if(typeof next==='string'&&next.trim()){
        pageText=next;void run();return;
      }
    }
    render(error?'No se pudo reproducir con la voz local. Puedes volver a intentarlo.':onPageEnd?'Fin del libro.':'Página terminada.');
  };
  const run=async()=>{
    const intent=token;
    if(native){try{await barrier;if(!owner||!port)throw Error();await port.refresh();}catch{return render('La voz local segura no está disponible.');}}
    if(intent!==token)return;
    const voice=voices()[0];
    if(!voice||!pageText.trim())return render();
    cancel();
    const now=token, start=offset, text=pageText.slice(start);
    const whenStart=()=>{if(now===token){host.clearTimeout(startTimer);phase='playing';render('Narrando esta página…');}};
    const whenEnd=error=>{if(now===token)end(error);};
    phase='starting';render('Preparando voz local…');
    startTimer=host.setTimeout(()=>{if(now===token&&phase==='starting'){cancel();end(true);}},8000);
    try {
      if(native) {
        await barrier;if(now!==token)return;await owner.speak(text,voice.voiceURI,1,(type,at)=>{if(now!==token)return;if(type==='start')whenStart();else if(type==='range')offset=start+at;else if(type==='end')whenEnd(false);else if(type==='error'||type==='stop')whenEnd(true);});
      } else if(synth()&&host.SpeechSynthesisUtterance) {
        const u=new host.SpeechSynthesisUtterance(text);utterance=u;
        u.voice=voice;u.lang=voice.lang;u.onstart=whenStart;u.onend=()=>whenEnd(false);u.onerror=()=>whenEnd(true);
        u.onboundary=e=>{if(now===token&&Number.isFinite(e.charIndex))offset=start+e.charIndex;};
        synth().speak(u);
      } else whenEnd(true);
    } catch {whenEnd(true);}
  };
  const onVoices=()=>{if(phase==='ready'||phase==='paused')render();};
  play.onclick=()=>{void run();};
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
    if(!owner)exportStatus.textContent='La exportación WAV está disponible solo en la aplicación Android.';
    exportButton.onclick=async()=>{
      const voice=voices()[0];
      if(exporting||!voice||!owner||!pageText.trim()||pageText.length>3000)return;
      if(phase==='starting'||phase==='playing')cancel();
      phase='ready';offset=0;exporting=true;exportButton.disabled=true;render('Exportando…');
      exportStatus.textContent='Preparando WAV en este dispositivo…';
      try{await barrier;await owner.cancel();await owner.endMedia();await owner.exportWav(pageText,voice.voiceURI,title);}
      catch{wavEvent({detail:{state:'error',message:'No se pudo iniciar la exportación WAV.'}});}
    };

  }
  const unsubscribeMedia=owner?.subscribe(e=>{if(e.wav)wavEvent({detail:e.wav});});
  const unsubscribe=port?.subscribe(onVoices);if(port)void port.refresh().catch(()=>{});
  synth()?.addEventListener?.('voiceschanged',onVoices);
  return {
    setPage(text){pageText=text;render();},
    destroy(){emitNarration('destroyed');
      cancel();unsubscribe?.();unsubscribeMedia?.();
      synth()?.removeEventListener?.('voiceschanged',onVoices);
    },
  };
}
