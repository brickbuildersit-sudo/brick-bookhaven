// @ts-check
/** @typedef {'ltr'|'rtl'|'vertical'} Mode */
/** @typedef {{index?:number,mode?:Mode,double?:boolean,brightness?:number,margin?:boolean,graphic?:boolean,[key:string]:any}} SavedView */
/** Graphical reader navigation and preferences; no DOM, decoding or IO.
 * @param {{pdfMode:boolean,direction?:string,record?:SavedView|null,initialPage?:number|null,getTotal:()=>number,isPanoramic:(index:number)=>boolean,persist:(record:SavedView)=>unknown,onProgress?:(index:number,total:number)=>void}} ports
 */
export function createGraphicReaderSession({pdfMode,direction,record,initialPage,getTotal,isPanoramic,persist,onProgress=()=>{}}){
 /** @type {{index:number,mode:Mode,double:boolean,brightness:number,margin:boolean,graphic?:boolean,[key:string]:any}} */
 const state={index:0,mode:direction==='rtl'?'rtl':'ltr',double:false,brightness:1,margin:false,...record};
 if(pdfMode){
  state.graphic=state.graphic===true;
  if(!state.graphic){state.mode='ltr';state.double=false;}
  if(typeof initialPage==='number'&&Number.isFinite(initialPage))state.index=Math.max(0,initialPage-1);
 }
 let zoom=1,panel=-1;
 const save=()=>{const index=state.index,total=getTotal(),result=persist({...state});if(result instanceof Promise)return result.then(ack=>{if(ack===true)onProgress(index,total);return ack;});onProgress(index,total);return result;};
 /** @param {number} value */
 const setIndex=value=>{state.index=value;};
 /** @param {number} value */
 const setBrightness=value=>{state.brightness=value;};
 /** @param {number} value */
 const setPanel=value=>{panel=value;};
 /** @param {number} value */
 const setZoom=value=>{zoom=value;};
 const clampIndex=()=>setIndex(Math.max(0,Math.min(getTotal()-1,state.index)));
 const cycleMode=()=>{state.mode=state.mode==='ltr'?'rtl':state.mode==='rtl'?'vertical':'ltr';setPanel(-1);};
 const toggleSpread=()=>{state.double=!state.double;setPanel(-1);};
 const togglePanel=()=>setPanel(panel<0?0:-1);
 const toggleGraphic=()=>{state.graphic=!state.graphic;if(!state.graphic){state.mode='ltr';state.double=false;setPanel(-1);setZoom(1);}};
 /** @param {number} index */
 const pairing=index=>state.double&&state.mode!=='vertical'&&panel<0&&index+1<getTotal()&&!isPanoramic(index)&&!isPanoramic(index+1);
 /** @param {number} index */
 function indicesAt(index){
  const list=pairing(index)?[index,index+1]:[index];
  if(state.mode==='rtl'&&list.length===2)list.reverse();
  return list;
 }
 /** @param {number} dir */
 const targetIndex=dir=>Math.max(0,Math.min(getTotal()-1,state.index+dir*(dir>0?(pairing(state.index)?2:1):(state.index>=2&&pairing(state.index-2)?2:1))));
 const view=Object.freeze({get index(){return state.index;},get mode(){return state.mode;},get double(){return state.double;},get brightness(){return state.brightness;},get graphic(){return state.graphic;},get zoom(){return zoom;},get panel(){return panel;}});
 return Object.freeze({view,save,setIndex,setBrightness,setPanel,setZoom,clampIndex,cycleMode,toggleSpread,togglePanel,toggleGraphic,indicesAt,targetIndex});
}
