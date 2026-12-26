// @ts-check
/** @typedef {{sourcePage:number,[key:string]:any}} SourcePart */
/** @typedef {{drag:(x0:number,y0:number,x:number,y:number)=>void,release:(x:number,y:number,commit:boolean)=>void,cancel:()=>void}} TurnEffect */
// A delayed fixed-page turn owns asynchronous adjacency, drag/release ordering
// and cancellation. The UI supplies snapshots and animation, never the source IO.
/** @param {{direction:number,source:{left:number,right:number},currentPage:number,getBoundaryPage:(direction:number)=>Promise<SourcePart|null>|SourcePart|null,snapshot:(part?:SourcePart)=>unknown,makeEffect:(oldPage:unknown,newPage:unknown,direction:number,onDone:(commit:boolean)=>void)=>TurnEffect|null,onFinish:(part:SourcePart|null)=>void,onSound:()=>void,isActive:()=>boolean}} ports */
export function createSourcePageTurn({direction,source,currentPage,getBoundaryPage,snapshot,makeEffect,onFinish,onSound,isActive}){
 /** @type {TurnEffect|null} */
 let effect=null;
 let settled=false;
 /** @type {{x:number,y:number,commit:boolean}|null} */
 let released=null;
 /** @type {[number,number,number,number]|null} */
 let latestDrag=null;
 /** @type {SourcePart|null} */
 let part=null;
 const oldPage=snapshot();
 /** @param {boolean} commit */
 function finish(commit){
  if(settled)return;settled=true;
  if(isActive())onFinish(commit&&part?part:null);
 }
 /** @type {TurnEffect} */
 const proxy={
  drag(x0,y0,x,y){
   if(settled||released)return;
   const edge=direction>0?source.right-3:source.left+3;
   latestDrag=[edge,y0,edge+x-x0,y];effect?.drag(...latestDrag);
  },
  release(x,y,commit){
   if(settled||released)return;
   released={x,y,commit};if(!effect&&!commit){finish(false);return;}
   effect?.release(x,y,commit);
  },
  cancel(){if(settled)return;if(effect)effect.cancel();else finish(false);}
 };
 Promise.resolve(getBoundaryPage(direction)).then(value=>{
  if(settled||!isActive())return;
  part=value;
  if(!part||part.sourcePage!==currentPage+direction){finish(false);return;}
  effect=makeEffect(oldPage,snapshot(part),direction,commit=>finish(Boolean(commit&&released?.commit)));
  if(!effect){if(released?.commit){onSound();finish(true);}else finish(false);return;}
  if(latestDrag&&!released)effect.drag(...latestDrag);
  if(released)effect.release(released.x,released.y,released.commit);
 }).catch(()=>finish(false));
 return proxy;
}
