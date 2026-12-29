import {roomAudio,addSoundSettings} from './sound-runtime.mjs';import {emitNarration} from './sound-mixer.mjs';import {getProductSpeechClient} from './speech-port.mjs';
const log=document.querySelector('#report'),delay=ms=>new Promise(r=>setTimeout(r,ms));function add(s){log.textContent+='\n'+s;console.log(s);}function check(v){if(!v)throw Error('oracle');}
async function until(fn,ms=15000){for(let i=0;i<ms/100;i++){if(fn())return;await delay(100);}throw Error('timeout');}
const snapshot=()=>roomAudio.snapshot().music;const gain=n=>Math.abs(snapshot().applied-n)<.00011;
addSoundSettings(document.querySelector('#settings'));
function select(v){const e=document.querySelector('[aria-label="Tema musical"]');e.value=v;e.dispatchEvent(new Event('change'));}
function toggle(v){const e=document.querySelector('[aria-label="Música de fondo"]');e.checked=v;e.dispatchEvent(new Event('change'));}
async function run(){check(typeof window.BookhavenAndroid==='undefined');const c=window.BookhavenSecureRoomMusic;if(!c){await until(()=>snapshot().phase==='unavailable');select('snow');toggle(false);await delay(150);check(snapshot().phase==='unavailable'&&document.querySelectorAll('audio').length===0);add('G17_MUSIC_UNSUPPORTED_PASS');return;}
 await until(()=>snapshot().track==='herbs'&&snapshot().phase==='playing'&&gain(.2805));add('G17_MUSIC_AUTOSTART_PASS');
 const nav=new URL(location.href).searchParams.get('updateNav');const attempt=new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('frame')),5000);window.addEventListener('message',e=>{if(e.origin===location.origin&&e.data?.kind==='music-frame'){clearTimeout(t);resolve(e.data);}}, {once:true});});const f=document.createElement('iframe');f.src='./frame.html';document.body.append(f);const result=await attempt;check(result.channel&&result.legacy);add('G17_MUSIC_FRAME_ATTEMPTED');
 c.postMessage(JSON.stringify({nav:'00000000-0000-0000-0000-000000000000',id:1000,op:'configure',args:['snow',10000,true]}));c.postMessage('{"nav":"'+nav+'","id":1000,"id":1001,"op":"status","args":[]}');c.postMessage(JSON.stringify({nav,id:1,op:'configure',args:['snow',10000,true]}));await delay(300);check(snapshot().track==='herbs'&&gain(.2805));
 select('snow');await until(()=>snapshot().track==='snow'&&snapshot().phase==='playing'&&gain(.2805));add('G17_MUSIC_SWITCH_PASS');
 const speech=getProductSpeechClient(),voices=await speech?.voices()||[],en=voices.find(v=>v.lang.toLowerCase().startsWith('en'));
 if(en){let seen=[];await speech.speak('One two three four five six seven eight nine ten. '.repeat(18),en.name,event=>{seen.push(event);emitNarration(event==='start'?'playing':'ended');});await until(()=>seen.includes('start')&&gain(.0365));add('G17_MUSIC_TTS_DUCK_PASS');await speech.stop();await until(()=>seen.includes('stop')&&gain(.2805));add('G17_MUSIC_TTS_RESTORE_PASS');}else add('G17_MUSIC_TTS_NOT_RUN');
 toggle(false);await until(()=>snapshot().phase==='paused'&&gain(0));add('G17_MUSIC_MUTE_PASS');toggle(true);await until(()=>snapshot().phase==='playing'&&gain(.2805));check(document.querySelectorAll('audio').length===0);add('G17_MUSIC_PROBE_PASS');
}
run().catch(()=>add('G17_MUSIC_PROBE_FAIL'));
