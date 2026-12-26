// @ts-check
/** @typedef {{block:string,start:number,end:number,text:string,pause:number}} Segment */
/** @typedef {{block:string,offset:number}} Anchor */
/** @typedef {{phase:string,index:number,play:(at?:number)=>void,pause:()=>void,seek:(at:number,opts?:{autoplay?:boolean,within?:number})=>void,setRate:(rate:number)=>void,destroy:()=>void}} SpeechDriver */
/** @typedef {{setAudioAnchor:(a:Anchor,opts?:{persist?:boolean,replaceAnchor?:boolean})=>void,position:()=>Anchor,readModel:{audio:Anchor|null,languageOverride?:string|null}}} Session */
/** @typedef {{sentenceSegments:(doc:any,options:{notes:boolean})=>Segment[],locate:(doc:any,anchor:{block?:string})=>any,autoBookLanguage:(options:any)=>string,pickLocalVoices:(voices:any[],locale:string)=>any[],normalizeLanguageTag:(locale:unknown)=>string,languageLabel:(locale:string)=>string,voiceLocale:(voice:any)=>string}} NarrationPolicy */
/** Narration application lifecycle. Driver, timers, media metadata and rendering
 * hooks are ports; no direct bridge/DOM/storage IO.
 * @param {{book:any,doc:any,sourceMeta?:any,session:Session,policy:NarrationPolicy,getPreferences:()=>{notes:boolean,rate:number},createSpeech:(segments:Segment[],hooks:{language:string|null,onSegment:(segment:Segment)=>void,onRange:(segment:Segment,offset:number)=>void,onState:(phase:string,message?:string)=>void})=>SpeechDriver,getVoices:()=>any[],onReset:()=>void,onSegment:(segment:Segment)=>void,onState:(phase:string,message?:string)=>void,onEnded:()=>void,shouldContinue?:()=>boolean,onStepBoundary?:(direction:number)=>void,onMedia:(args:any[])=>void,schedule:(fn:()=>void,ms:number)=>any,cancelTimer:(id:any)=>void,defer:(fn:()=>void)=>void,id:string}} ports
 */
export function createReaderNarration({book,doc,sourceMeta,session,policy,getPreferences,createSpeech,getVoices,onReset,onSegment,onState,onEnded,shouldContinue=()=>true,onStepBoundary,onMedia,schedule,cancelTimer,defer,id}){
 const {sentenceSegments,locate,autoBookLanguage,pickLocalVoices,normalizeLanguageTag,languageLabel,voiceLocale}=policy;
 /** @type {SpeechDriver|null} */
 let driver=null;
 /** @type {Segment[]} */
 let queue=[];
 let epoch=0,closed=false,sleepTimer=0;
 const language=()=>autoBookLanguage({doc,book,sourceMeta,override:session.readModel.languageOverride});
 const isPlaying=()=>['playing','waiting','starting'].includes(driver?.phase||'');
 /** @param {number} generation */
 const active=generation=>!closed&&generation===epoch;
 /** @param {string|null} [override] */
 function voiceOptions(override=session.readModel.languageOverride??null){
  const current=normalizeLanguageTag(override),automatic=autoBookLanguage({doc,book,sourceMeta});
  const languages=new Map([['','Automático · '+languageLabel(automatic)],['es-419','Español latinoamericano'],['es-ES','Español de España'],['en','English'],['pt','Português'],['fr','Français'],['de','Deutsch'],['it','Italiano']]);
  const inventory=getVoices();
  for(const v of inventory){if(v.localService===true){const tag=voiceLocale(v);if(tag&&!languages.has(tag))languages.set(tag,languageLabel(tag));}}
  if(current&&!languages.has(current))languages.set(current,languageLabel(current));
  const preferred=pickLocalVoices(inventory,language())[0];
  return {current,languages,preferred};
 }
 /** @param {string} phase */
 function media(phase){
  try{
   const at=driver?.index||0,current=queue[at],b=locate(doc,{block:current?.block});
   const chapter=doc.chapters.find((/** @type {any} */ c)=>c.id===b?.chapter)?.title||'';
   onMedia([id,book.title,b?.sourcePage||at,sourceMeta?.total||doc.blocks.length,chapter,'',['playing','waiting','starting'].includes(phase),at>0,at<queue.length-1]);
  }catch{}
 }
 /** @param {Anchor} a */
 function segmentIndex(a){return queue.findIndex(s=>s.block===a.block&&s.end>a.offset);}
 /** @param {Anchor} anchor */
 function seekAnchor(anchor){
  if(!driver)return false;
  const at=segmentIndex(anchor);if(at<0)return false;
  session.setAudioAnchor({block:queue[at].block,offset:queue[at].start});driver.seek(at);return true;
 }
 function rebuild(){
  if(closed)return;
  const generation=++epoch;driver?.destroy();driver=null;onReset();
  const notes=getPreferences().notes;queue=sentenceSegments(doc,{notes});
  driver=createSpeech(queue,{
   language:language(),
   onSegment(s){if(!active(generation))return;onSegment(s);session.setAudioAnchor({block:s.block,offset:s.start},{persist:true});},
   onRange(s,offset){if(active(generation))session.setAudioAnchor({block:s.block,offset:s.start+offset},{persist:true,replaceAnchor:true});},
   onState(phase,message){if(!active(generation))return;media(phase);onState(phase,message);if(phase==='ended'&&shouldContinue())defer(()=>{if(active(generation)&&driver?.phase==='ended')onEnded();});}
  });
  driver.setRate(getPreferences().rate);
  const saved=session.readModel.audio,a=saved&&queue.some(s=>s.block===saved.block)?saved:session.position(),idx=segmentIndex(a);
  if(idx>=0)driver.seek(idx,{within:Math.max(0,a.offset-queue[idx].start)});
 }
 /** @param {number} dir */
 function step(dir){
  if(!driver)return;
  const at=driver.index+dir;
  if(onStepBoundary&&(at<0||at>=queue.length)){driver.pause();onStepBoundary(dir);return;}
  driver.seek(at,{autoplay:true});
 }
 function toggleSleep(){
  if(sleepTimer){cancelTimer(sleepTimer);sleepTimer=0;return false;}
  sleepTimer=schedule(()=>{if(!closed)driver?.pause();sleepTimer=0;},900000);return true;
 }
 function destroy(){
  closed=true;++epoch;cancelTimer(sleepTimer);sleepTimer=0;driver?.destroy();driver=null;queue=[];
 }
 return Object.freeze({rebuild,destroy,language,voiceOptions,seekAnchor,segmentIndex,step,isPlaying,toggleSleep,
  get phase(){return driver?.phase;},get index(){return driver?.index;},
  /** @param {number} [index] */
  play(index){driver?.play(index);},pause(){driver?.pause();},
  /** @param {number} rate */
  setRate(rate){driver?.setRate(rate);}});
}
