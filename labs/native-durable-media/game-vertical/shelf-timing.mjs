const KINDS=new Set(['lock-wait','lock-held','queue-wait','queue-held','raf-gap','room-update','room-draw','context-sync','shelf-animation','shelf-raf','longtask']);
export function createShelfTiming({now=()=>performance.now(),emit=()=>{},limit=120}={}){
 const values=new Map();
 function add(kind,ms){if(!KINDS.has(kind)||!Number.isFinite(ms)||ms<0)return;
  const row=values.get(kind)??{count:0,total:0,max:0};row.count++;row.total+=ms;row.max=Math.max(row.max,ms);values.set(kind,row);
  if(row.count===limit)flush(kind);
 }
 function flush(kind){const row=values.get(kind);if(!row)return;values.delete(kind);emit(kind,row.count,Math.round(row.total),Math.round(row.max));}
 return Object.freeze({add,begin(kind){const started=now();let ended=false;return ()=>{if(!ended){ended=true;add(kind,now()-started);}};},flush(){for(const kind of values.keys())flush(kind);}});
}
export const shelfTiming=createShelfTiming({emit:(kind,count,total,max)=>console.info('BH_SHELF_TIMING '+kind+' '+count+' '+total+' '+max)});
