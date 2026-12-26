import test from 'node:test';
import assert from 'node:assert/strict';
import {createLocalImportBatch} from '../../prototype/library-batch.mjs';
const wait=()=>new Promise(resolve=>setImmediate(resolve));
function fixture({driveBusy=false}={}){
 const loaded=[],done=[],changes=[],gates=[];
 const batch=createLocalImportBatch({driveState:()=>({busy:driveBusy}),importBook:file=>new Promise((resolve,reject)=>{loaded.push(file.name);gates.push({resolve,reject});}),onImported:record=>done.push(record),onStateChange:()=>changes.push(batch.getState().done)});
 return {batch,loaded,done,changes,gates};
}
test('local batch pauses between files and resumes without duplicate downloads',async()=>{
 const f=fixture(),{batch}=f;batch.start([{name:'a'},{name:'b'},{name:'c'}]);batch.start([{name:'unexpected'}]);
 assert.deepEqual(f.loaded,['a']);batch.pause();f.gates[0].resolve({duplicate:false});await wait();
 assert.equal(batch.getState().paused,true);assert.equal(batch.getState().done,1);batch.resume();
 assert.deepEqual(f.loaded,['a','b']);f.gates[1].resolve({duplicate:true});await wait();
 f.gates[2].reject(Error('bad file'));await wait();assert.equal(batch.getState().busy,false);
 assert.deepEqual([batch.getState().imported,batch.getState().duplicates,batch.getState().failed,batch.getState().done],[1,1,1,3]);
});
test('cancel does not abort committed current file, cancels remaining queue',async()=>{
 const f=fixture(),{batch}=f;batch.start([{name:'a'},{name:'b'}]);batch.cancel();f.gates[0].resolve({duplicate:false});await wait();
 assert.deepEqual(f.loaded,['a']);assert.equal(batch.getState().cancelled,1);assert.equal(batch.getState().busy,false);
});
test('active Drive operation prevents simultaneous local queue',()=>{
 const f=fixture({driveBusy:true});f.batch.start([{name:'a'}]);assert.deepEqual(f.loaded,[]);assert.equal(f.batch.getState().busy,false);
});
