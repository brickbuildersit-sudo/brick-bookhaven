import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
export function stageShelfTiming(out,tag='BH_PDF_WARM'){
 if(!['BH_PDF_WARM','BH_CBR_PHASE'].includes(tag))throw Error('Unexpected fixed diagnostic tag');
 const proto=join(out,'assets/prototype');
 copyFileSync(join(dirname(fileURLToPath(import.meta.url)),'shelf-timing.mjs'),join(proto,'shelf-timing.mjs'));
 function patch(name,edits){
  const path=join(proto,name);let s=readFileSync(path,'utf8');
  for(const [a,b] of edits){if(s.split(a).length!==2)throw Error('Shelf timing preimage: '+a.slice(0,60));s=s.replace(a,b);}
  writeFileSync(path,"import {shelfTiming as st} from './shelf-timing.mjs';\n"+s);
 }
 patch('library-mutation.mjs',[
  ["return locks.request(LIBRARY_LOCK,","const waiting=st.begin('lock-wait');return locks.request(LIBRARY_LOCK,"],
  ["const token=Object.freeze({});active.add(token);","waiting();const held=st.begin('lock-held');const token=Object.freeze({});active.add(token);"],
  ["finally{active.delete(token);}","finally{active.delete(token);held();}"]
 ]);
 patch('serial-storage-transport.mjs',[
  ["pending++;","pending++;const waiting=st.begin('queue-wait');"],
  ["if(closed)throw Error('Storage transport closed');return underlying.call(op,...args);","waiting();if(closed)throw Error('Storage transport closed');const held=st.begin('queue-held');return Promise.resolve().then(()=>underlying.call(op,...args)).finally(held);"]
 ]);
 patch('game.mjs',[
  ["if(!last)last=ts;const dt=", "if(last)st.add('raf-gap',ts-last);if(!last)last=ts;const dt="],
  ["update(dt);draw();refreshSceneContext(ts);","let done=st.begin('room-update');update(dt);done();done=st.begin('room-draw');draw();done();done=st.begin('context-sync');refreshSceneContext(ts);done();"]
 ]);
 patch('physical-shelf.mjs',[
  ["if(action?.run){await new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)));","if(action?.run){const done=st.begin('shelf-raf');await new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(res)));done();"]
 ]);
 const path=join(proto,'shelf-timing.mjs');
 writeFileSync(path,readFileSync(path,'utf8')+`
if(typeof window!=='undefined'){
 if(globalThis.PerformanceObserver?.supportedEntryTypes?.includes('longtask')){
  const po=new PerformanceObserver(list=>{for(const item of list.getEntries())shelfTiming.add('longtask',item.duration);});po.observe({type:'longtask'});
  window.addEventListener('pagehide',()=>po.disconnect(),{once:true});
 }
 const timer=setInterval(()=>shelfTiming.flush(),5000);
 window.addEventListener('pagehide',()=>{clearInterval(timer);shelfTiming.flush();},{once:true});
}`);
 const activity=join(out,'src/org/brick/bookhaven/r13/NativeGameLabActivity.java');
 const s=readFileSync(activity,'utf8');const anchor=`android.util.Log.i("${tag}",message);return true;`;
 if(s.split(anchor).length!==2)throw Error('Shelf log preimage');
 writeFileSync(activity,s.replace(anchor,`android.util.Log.i("${tag}",message);else if(message.matches("BH_SHELF_TIMING [a-z-]+ [0-9]+ [0-9]+ [0-9]+"))android.util.Log.i("BH_SHELF_TIMING",message);return true;`));
 writeFileSync(join(out,'synthetic-shelf-timing-enabled'),'1');
}
