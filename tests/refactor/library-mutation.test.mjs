import test from 'node:test';
import assert from 'node:assert/strict';
import {createMutationCoordinator} from '../../prototype/library-mutation.mjs';
import {createMutationLedger,MUTATION_LEDGER_KEY} from '../../prototype/library-mutation-ledger.mjs';
import {createLibraryRepository} from '../../prototype/library-repository.mjs';
import {SHELF_KEY} from '../../prototype/shelf-storage.mjs';
const store=()=>{const data=new Map();return {getItem:key=>data.get(key)??null,setItem:(k,v)=>data.set(k,v)}};
const entry=()=>({title:'Synthetic',format:'txt',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),textKey:crypto.randomUUID()});
const read=s=>JSON.parse(s.getItem(SHELF_KEY));
const snapshot=books=>({books,bookIndex:0,page:0,positions:{},pdfPositions:{},bookmarks:{},removedProgress:{}});
test('exclusive lock requires actual token, releases after rejection, never invents a fallback',async()=>{
 const a=createMutationCoordinator(navigator.locks),b=createMutationCoordinator(navigator.locks);
 let savedToken,release,entered=false;
 const blocked=new Promise(r=>{release=r});
 const first=a.run(async token=>{savedToken=token;assert.throws(()=>b.assertHeld(token),/bloqueo/);await blocked;throw Error('fault');});
 const second=b.run(()=>{entered=true;});
 await new Promise(r=>setTimeout(r,15));assert.equal(entered,false);release();
 await assert.rejects(first,/fault/);await second;assert.equal(entered,true);
 assert.throws(()=>a.assertHeld(savedToken),/bloqueo/);
 await assert.rejects(createMutationCoordinator(undefined).run(()=>assert.fail('missing lock executed')),/seguros/);
});
test('same durable shelf revision rejects stale configuration and removal/reimport ABA',async()=>{
 const s=store(),a=await createLibraryRepository(s,{ledgerFactory:createMutationLedger}),b=await createLibraryRepository(s,{ledgerFactory:createMutationLedger});
 const book=entry();
 await a.persistProjection(()=>snapshot([book]));
 const revision=read(s).mutationRevision;
 // Second context cannot overwrite an accepted import with its pre-import projection.
 await assert.rejects(b.persistProjection(()=>snapshot([])),/otra instancia/);
 assert.equal(read(s).books[0].entryId,book.entryId);
 assert.equal(read(s).mutationRevision,revision);
 const fresh=await createLibraryRepository(s,{ledgerFactory:createMutationLedger});
 await fresh.runMutation(async token=>{const ticket=fresh.prepareRemoval(book,token);await fresh.persist(snapshot([]),token);await fresh.collectRemoved(book,[],token,ticket);});
 await fresh.persistProjection(()=>snapshot([{...book,incarnation:crypto.randomUUID()}]));
 await assert.rejects(a.persistProjection(()=>snapshot([book])),/otra instancia/);
 assert.notEqual(read(s).books[0].incarnation,book.incarnation);
});
test('coordinator queues local projection until asynchronous mutation is complete',async()=>{
 const s=store(),repo=await createLibraryRepository(s,{ledgerFactory:createMutationLedger});
 let release,live=snapshot([]),ran=false;
 const wait=new Promise(r=>{release=r});
 const mutation=repo.runMutation(async token=>{await wait;live=snapshot([entry()]);await repo.persist(live,token)});
 const projection=repo.persistProjection(()=>{ran=true;return {...live,fire:false}});
 await new Promise(r=>setTimeout(r,15));assert.equal(ran,false);release();await mutation;await projection;
 assert.equal(read(s).books.length,1);assert.equal(read(s).fire,false);
});
test('read-only fallback and corrupt revision cannot write any metadata',async()=>{
 const s=store(),readonly=await createLibraryRepository(s,{locks:null,ledgerFactory:createMutationLedger});
 assert.equal(s.getItem(SHELF_KEY),null);
 await assert.rejects(readonly.persistProjection(()=>snapshot([entry()])),/seguros/);
 assert.equal(s.getItem(SHELF_KEY),null);
 s.setItem(SHELF_KEY,'corrupt');
 const damaged=await createLibraryRepository(s,{ledgerFactory:createMutationLedger});
 assert.equal(damaged.damaged,true);
 await assert.rejects(damaged.persistProjection(()=>snapshot([])),/dañada/);assert.equal(s.getItem(SHELF_KEY),'corrupt');
});
test('ledger ownership and phases: crash leaves prepared record, no timed deletion',async()=>{
 const s=store(),coordinator=createMutationCoordinator(navigator.locks),ledger=createMutationLedger(s,coordinator);
 let ticket;
 await assert.rejects(coordinator.run(token=>{ticket=ledger.beginImport(token);throw Error('process fault')}),/process fault/);
 assert.equal(ledger.read()[0].phase,'prepared');
 const nextCoordinator=createMutationCoordinator(navigator.locks),next=createMutationLedger(s,nextCoordinator,{clock:()=>Date.now()+86400000});
 await nextCoordinator.run(token=>{assert.throws(()=>next.markWritten(ticket,{textKey:ticket.keys.textKey},token),/propiedad/);assert.deepEqual(next.reconcile(token),{recovered:0,blocked:true});});
 assert.equal(JSON.parse(s.getItem(MUTATION_LEDGER_KEY)).length,1);
});
test('failed durable write preserves prepared intent; committed shared cover stays quarantined',async()=>{
 const s=store(),repo=await createLibraryRepository(s,{ledgerFactory:createMutationLedger});
 const shared=crypto.randomUUID(),a={...entry(),coverFront:shared},b={...entry(),coverBack:shared};
 await repo.persistProjection(()=>snapshot([a,b]));
 await repo.runMutation(async token=>{
  const ticket=repo.prepareRemoval(a,token);await repo.persist(snapshot([b]),token);await repo.collectRemoved(a,[b],token,ticket);
 });
 assert.equal(read(s).books[0].coverBack,shared);
 const [row]=JSON.parse(s.getItem(MUTATION_LEDGER_KEY));
 assert.equal(row.phase,'cleanupPending');assert.equal(row.cleanup.coverFront,shared);assert.equal(row.incarnation,a.incarnation);
});

