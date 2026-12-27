import test from 'node:test';
import assert from 'node:assert/strict';
import {installNativeDrive} from './native-drive-facade.mjs';
const tick=()=>new Promise(r=>setTimeout(r,30));
const host=()=>new EventTarget();
test('native facade uses typed calls; catalog and exact download identity',async()=>{
 const h=host(),calls=[],events=[];h.addEventListener('bh-original-library',e=>events.push(e.detail));
 const facade=installNativeDrive({call:async(op,...args)=>{calls.push([op,...args]);if(op==='libraryDrivePage')return {folder:args[0],folders:[],books:[],generation:100};if(op==='libraryDriveStart')return 'request';if(op==='libraryDrivePoll')return {status:'READY',url:'/__native_drive/'+ 'a'.repeat(32)};}},h);
 h.BookhavenAndroid.connectOriginalLibraryV2();await tick();h.BookhavenAndroid.refreshOriginalLibraryV2('root','next');await tick();h.BookhavenAndroid.importOriginalBook('good','txt','v1',12);await tick();
 assert.deepEqual(calls,[['libraryDriveConnect'],['libraryDrivePage','root','next'],['libraryDriveStart','good','txt','v1',12],['libraryDrivePoll','request']]);
 assert.deepEqual(events.map(e=>e.state),['connecting','connected','catalogV2','importReady']);
 assert.equal(events[2].generation,1);assert.equal(events[3].id,'good');facade.close();assert.equal(h.BookhavenAndroid,undefined);
});
test('cancel and close suppress late ready and stale callbacks',async()=>{
 const h=host(),events=[],calls=[];let release;
 h.addEventListener('bh-original-library',e=>events.push(e.detail));
 const facade=installNativeDrive({call:async(op,...args)=>{calls.push(op);if(op==='libraryDriveStart')return 'req';if(op==='libraryDrivePoll')return new Promise(r=>{release=r;});}},h);
 h.BookhavenAndroid.connectOriginalLibraryV2();await tick();h.BookhavenAndroid.importOriginalBook('slow','txt','v1',12);await tick();
 h.BookhavenAndroid.cancelOriginalLibraryV2();await tick();release({status:'READY',url:'/late'});await tick();assert.ok(calls.includes('libraryDriveCancel'));assert.ok(!events.some(e=>e.state==='importReady'));
 facade.close();assert.equal(h.BookhavenAndroid,undefined);
});
test('a late cancelled poll cannot clear a newly selected request',async()=>{
 const h=host(),events=[],pending=[];h.addEventListener('bh-original-library',e=>events.push(e.detail));
 const facade=installNativeDrive({call:async(op,...args)=>{if(op==='libraryDriveStart')return args[0];if(op==='libraryDrivePoll')return new Promise(r=>pending.push([args[0],r]));}},h);
 h.BookhavenAndroid.connectOriginalLibraryV2();await tick();
 h.BookhavenAndroid.importOriginalBook('old','txt','v1',12);await tick();
 h.BookhavenAndroid.cancelOriginalLibraryV2();await tick();
 h.BookhavenAndroid.importOriginalBook('new','txt','v1',12);await tick();
 pending.find(x=>x[0]==='old')[1]({status:'READY',url:'/old'});await tick();
 pending.find(x=>x[0]==='new')[1]({status:'READY',url:'/new'});await tick();
 assert.deepEqual(events.filter(x=>x.state==='importReady').map(x=>x.id),['new']);facade.close();
});
