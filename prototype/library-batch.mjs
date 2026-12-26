/** Local import queue. No DOM, no storage and no transport; effects are injected. */
export function createLocalImportBatch({importBook,driveState,onStateChange=()=>{},onImported=()=>{},onSource=()=>{}}){
let localBatch={busy:false,total:0,done:0,imported:0,failed:0,duplicates:0,paused:false,pauseRequested:false,cancelRequested:false,cancelled:0,currentTitle:'',message:'',queue:[]},localRunning=false;
const localState=()=>localBatch;
function localStart(files){
 if(!files.length||localBatch.busy||driveState().busy)return;
 onSource();
 localBatch={busy:true,total:files.length,done:0,imported:0,failed:0,duplicates:0,paused:false,pauseRequested:false,cancelRequested:false,cancelled:0,currentTitle:'',message:'',queue:files.slice()};
 onStateChange();void localNext();
}
function localFinish(){
 const s=localBatch;s.cancelled=s.queue.length;s.queue=[];s.busy=false;s.paused=false;s.pauseRequested=false;s.cancelRequested=false;s.currentTitle='';
 s.message=s.imported+' nuevo(s)'+(s.duplicates?' · '+s.duplicates+' ya existente(s)':'')+(s.failed?' · '+s.failed+' con error':'')+(s.cancelled?' · '+s.cancelled+' cancelado(s)':'');
 onStateChange();
}
async function localNext(){
 const s=localBatch;if(localRunning||!s.busy)return;
 if(s.cancelRequested||!s.queue.length){localFinish();return;}
 if(s.pauseRequested){s.paused=true;onStateChange();return;}
 const file=s.queue.shift();localRunning=true;s.currentTitle=file.name;onStateChange();
 try{const record=await importBook(file);if(record.duplicate)s.duplicates++;else s.imported++;await onImported(record,null);}
 catch(error){s.failed++;s.lastError=String(error.message||error).slice(0,220);}
 finally{s.done++;localRunning=false;s.currentTitle='';onStateChange();queueMicrotask(localNext);}
}
function localPause(){if(localBatch.busy){localBatch.pauseRequested=true;if(!localRunning)localBatch.paused=true;onStateChange();}}
function localResume(){if(localBatch.busy){localBatch.pauseRequested=false;localBatch.paused=false;onStateChange();void localNext();}}
function localCancel(){if(localBatch.busy){localBatch.cancelRequested=true;localBatch.paused=false;localBatch.pauseRequested=false;onStateChange();void localNext();}}

 return {getState:localState,start:localStart,pause:localPause,resume:localResume,cancel:localCancel};
}