test('ledger quota blocks preparation; a write-then-throw revision cannot be overwritten',async()=>{
 const s=store(),repo=await createLibraryRepository(s,{ledgerFactory:createMutationLedger});
 const original=s.setItem;let mode='ledger';
 s.setItem=(key,value)=>{
  if(mode==='ledger'&&key===MUTATION_LEDGER_KEY)throw Error('quota');
  original(key,value);
  if(mode==='after'&&key===SHELF_KEY)throw Error('after-write');
 };
 await assert.rejects(repo.runMutation(token=>repo.prepareRemoval(entry(),token)),/quota/);
 assert.equal(s.getItem(MUTATION_LEDGER_KEY),null);
 mode='after';const book=entry();await assert.rejects(repo.persistProjection(()=>snapshot([book])),/after-write/);
 mode='normal';await assert.rejects(repo.persistProjection(()=>snapshot([])),/otra instancia/);
 assert.equal(read(s).books[0].entryId,book.entryId);
});
test('ledger committed stage preserves assigned media on presentation failure and validates owner',async()=>{
 const s=store(),coordinator=createMutationCoordinator(navigator.locks),ledger=createMutationLedger(s,coordinator);
 const book=entry();
 await coordinator.run(token=>{
  const ticket=ledger.beginImport(token);book.textKey=ticket.keys.textKey;
  ledger.markWritten(ticket,book,token);
  s.setItem(SHELF_KEY,JSON.stringify(snapshot([book])));
  ledger.markCommitted(ticket,token,book);
  assert.equal(ledger.inspect(ticket,book),'referenced');
  assert.equal(ledger.read()[0].phase,'metadataCommitted');
  assert.equal(ledger.read()[0].written.textKey,book.textKey);
 });
 assert.equal(read(s).books[0].textKey,book.textKey);
});
