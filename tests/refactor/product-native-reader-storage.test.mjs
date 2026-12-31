import test from 'node:test';import assert from 'node:assert/strict';import {createNativeReaderStorage} from '../../prototype/product-native-reader-storage.mjs';
const prefs={preferences(){return {};},saveOptions(){},motion(){return true;}};
test('native records are preloaded, copied and acknowledged in order; prefs only local',async()=>{const calls=[],book={pdfKey:'p'},repo={readReaderRecord:async()=>({page:2,record:{text:{marks:[]},graphic:{index:1}}}),saveReaderRecord:async(...a)=>calls.push(a)};const port=await createNativeReaderStorage(repo,book,{preferences:prefs,pageForText:()=>3});const read=port.text(book);read.marks.push({block:'x',offset:0});assert.deepEqual(port.text(book),{marks:[]});const a=port.saveText(book,read),b=port.saveGraphic(book,{index:2});assert.equal(await a,true);assert.equal(await b,true);assert.equal(await port.flush(),true);assert.deepEqual(calls.map(c=>c.slice(1)),[[3,'text',read],[3,'graphic',{index:2}]]);assert.deepEqual(port.graphic(book),{index:2});});
test('native failed save is visible, does not update committed record or silently fallback',async()=>{const notes=[],repo={readReaderRecord:async()=>({record:{text:{marks:[]}}}),saveReaderRecord:async()=>{throw Error('denied');}};const port=await createNativeReaderStorage(repo,{}, {preferences:prefs,notify:m=>notes.push(m)});assert.equal(await port.saveText({}, {marks:[{}]}),false);assert.equal(await port.flush(),false);assert.deepEqual(port.text(),{marks:[]});assert.deepEqual(notes,['No se pudo confirmar el progreso de lectura.']);assert.equal(await port.saveText({},{}),false);});

import {createTextReaderSession} from '../../prototype/reader-session.mjs';
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject};};
test('native mark ACK then note DENY: confirmed prior data intact, TTS snapshots queued, skipped ACK false',async()=>{
 const book={},first=deferred(),second=deferred(),third=deferred(),thirdStarted=deferred(),calls=[],notices=[];
 const port=await createNativeReaderStorage({readReaderRecord:async()=>({record:{text:{marks:[],notes:[]}}}),saveReaderRecord:(_b,_p,_k,v)=>{calls.push(v);if(calls.length===3)thirdStarted.resolve();return [first,second,third][calls.length-1].promise;}},book,{preferences:prefs,notify:m=>notices.push(m)});
 const s=createTextReaderSession({blocks:[{id:'b0',text:'a'},{id:'b1',text:'b'}],record:port.text(),persist:r=>port.saveText(book,r),now:()=>123});
 const mark=s.addMark();assert.deepEqual(s.readModel.marks,[]);assert.equal(s.addMark(),false);
 s.setAudioAnchor({block:'b1',offset:0},{persist:true,replaceAnchor:true});
 await Promise.resolve();assert.equal(calls.length,1);assert.deepEqual(calls[0].marks,[{block:'b0',offset:0}]);assert.equal(calls[0].audio,undefined);
 first.resolve();assert.equal(await mark,true);assert.deepEqual(s.readModel.marks,[{block:'b0',offset:0}]);
 assert.deepEqual(calls[1].marks,calls[0].marks);assert.deepEqual(calls[1].audio,{block:'b1',offset:0});
 const note=s.addNote({block:'b1',start:0,end:1},'draft');assert.deepEqual(s.readModel.notes,[]);
 const skipped=port.saveGraphic(book,{index:0});second.resolve();await thirdStarted.promise;
 assert.equal(calls.length,3);third.reject(Error('DENIED'));assert.equal(await note,false);assert.equal(await skipped,false);assert.equal(await port.flush(),false);
 assert.deepEqual(s.readModel.notes,[]);assert.deepEqual(s.readModel.marks,[{block:'b0',offset:0}]);assert.deepEqual(port.text().notes,[]);assert.deepEqual(port.text().marks,[{block:'b0',offset:0}]);
 assert.equal(calls.length,3);assert.equal(notices.length,1);
});

test('native mark DENY keeps confirmed empty through pending TTS and rejects subsequent annotation without retry',async()=>{
 const gate=deferred(),book={},calls=[];
 const port=await createNativeReaderStorage({readReaderRecord:async()=>({record:{text:{marks:[]}}}),saveReaderRecord:(_b,_p,_k,r)=>{calls.push(r);return gate.promise;}},book,{preferences:prefs});
 const session=createTextReaderSession({blocks:[{id:'b0',text:'a'}],record:port.text(),persist:r=>port.saveText(book,r)});
 const mark=session.addMark();session.setAudioAnchor({block:'b0',offset:1},{persist:true,replaceAnchor:true});
 assert.deepEqual(session.readModel.marks,[]);gate.reject(Error('DENIED'));assert.equal(await mark,false);assert.equal(await port.flush(),false);assert.deepEqual(session.readModel.marks,[]);assert.deepEqual(port.text().marks,[]);
 assert.equal(await session.addMark(),false);assert.equal(calls.length,1);
});

import {createGraphicReaderSession} from '../../prototype/graphic-reader-session.mjs';
test('native graphic progress callback waits for ACK; fresh storage reads confirmed position only',async()=>{
 const book={comicKey:'cbr'},gate=deferred(),progress=[],calls=[];let record={};
 const repo={readReaderRecord:async()=>({page:0,record:structuredClone(record)}),saveReaderRecord:async(_b,page,kind,delta)=>{calls.push({page,kind,delta});await gate.promise;record[kind]=delta;return true;}};
 const storage=await createNativeReaderStorage(repo,book,{preferences:prefs});
 const s=createGraphicReaderSession({pdfMode:false,record:storage.graphic(book),getTotal:()=>2,isPanoramic:()=>false,persist:v=>storage.saveGraphic(book,v),onProgress:i=>progress.push(i)});
 s.setIndex(s.targetIndex(1));const ack=s.save();await Promise.resolve();assert.equal(calls[0].page,0);assert.equal(calls[0].delta.index,1);assert.deepEqual(progress,[]);assert.equal(storage.graphic(book),null);
 gate.resolve();assert.equal(await ack,true);assert.equal(await storage.flush(),true);assert.deepEqual(progress,[1]);
 const reopened=await createNativeReaderStorage(repo,book,{preferences:prefs});assert.equal(reopened.graphic(book).index,1);
});
test('negative native graphic ACK never reports progress',async()=>{
 const book={comicKey:'cbr'},progress=[];const storage=await createNativeReaderStorage({readReaderRecord:async()=>({record:{graphic:{index:0}}}),saveReaderRecord:async()=>false},book,{preferences:prefs});
 const s=createGraphicReaderSession({pdfMode:false,record:storage.graphic(book),getTotal:()=>2,isPanoramic:()=>false,persist:v=>storage.saveGraphic(book,v),onProgress:i=>progress.push(i)});
 s.setIndex(1);assert.equal(await s.save(),false);assert.deepEqual(progress,[]);assert.equal(storage.graphic(book).index,0);
});
