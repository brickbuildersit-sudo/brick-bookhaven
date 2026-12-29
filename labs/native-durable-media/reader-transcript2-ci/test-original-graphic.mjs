import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const {createGraphicDocumentSession}=await import(pathToFileURL(process.env.BH_TRANSCRIPT_STAGE+'/assets/prototype/graphic-document-session.mjs'));
const {createReaderStorage}=await import(pathToFileURL(process.env.BH_TRANSCRIPT_STAGE+'/assets/prototype/reader-storage-port.mjs'));
const blob=new Blob(['original fixture']);
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b});return {promise,resolve,reject};};
function fixture(overrides={},hooks={}){
 const events=[];let sequence=0;
 const ports={getComic:async()=>[],getPdf:async()=>blob,openPdf:async()=>{
  const n=++sequence;events.push('open'+n);
  return {task:{promise:Promise.resolve({numPages:2})},dispose:async()=>events.push('dispose'+n)};
 },getPreparation:async()=>null,prepare:async(key,file,{onProgress})=>{
  events.push('prepare');assert.equal(file,blob);onProgress({status:'preparing',done:1});return {status:'ready',done:2};
 },...overrides};
 const source=createGraphicDocumentSession({pdfKey:'synthetic',ports,hooks:{onState:m=>events.push(m?.status||'none'),onLock:v=>events.push('lock'+v),onResult:()=>events.push('result'),onReopen:()=>events.push('reopen'),...hooks}});
 return {source,events};
}
test('release before preparation; reopen and unlock exactly once',async()=>{
 const {source,events}=fixture();assert.equal(await source.open(),true);assert.equal(source.max(),2);
 assert.equal(await source.prepare(),true);
 assert.deepEqual(events,['open1','none','locktrue','none','dispose1','prepare','preparing','ready','result','ready','open2','reopen','ready','lockfalse']);
 assert.equal(source.view.document.numPages,2);assert.equal(source.view.preparation.status,'ready');
 source.destroy();assert.equal(events.at(-1),'dispose2');
});
test('pause aborts current preparation, retains saved status and reopens',async()=>{
 let hook,signal;const start=deferred();const job=deferred();
 const {source,events}=fixture({prepare:async(k,f,o)=>{signal=o.signal;hook=o.onProgress;start.resolve();return job.promise;},getPreparation:async()=>({status:'paused'})},{onError:()=>events.push('error')});
 await source.open();const first=source.prepare();await start.promise;
 assert.equal(await source.prepare(),false);source.pause();assert.ok(signal.aborted);
 hook({status:'stale'});job.reject(Error('aborted'));await first;
 assert.equal(source.view.preparation.status,'paused');assert.equal(events.includes('stale'),false);assert.ok(events.includes('reopen'));source.destroy();
});
test('destroy while pending source open disposes acquired handle and does not notify',async()=>{
 const pending=deferred(),started=deferred();let disposed=0;const {source,events}=fixture({openPdf:()=>{started.resolve();return pending.promise;}});
 const opening=source.open();await started.promise;source.destroy();
 pending.resolve({task:{promise:Promise.resolve({numPages:2})},dispose:async()=>{disposed++;}});
 assert.equal(await opening,false);assert.equal(disposed,1);assert.deepEqual(events,[]);
});
test('destroy during preparation suppresses late progress, result and reopen',async()=>{
 const pending=deferred(),started=deferred();let opts;
 const {source,events}=fixture({prepare:async(k,f,o)=>{opts=o;started.resolve();return pending.promise;}});
 await source.open();const preparing=source.prepare();await started.promise;source.destroy();
 assert.ok(opts.signal.aborted);opts.onProgress({status:'stale'});pending.resolve({status:'ready'});
 assert.equal(await preparing,false);assert.ok(!events.includes('result')&&!events.includes('reopen')&&!events.includes('stale'));assert.equal(events.filter(e=>e==='dispose1').length,1);
});
test('reopen failure unlocks and reports error while preserving preparation',async()=>{
 let n=0;const {source,events}=fixture({openPdf:async()=>{if(++n===2)throw Error('broken reopen');return {task:{promise:Promise.resolve({numPages:2})},dispose:async()=>{}};}},{onReopenError:()=>events.push('reopen-error')});
 await source.open();await source.prepare();assert.equal(source.view.preparation.status,'ready');assert.equal(source.view.reopening,false);assert.deepEqual(events.slice(-3),['reopen-error','ready','lockfalse']);source.destroy();
});
test('missing PDF fails and no preparation runs',async()=>{
 const {source}=fixture({getPdf:async()=>null});await assert.rejects(source.open(),/Missing PDF/);assert.equal(await source.prepare(),false);source.destroy();
});
test('reader storage keeps options keys and independent text/graphic records',()=>{
 const data=new Map();const storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
 const repo=createReaderStorage(storage),book={title:'test',entryId:'synthetic'};
 assert.equal(repo.preferences().theme,'sepia');assert.equal(repo.motion(),true);
 assert.equal(repo.saveOptions({motion:false,theme:'night'}),true);
 assert.equal(repo.preferences().size,19);assert.equal(repo.motion(),false);
 repo.saveText(book,{anchor:{block:'p0',offset:0}});repo.saveGraphic(book,{index:1});assert.equal(repo.text(book).anchor.block,'p0');assert.equal(repo.graphic(book).index,1);
 data.set('bookhaven.reader.options.v2','bad');assert.equal(repo.preferences().theme,'sepia');
});
test('old completed source callbacks cannot change a later preparation',async()=>{
 const first=deferred(),second=deferred();let a,b,calls=0;
 const {source,events}=fixture({prepare:async(k,f,o)=>{if(++calls===1){a=o;first.resolve();return {status:'ready'};}b=o;second.resolve();return await new Promise(resolve=>o.signal.addEventListener('abort',()=>resolve({status:'paused'}),{once:true}));}});
 await source.open();await source.prepare();const next=source.prepare();await second.promise;
 a.onProgress({status:'stale'});b.onProgress({status:'current'});
 assert.ok(events.includes('current')&&!events.includes('stale'));source.pause();await next;source.destroy();
});
test('duplicate open shares no second handle and preparation cannot begin in flight',async()=>{
 const task=deferred(),started=deferred();let n=0;
 const {source}=fixture({openPdf:async()=>{n++;started.resolve();return {task:{promise:task.promise},dispose:async()=>{}};}});
 const first=source.open();await started.promise;assert.equal(await source.open(),false);assert.equal(await source.prepare(),false);
 task.resolve({numPages:2});assert.equal(await first,true);assert.equal(n,1);source.destroy();
});
