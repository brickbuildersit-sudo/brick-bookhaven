import {createMixer,MUSIC_TRACKS} from './sound-mixer.mjs';
import {isNativeRoomMusic} from './room-music-port.mjs';
export const roomAudio=createMixer();
const unlock=()=>{void roomAudio.unlock();};
// Android's native WebView explicitly allows media before a gesture. Start
// the native streaming music immediately; preload the existing ambient loops.
if(isNativeRoomMusic(window)){void roomAudio.unlock();window.addEventListener('bh-native-resume',()=>{roomAudio.hidden(document.hidden);void roomAudio.unlock();});}
document.addEventListener('pointerdown',unlock,{capture:true,passive:true});
document.addEventListener('keydown',unlock,{capture:true,passive:true});
document.addEventListener('visibilitychange',()=>roomAudio.hidden(document.hidden));
window.addEventListener('pagehide',()=>roomAudio.hidden(true));
window.addEventListener('pageshow',()=>roomAudio.hidden(document.hidden));
window.addEventListener('bh-r41-cue',e=>{const {name,...detail}=e.detail||{};if(name)roomAudio.cue(name,detail);});
window.addEventListener('bh-r41-scene',e=>roomAudio.setScene({scene:e.detail.scene,narrating:false}));
window.addEventListener('bh-r41-narration',e=>roomAudio.setScene({narrating:['playing','starting','waiting'].includes(e.detail.phase)}));
// UI clicks are subtle and only for controls not already carrying semantic effects.
document.addEventListener('click',e=>{const b=e.target.closest?.('nav button,#settings,#close');if(b&&!b.disabled)roomAudio.cue('ui:click');},true);
window.bookhavenAudioLab={snapshot:()=>roomAudio.snapshot()};
export function addSoundSettings(container){
 const block=document.createElement('section');block.className='sound-settings';
 const title=document.createElement('p');title.className='theme-label';title.textContent='Sonido de la sala';block.append(title);
 const row=(name,label,desc)=>{const l=document.createElement('label');l.className='setting-row sound-slider';const txt=document.createElement('span'),strong=document.createElement('strong'),small=document.createElement('small'),input=document.createElement('input'),value=document.createElement('output');strong.textContent=label;small.textContent=desc;txt.append(strong,small);input.type='range';input.min=0;input.max=100;input.step=1;input.value=String(Math.round(roomAudio.prefs[name]*100));input.setAttribute('aria-label',label);value.value=input.value+'%';input.oninput=()=>{roomAudio.setPrefs({[name]:Number(input.value)/100});value.value=input.value+'%';};const controls=document.createElement('span');controls.className='sound-control';controls.append(input,value);l.append(txt,controls);block.append(l);};
 row('master','Volumen general','Música, ambiente y efectos del juego');row('ambience','Ambiente','Chimenea y paisaje');row('effects','Efectos','Objetos, libros y magia');
 const l=document.createElement('label');l.className='setting-row';const txt=document.createElement('span');txt.innerHTML='<strong>Silencio de la sala</strong><small>La narración conserva su control propio</small>';const toggle=document.createElement('input');toggle.type='checkbox';toggle.checked=roomAudio.prefs.muted;toggle.onchange=()=>roomAudio.setPrefs({muted:toggle.checked});l.append(txt,toggle);block.append(l);
 const musicTitle=document.createElement('p');musicTitle.className='theme-label music-label';musicTitle.textContent='Banda sonora';block.append(musicTitle);
 const musicRow=document.createElement('label');musicRow.className='setting-row';const musicText=document.createElement('span');musicText.innerHTML='<strong>Música de fondo</strong><small>Reproducción continua sin conexión</small>';const enabled=document.createElement('input');enabled.type='checkbox';enabled.checked=roomAudio.prefs.musicEnabled;enabled.setAttribute('aria-label','Música de fondo');enabled.onchange=()=>roomAudio.setPrefs({musicEnabled:enabled.checked});musicRow.append(musicText,enabled);block.append(musicRow);
 const trackRow=document.createElement('label');trackRow.className='setting-row music-track-row';const trackText=document.createElement('span');trackText.innerHTML='<strong>Tema musical</strong><small>Elige el ambiente de tu sala</small>';const select=document.createElement('select');select.setAttribute('aria-label','Tema musical');for(const [id,track] of Object.entries(MUSIC_TRACKS)){const option=document.createElement('option');option.value=id;option.textContent=track.title;select.append(option);}select.value=roomAudio.prefs.track;select.onchange=()=>roomAudio.setPrefs({track:select.value});trackRow.append(trackText,select);block.append(trackRow);
 row('music','Volumen de música','Independiente de la narración');
 const note=document.createElement('p');note.className='muted';note.textContent='La música baja automáticamente al leer y aún más durante la narración. Tu voz de audiolibro conserva su volumen.';block.append(note);
 const credit=document.createElement('details');credit.className='music-credits';const summary=document.createElement('summary');summary.textContent='Créditos de la música';credit.append(summary);for(const track of Object.values(MUSIC_TRACKS)){const p=document.createElement('p');p.textContent=track.title+' · '+track.artist+' · '+track.license+' · Audio comprimido y ajuste de nivel.';credit.append(p);}const link=document.createElement('a');link.href='https://creativecommons.org/licenses/by/4.0/';link.textContent='CC BY 4.0';link.rel='noopener noreferrer';link.target='_blank';credit.append(link);block.append(credit);container.append(block);
}
