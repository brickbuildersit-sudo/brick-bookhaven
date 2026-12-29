import {createDecorRuntime} from './decor-runtime.mjs';import {getProductSpeechClient} from './speech-port.mjs';
const report=document.querySelector('#report'),delay=ms=>new Promise(r=>setTimeout(r,ms)),marks=[];let oldCalls=0;
try{Object.defineProperty(window,'speechSynthesis',{value:{cancel(){oldCalls++},speak(){oldCalls++}}})}catch{}
const nativeMissing=typeof window.BookhavenLocalSpeech==='undefined';
window.addEventListener('bh-r41-narration',e=>marks.push(e.detail.phase));
const rt=createDecorRuntime({config:{decorItems:{portrait:{anchor:'portrait-stone'},'sorting-hat':{anchor:'hat-pillar-ground'}}},getTime:()=>100,notify:()=>{},event:()=>{},isReduced:()=>false});
for(const [id,act] of [['portrait','portrait-talk'],['sorting-hat','hat-story']]){const a=rt.spec(id).actions.find(x=>x.id===act),b=document.createElement('button');b.id=act;b.textContent=a.label;b.addEventListener('click',a.run);document.querySelector('#menu').append(b);}
function add(s){report.textContent+='\n'+s;console.log(s);}
function check(condition){if(!condition)throw Error('oracle');}
async function until(fn,ms=20000){for(let i=0;i<ms/100;i++){if(fn())return;await delay(100);}throw Error('timeout');}
async function run(){check(nativeMissing);const client=getProductSpeechClient();if(!client){document.querySelector('#portrait-talk').click();await until(()=>marks.includes('ended'));check(oldCalls===0);add('G17_SPEECH_UNSUPPORTED_PASS');return;}
 const nav=new URL(location.href).searchParams.get('updateNav');const values=await client.voices();
 const attempt=new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error('frame timeout')),5000);addEventListener('message',e=>{if(e.origin===location.origin&&e.data?.kind==='speech-frame'){clearTimeout(timeout);resolve(e.data);}}, {once:true});});const f=document.createElement('iframe');f.src='./frame.html';document.body.append(f);const r=await attempt;check(r.channel&&r.legacy);add('G17_SPEECH_FRAME_ATTEMPTED');
 const ch=window.BookhavenSecureLocalSpeech;ch.postMessage(JSON.stringify({nav:'00000000-0000-0000-0000-000000000000',id:1000,op:'voices',args:[]}));ch.postMessage('{"nav":"'+nav+'","id":1000,"id":1001,"op":"voices","args":[]}');ch.postMessage(JSON.stringify({nav,id:1,op:'voices',args:[]}));await delay(200);
 // Invalid local voice is denied even if a TTS engine exists.
 let denied=false;try{await client.speak('BookHaven test','no-such-offline-voice-qa',()=>{});}catch{denied=true;}check(denied);add('G17_SPEECH_INVALID_VOICE_PASS');
 const en=values.find(v=>v.lang.toLowerCase().startsWith('en')),es=values.find(v=>v.lang.toLowerCase().startsWith('es'));if(en){let seen=[];await client.speak('BookHaven testing.',en.name,e=>seen.push(e));await until(()=>seen.includes('end')||seen.includes('error'));check(seen[0]==='start'&&seen.at(-1)==='end');add('G17_SPEECH_EN_PASS');
 // Real cancellation; callbacks from stopped utterance may arrive, but not end a new one.
 let old=[],next=[];await client.speak('One two three four five six seven eight nine ten. '.repeat(10),en.name,e=>old.push(e));await until(()=>old.includes('start'));await client.stop();await until(()=>old.includes('stop'));await client.speak('Second test.',en.name,e=>next.push(e));await until(()=>next.includes('end')||next.includes('error'));check(old.at(-1)==='stop'&&next[0]==='start'&&next.at(-1)==='end');add('G17_SPEECH_CANCEL_PASS');
 }else add('G17_SPEECH_EN_NOT_RUN');
 for(const id of ['portrait-talk','hat-story']){const before=marks.length;document.querySelector('#'+id).click();await until(()=>marks.slice(before).includes('ended'));const seen=marks.slice(before);check(es?seen.includes('playing'):!seen.includes('playing'));}
 check(oldCalls===0);add(es?'G17_SPEECH_ES_DECOR_PASS':'G17_SPEECH_ES_DECOR_UNAVAILABLE');add('G17_SPEECH_PROBE_PASS');}
run().catch(()=>add('G17_SPEECH_PROBE_FAIL'));
