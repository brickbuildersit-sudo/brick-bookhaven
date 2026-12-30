// @ts-check
import {priorAnchor} from './reader-pagination.mjs';
/** @typedef {{block:string,offset:number}} Anchor */
/** @typedef {{id:string,text:string,kind?:string,sourcePage?:number}} Block */
/** @typedef {{block:string,start:number,end:number,text?:string,created?:number}} Note */
/** @typedef {{anchor?:Anchor|null,audio?:Anchor|null,marks?:Anchor[],notes?:Note[],magic?:{page:Anchor,index:number}|null,languageOverride?:string|null,[key:string]:any}} ReadingRecord */
/** Text session owns semantic progress independent from DOM, TTS and storage.
 * @param {{blocks:Block[],record:ReadingRecord,initialAnchor?:Anchor|null,persist:(record:ReadingRecord)=>unknown,onAnchor?:(anchor:Anchor)=>void,now?:()=>number}} ports
 */
export function createTextReaderSession({blocks,record,initialAnchor=null,persist,onAnchor=()=>{},now=Date.now}){
 /** @param {Anchor|null|undefined} anchor */
 const valid=anchor=>anchor&&blocks.some(b=>b.id===anchor.block);
 /** @returns {Anchor} */
 function initialPosition(){
  if(valid(initialAnchor)&&initialAnchor)return {...initialAnchor};
  if(valid(record.anchor)&&record.anchor)return {...record.anchor};
  return {block:blocks[0]?.id,offset:0};
 }
 let position=initialPosition();
 /** @type {Anchor|null} */
 let next=null;
 /** @type {Anchor[]} */
 const history=[];
 let magicIndex=record.magic?.page?.block===position.block&&record.magic?.page?.offset===position.offset?Math.max(0,Number(record.magic.index)||0):0;
 // Progress/audio keep a draft; annotation read-model exposes only acknowledged data.
 const draft=structuredClone(record);
 let confirmed={marks:structuredClone(record.marks||[]),notes:structuredClone(record.notes||[])},annotationPending=false;
 const store=()=>persist(structuredClone(draft));
 /** @param {'marks'|'notes'} kind @param {()=>void} change */
 function annotate(kind,change){
  if(annotationPending)return false;
  change();
  /** @param {unknown} ok */
  const finish=ok=>{
   annotationPending=false;
   if(ok!==false){confirmed={...confirmed,[kind]:structuredClone(draft[kind]||[])};return true;}
   // Unknown native outcome: restore only the last confirmed session annotation
   // view, do not undo durable state or retry; reopening consults authority.
   Object.assign(draft,{[kind]:structuredClone(confirmed[kind])});return false;
  };
  let receipt;
  try{receipt=store();}catch{return finish(false);}
  if(receipt&&typeof receipt==='object'&&'then' in receipt){
   annotationPending=true;return Promise.resolve(receipt).then(finish,()=>finish(false));
  }
  return finish(receipt);
 }
 const save=()=>{draft.anchor={...position};store();onAnchor({...position});};
 /** @param {Anchor|null} anchor */
 const setNext=anchor=>{next=anchor;};
 /** @param {number} direction */
 const candidate=direction=>direction>0?next:priorAnchor(blocks,position,history)??null;
 /** @param {Anchor} anchor @param {boolean} [remember] */
 function jump(anchor,remember=true){
  if(!anchor?.block)return false;
  if(remember){history.push({...position});magicIndex=0;}
  position={...anchor};save();return true;
 }
 /** @param {number} direction */
 function commitDirection(direction){if(direction<0&&history.length)history.pop();magicIndex=0;}
 /** Preview does not persist or mutate the committed history.
  * @template T
  * @param {Anchor} anchor @param {()=>T} paint @returns {T}
  */
 function preview(anchor,paint){
  const previous=position,oldMagic=magicIndex,oldNext=next;
  position={...anchor};magicIndex=0;
  try{return paint();}finally{position=previous;magicIndex=oldMagic;next=oldNext;}
 }
 /** @param {number} direction @param {number} count */
 function reveal(direction,count){
  const index=magicIndex+direction;
  if(index<0||index>=count)return false;
  magicIndex=index;draft.magic={page:{...position},index};store();return true;
 }
 const resetMagic=()=>{magicIndex=0;};
 const clearMagic=()=>{resetMagic();draft.magic=null;store();};
 function addMark(){
  if(annotationPending)return false;
  if(confirmed.marks.some(x=>x.block===position.block&&x.offset===position.offset))return true;
  return annotate('marks',()=>{draft.marks||=[];draft.marks.push({...position});});
 }
 /** @param {Note} selection @param {string} text */
 function addNote(selection,text){return annotate('notes',()=>{draft.notes||=[];draft.notes.push({...selection,text,created:now()});});}
 /** @param {Anchor} anchor @param {{persist?:boolean,replaceAnchor?:boolean}} [options] */
 function setAudioAnchor(anchor,{persist:write=false,replaceAnchor=false}={}){
  draft.audio={...anchor};if(replaceAnchor)draft.anchor={...anchor};if(write)store();
 }
 /** @param {string|null} value */
 function setLanguage(value){draft.languageOverride=value;store();}
 const readModel=Object.freeze({
  get marks(){return confirmed.marks.map(x=>({...x}));},
  get notes(){return confirmed.notes.map(x=>({...x}));},
  get audio(){return draft.audio?{...draft.audio}:null;},
  get languageOverride(){return draft.languageOverride;}
 });
 return Object.freeze({position:()=>({...position}),next:()=>next?{...next}:null,magicIndex:()=>magicIndex,setNext,candidate,jump,
  commitDirection,preview,reveal,resetMagic,clearMagic,save,addMark,addNote,setAudioAnchor,setLanguage,readModel});
}
