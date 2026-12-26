import test from 'node:test';
import assert from 'node:assert/strict';
import {createImportJournal,JOURNAL_KEY} from '../../prototype/import-journal.mjs';
const storage=()=>({map:{},getItem(k){return this.map[k]??null;},setItem(k,v){this.map[k]=v;}});
test('journal exists before any media store, retains committed references on restart',async()=>{
 const s=storage();let now=0;const j=createImportJournal(s,{clock:()=>now,staleMs:100});
 const ticket=j.begin();assert.equal(JSON.parse(s.map[JOURNAL_KEY]).length,1);
 const deleted=[],remove=k=>deleted.push(k),services={forgetPdf:remove,forgetComic:remove,forgetAssignedCover:remove,forgetBookText:remove};
 assert.equal((await j.reconcile([],services)).recovered,0);
 now=101;const result=await createImportJournal(s,{clock:()=>now,staleMs:100}).reconcile([{pdfKey:ticket.keys.pdfKey,coverFront:ticket.keys.coverFront}],services);
 assert.equal(result.recovered,0);assert.equal(result.blocked,true);assert.equal(deleted.includes(ticket.keys.pdfKey),false);assert.equal(deleted.includes(ticket.keys.coverFront),false);assert.equal(deleted.length,0);assert.equal(JSON.parse(s.map[JOURNAL_KEY]).length,1);
});
test('failed cleanup retains journal and stale corrupt journal is never acted on',async()=>{
 const s=storage();const j=createImportJournal(s,{clock:()=>100,staleMs:0});j.begin();const remove=()=>Promise.reject(Error('busy'));
 assert.equal((await createImportJournal(s,{clock:()=>100,staleMs:0}).reconcile([],{forgetPdf:remove,forgetComic:remove,forgetAssignedCover:remove,forgetBookText:remove})).recovered,0);assert.equal(JSON.parse(s.map[JOURNAL_KEY]).length,1);
 s.map[JOURNAL_KEY]='bad';assert.deepEqual(await j.reconcile([],{}),{recovered:0,blocked:true});assert.throws(()=>j.begin());assert.equal(s.map[JOURNAL_KEY],'bad');
});

test('same-session active ticket protected; persisted metadata wins over stale in-memory snapshot',async()=>{
 const s=storage();let now=0;const j=createImportJournal(s,{clock:()=>now,staleMs:0}),ticket=j.begin();
 let removed=[];const remove=k=>removed.push(k),services={forgetPdf:remove,forgetComic:remove,forgetAssignedCover:remove,forgetBookText:remove};
 assert.equal((await j.reconcile([],services)).recovered,0);assert.deepEqual(removed,[]);
 s.map['bookhaven-lab-state']=JSON.stringify({books:[{comicKey:ticket.keys.comicKey}]});
 const restart=createImportJournal(s,{clock:()=>now,staleMs:0});assert.equal((await restart.reconcile([],services)).recovered,0);assert.equal(restart.inspect(ticket),'referenced');
 assert.ok(!removed.includes(ticket.keys.comicKey));
});
test('quota failure prevents new ticket creation before writes',()=>{
 const s=storage();s.setItem=()=>{throw Error('quota');};assert.throws(()=>createImportJournal(s).begin(),/quota/);assert.deepEqual(s.map,{});
});
