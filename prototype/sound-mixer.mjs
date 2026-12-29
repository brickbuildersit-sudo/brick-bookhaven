import {createRoomMusicPort,isNativeRoomMusic} from './room-music-port.mjs';
// R44: prerecorded, user-provided licensed music; a single streaming element and dedicated music bus.
// Existing short sound effects still use decoded buffers. No remote media.
export const MUSIC_TRACKS=Object.freeze({herbs:{title:'Herbs on the Windowsill',artist:'UIT GAMES',file:'herbs.ogg',license:'UIT GAMES Free Game Music License'},snow:{title:'The Snow Queen',artist:'Kevin MacLeod',file:'snow-queen.ogg',license:'CC BY 4.0'}});
export const AUDIO_DEFAULTS=Object.freeze({master:.85,ambience:.58,effects:.65,music:.33,musicEnabled:true,track:'herbs',voice:1,muted:false});
export const FILES=Object.freeze({room:'indoor',fire:'fire',wind:'wind',page:'page',purr:'purr',meow:'meow',windowOpen:'window_open',windowClose:'window_close',shelfOpen:'shelf_open',shelfClose:'shelf_close',extract:'book_extract',robeCast:'robe_cast',returnBook:'book_return',snitch:'snitch_wings',snitchB:'snitch_wings_b',moon:'moon_cast',click:'click_001',select:'select_001',glass:'glass_001',glass2:'glass_003',drop:'drop_001',paw1:'paw1',paw2:'paw2'});
const isNum=n=>typeof n==='number'&&Number.isFinite(n);
const clamp=n=>Math.min(1,Math.max(0,n));
export function sanitizePrefs(x={}){return Object.fromEntries(Object.entries(AUDIO_DEFAULTS).map(([k,v])=>[k,typeof v==='boolean'?(typeof x[k]==='boolean'?x[k]:v):typeof v==='string'?(Object.hasOwn(MUSIC_TRACKS,x[k])?x[k]:v):isNum(x[k])?clamp(x[k]):v]));}
function mixLevels(p,{off,reader,narrating,quiet,room}){
 return {master:off?0:p.master,ambience:quiet?0:p.ambience*(room?1:.52),effects:narrating?0:p.effects*(reader?1:room?1:.88),music:off||!p.musicEnabled?0:p.music*(narrating?.13:reader?.6:1)};
}
function ambientLevels(s,{quiet,room}){
 return {room:quiet?0:.19,fire:!quiet&&room&&s.fire?.36:0,wind:!quiet&&room&&s.window?(.035+.17*clamp(s.windowAmount||0)):0,snitch:!quiet&&room&&s.window&&s.snitchVisible?.23*clamp(s.snitchTransit||0):0};
}
export function targets(s={},p=AUDIO_DEFAULTS){
 const off=p.muted||s.hidden,reader=s.scene==='reader',narrating=!!s.narrating,quiet=reader||narrating,room=s.scene==='room';
 const status={off,reader,narrating,quiet,room};
 return {...mixLevels(p,status),...ambientLevels(s,status)};
}
const fixedCues=Object.freeze({
 'context:open':['select',.27],
 'window:opening':['windowOpen',.62,.3],'window:closing':['windowClose',.62,.3],
 'wardrobe:cast':['robeCast',.62],'decor:placed':['drop',.32],'decor:removed':['select',.28],
 'mushu:ask':['meow',.48,.2],'mushu:call':['meow',.48,.2],
 'shelf:moon':['moon',.36,.15],'shelf:door-opening':['shelfOpen',.48,.15],
 'shelf:door-closed':['shelfClose',.39,.15],'shelf:extracting':['extract',.67,.10],
 'shelf:returning':['returnBook',.46,.12],'reader:page':['page',.87],'ui:click':['click',.19]
});
function snitchCue(detail){
 return detail.transit>0?[detail.variant?'snitchB':'snitch',.24*clamp(detail.transit)*(.72+.28*clamp((detail.y||115)/190)),clamp((detail.x||240)/480)*2-1]:null;
}
export function cueFor(name,detail={}){
 if(typeof name!=='string')return null;
 if(Object.hasOwn(fixedCues,name))return [...fixedCues[name]];
 switch(name){
 case 'snitch:flap':return snitchCue(detail);
 case 'massiel:page':return detail.ready?['page',.65,-.2]:null;
 case 'massiel:drink':return detail.ready?['glass2',.28,-.3]:null;
 case 'contact:begin':return (detail.paired||detail.contactReady)?['purr',.52,.22]:null;
 case 'mushu:step':return [detail.variant===1?'paw2':'paw1',.12,clamp((detail.x||240)/480)*2-1];
 default:return null; // all previously silent and unknown cues remain silent
 }
}
function cueInScene(group,scene){
 if(group==='shelf'&&scene!=='library'||group==='reader'&&scene!=='reader'||group==='wardrobe'&&scene!=='wardrobe')return false;
 if(!['shelf','reader','ui','wardrobe','decor'].includes(group)&&scene!=='room')return false;
 return group!=='decor'||scene==='room'||scene==='menu';
}
function cueGap(key){return key==='meow'?3500:key==='moon'?850:key.startsWith('snitch')?110:key==='page'?180:key.startsWith('paw')?110:150;}
const storageKey='bookhaven-audio-r41';
export function createMixer({host=globalThis,assets=FILES,fetcher=host.fetch?.bind(host),contextFactory=()=>new (host.AudioContext||host.webkitAudioContext)(),clock=()=>host.performance?.now?.()||Date.now()}={}){
 let prefs;try{prefs=sanitizePrefs(JSON.parse(host.localStorage?.getItem(storageKey)||'{}'));}catch{prefs=sanitizePrefs();}
 let state={scene:'room',fire:true,window:true,windowAmount:0,snitchVisible:false,snitchTransit:0,snitchX:240,narrating:false,hidden:!!host.document?.hidden},ctx=null,buses={},buffers=new Map(),pending=new Map(),loops=new Map(),voices=new Set(),last=new Map(),ready=false,unlocking=null,errors=[],events=[],disposed=false,music=null,musicNode=null,musicTrack=null,musicPlayPending=null,musicWanted=false,musicError=null,nativeMusicKey=null,nativeMusicPort=null,nativeMusicState=null,nativeMusicPending=false,nativeMusicDesired=null,nativeRevision=0,nativeAttempted=false,nativeDisposing=false;
 const log=(name,extra={})=>{events.push({name,...extra});if(events.length>80)events.shift();};
 function smooth(param,to,d=.22){if(!ctx)return;try{const now=ctx.currentTime;param.cancelScheduledValues(now);param.setTargetAtTime(to,now,Math.max(.012,d/3));}catch{param.value=to;}}
 function stopVoice(v){try{v.node.stop();}catch{}voices.delete(v);}
 function initNativeMusic(){
  if(nativeAttempted)return;nativeAttempted=true;nativeMusicPort=createRoomMusicPort(host);
  if(!nativeMusicPort){musicError='native-music-unavailable';return;}
  nativeMusicPort.subscribe(value=>{nativeRevision++;nativeMusicState=value;if(value.phase==='error')musicError='native-music-error';});
  const before=nativeRevision;void nativeMusicPort.status().then(value=>{if(before===nativeRevision)nativeMusicState=value;}).catch(()=>{musicError='native-music-status';});
 }
 function flushNativeMusic(){
  if(disposed||nativeMusicPending||!nativeMusicPort||!nativeMusicDesired)return;
  const desired=nativeMusicDesired;if(desired.key===nativeMusicKey&&!desired.retry)return;desired.retry=false;
  nativeMusicPending=true;musicError=null;
  void nativeMusicPort.configure(desired.track,desired.gain,desired.active).then(()=>{nativeMusicKey=desired.key;}).catch(()=>{musicError='native-music-command';}).finally(()=>{nativeMusicPending=false;if(nativeDisposing)finishNativeDispose();else if(nativeMusicDesired!==desired)flushNativeMusic();});
 }
 function finishNativeDispose(){if(!nativeMusicPort||nativeMusicPending)return;nativeMusicPending=true;void nativeMusicPort.configure(prefs.track,0,false).catch(()=>{musicError='native-music-stop';}).finally(()=>nativeMusicPort.close());}
 function syncNativeMusic(retry){
  initNativeMusic();const target=targets(state,prefs),gain=target.music*target.master,active=gain>0&&!state.hidden;
  const key=JSON.stringify([prefs.track,Math.round(gain*10000)/10000,active]);
  if(nativeMusicDesired?.key!==key||retry&&musicError)nativeMusicDesired={key,track:prefs.track,gain,active,retry:!!(retry&&musicError)};
  flushNativeMusic();
 }
 function makeMusic(){
  music=host.document.createElement('audio');music.preload='none';music.loop=true;music.playsInline=true;
  musicNode=ctx.createMediaElementSource(music);musicNode.connect(buses.music);
  music.addEventListener('error',()=>{musicError=music.error?.code||'media-error';});
 }
 function changeMusicTrack(){
  if(musicTrack===prefs.track)return false;
  music.pause();musicTrack=prefs.track;musicError=null;
  music.src=new URL('../assets/music/'+MUSIC_TRACKS[musicTrack].file,import.meta.url).href;
  music.load();try{buses.music.gain.value=0;}catch{}
  return true;
 }
 function syncStreamingMusic(wanted,retry){
  if(!music&&wanted)makeMusic();
  if(!music)return;
  const changed=changeMusicTrack(),start=wanted&&(changed||!musicWanted||retry);
  musicWanted=wanted;
  if(!wanted){music.pause();return;}
  if(start&&music.paused&&!musicPlayPending){musicPlayPending=Promise.resolve(music.play()).then(()=>{if(!musicWanted)music.pause();}).catch(e=>{musicError=e.name||'play-error';}).finally(()=>{musicPlayPending=null;});}
 }
 function syncMusic({retry=false}={}){
  if(isNativeRoomMusic(host)){syncNativeMusic(retry);return;}
  if(!ready||disposed||!ctx||!host.document?.createElement||!ctx.createMediaElementSource)return;
  const wanted=!state.hidden&&!prefs.muted&&prefs.musicEnabled&&prefs.music>0;
  syncStreamingMusic(wanted,retry);
 }
 function updateLoops(t){
  for(const n of ['room','fire','wind']){const l=loops.get(n);if(l){smooth(l.gain.gain,t[n],n==='snitch'?.17:n==='wind'?.65:.4);if(n==='snitch'&&l.panner)smooth(l.panner.pan,clamp((state.snitchX||240)/480)*2-1,.18);}}
 }
 function updateVoices(){
  for(const v of voices)if(v.group==='snitch'&&v.panner)smooth(v.panner.pan,clamp((state.snitchX||240)/480)*2-1,.12);
  if(state.narrating||prefs.muted||state.hidden){for(const v of [...voices])stopVoice(v);}
 }
 function apply(){
  if(disposed)return;syncMusic();if(!ctx||!ready)return;
  const t=targets(state,prefs);for(const b of ['master','ambience','effects','music'])smooth(buses[b].gain,t[b],state.narrating?.08:.42);
  updateLoops(t);updateVoices();
 }
 async function load(key){
  if(buffers.has(key))return buffers.get(key);if(pending.has(key))return pending.get(key);if(!ctx||!assets[key]||!fetcher)return null;
  const p=(async()=>{try{const url=new URL('../assets/audio/'+assets[key]+'.ogg',import.meta.url);const r=await fetcher(url);if(!r.ok)throw Error('HTTP '+r.status);const b=await ctx.decodeAudioData(await r.arrayBuffer());if(b.duration<=0||b.duration>45)throw Error('invalid duration');buffers.set(key,b);return b;}catch{if(!errors.includes(key))errors.push(key);return null;}finally{pending.delete(key);}})();
  pending.set(key,p);return p;
 }
 function spatial(node,pan,out){const p=ctx.createStereoPanner?.();if(p){p.pan.value=Math.max(-1,Math.min(1,pan));node.connect(p);p.connect(out);return p;}node.connect(out);return null;}
 async function makeLoop(key){if(loops.has(key)||disposed)return;const buf=await load(key);if(!buf||loops.has(key)||disposed)return;
  const src=ctx.createBufferSource(),g=ctx.createGain();src.buffer=buf;src.loop=true;g.gain.value=0;src.connect(g);const panner=spatial(g,key==='fire'?-.63:key==='wind'?.55:0,key==='snitch'?buses.effects:buses.ambience);const phase=key==='room'?.13:key==='fire'?.39:.63;src.start(0,buf.duration*phase);loops.set(key,{node:src,gain:g,panner});apply();
 }
 async function unlock(){
  if(disposed||state.hidden)return false;
  syncMusic({retry:true});
  if(ready){if(ctx.state==='suspended')try{await ctx.resume();}catch{return false;}syncMusic({retry:true});return true;}
  if(unlocking)return unlocking;
  unlocking=(async()=>{try{
   ctx=contextFactory();buses.master=ctx.createGain();buses.master.gain.value=0;buses.master.connect(ctx.destination);
   for(const key of ['ambience','effects','music']){buses[key]=ctx.createGain();buses[key].gain.value=0;buses[key].connect(buses.master);}
   if(ctx.state==='suspended')await ctx.resume();ready=true;apply();
   const beds=['room','fire','wind'];const ambient=Promise.all(beds.map(makeLoop));const cues=Promise.all(Object.keys(assets).filter(key=>!beds.includes(key)).map(load));await ambient;await cues;if(disposed)return false;log('ready',{decoded:buffers.size});return true;
  }catch{ready=false;errors.push('context');return false;}finally{unlocking=null;}})();return unlocking;
 }
 function handleStopCue(name){
  if(name==='snitch:stop'){for(const v of [...voices])if(v.group==='snitch')stopVoice(v);return true;}
  if(name==='contact:end'||name==='contact:aborted'||name==='contact:blocked'){for(const v of [...voices])if(v.key==='purr')stopVoice(v);return true;}
  return false;
 }
 function retryDeferredCue(name,detail,defer){
  if(defer&&unlocking){const started=clock(),scene=state.scene;void unlocking.then(()=>{if(scene===state.scene&&clock()-started<700)cue(name,detail,false);});}
 }
 function reserveVoice(key){
  // Max six simultaneous one-shots, oldest evicted; one long purr/magic per key.
  for(const v of [...voices])if(v.key===key&&(key==='magic'||key==='purr'))stopVoice(v);
  while(voices.size>=6)stopVoice(voices.values().next().value);
 }
 function fadeVoice(g,volume,start,playDuration,duration){
  if(playDuration+0.005<duration&&g.gain.setValueAtTime&&g.gain.linearRampToValueAtTime){g.gain.setValueAtTime(volume,start+Math.max(0,playDuration-.025));g.gain.linearRampToValueAtTime(0,start+playDuration);}
 }
 function startCue(name,detail,group,key,volume,pan,b,time){
  reserveVoice(key);
  const src=ctx.createBufferSource(),g=ctx.createGain();src.buffer=b;g.gain.value=volume;src.connect(g);const panner=spatial(g,pan,buses.effects);
  const playDuration=Math.min(b.duration,detail.durationMs>0?detail.durationMs/1000:b.duration);
  const start=ctx.currentTime;const v={node:src,key,group,start,playDuration,panner};voices.add(v);src.onended=()=>voices.delete(v);src.start(start,0,playDuration);
  fadeVoice(g,volume,start,playDuration,b.duration);
  last.set(key,time);log('cue',{cue:name,key,at:Math.round(time),playMs:Math.round(playDuration*1000)});return true;
 }
 function audibleCue(c){return c&&!disposed&&!state.hidden&&!state.narrating&&!prefs.muted;}
 function cue(name,detail={},defer=true){
  if(handleStopCue(name))return false;
  const c=cueFor(name,detail);if(!audibleCue(c))return false;
  const group=name.split(':')[0];if(!cueInScene(group,state.scene))return false;
  const [key,volume,pan=0]=c;const b=buffers.get(key);
  if(!ready||!b||ctx?.state!=='running'){retryDeferredCue(name,detail,defer);return false;}
  const time=clock();if(time-(last.get(key)??-Infinity)<cueGap(key))return false;
  return startCue(name,detail,group,key,volume,pan,b,time);
 }
 function setScene(patch={}){const next={...state,...patch};if(Object.keys(next).every(k=>next[k]===state[k]))return;const changed=next.scene!==state.scene;state=next;if(changed){for(const v of [...voices])if(v.group!=='ui')stopVoice(v);}apply();}
 function setPrefs(patch){prefs=sanitizePrefs({...prefs,...patch});try{host.localStorage?.setItem(storageKey,JSON.stringify(prefs));}catch{}apply();return {...prefs};}
 function hidden(value){setScene({hidden:!!value});if(!ctx)return;if(value){for(const v of [...voices])stopVoice(v);ctx.suspend().catch(()=>{});}else if(ready)ctx.resume().catch(()=>{});}
 function nativeMusicSnapshot(){return isNativeRoomMusic(host)?nativeMusicState||{native:true,phase:'unavailable',error:musicError}:null;}
 function musicSnapshot(nativeState){
  return nativeState||{track:musicTrack,paused:music?.paused??true,time:music?.currentTime??0,duration:Number.isFinite(music?.duration)?music.duration:null,loop:music?.loop??false,readyState:music?.readyState??0,error:musicError,gain:buses.music?.gain.value??0};
 }
 function snapshot(){
  const nativeState=nativeMusicSnapshot();
  return {ready,context:ctx?.state||'none',decoded:[...buffers.keys()],errors:[...errors],voices:voices.size,loops:[...loops.keys()],settings:{...prefs},state:{...state},targets:targets(state,prefs),music:musicSnapshot(nativeState),events:[...events]};
 }
 function dispose(){disposed=true;nativeDisposing=true;finishNativeDispose();if(music){music.pause();music.removeAttribute('src');music.load();musicNode?.disconnect();}for(const v of [...voices])stopVoice(v);for(const l of loops.values())try{l.node.stop();}catch{}loops.clear();buffers.clear();ctx?.close().catch(()=>{});}
 return {unlock,cue,setScene,setPrefs,hidden,snapshot,dispose,get prefs(){return {...prefs}}};
}
export function emitSound(name,detail={}){if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('bh-r41-cue',{detail:{name,...detail}}));}
export function emitNarration(phase){if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('bh-r41-narration',{detail:{phase}}));}
export function emitScene(scene){if(typeof window!=='undefined')window.dispatchEvent(new CustomEvent('bh-r41-scene',{detail:{scene}}));}
