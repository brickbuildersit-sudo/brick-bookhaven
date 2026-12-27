import {createBookImporter} from '../../prototype/library-import.mjs';
import {createLibraryRepository} from '../../prototype/library-repository.mjs';
import {storageTransaction} from '../../prototype/storage-transaction.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createMutationCoordinator} from '../../prototype/library-mutation.mjs';
import {createDurableMutationLedger} from '../../prototype/durable-mutation-ledger.mjs';
import {MUTATION_LEDGER_KEY} from '../../prototype/library-mutation-ledger.mjs';
import {createReferencedMediaWriter} from '../../prototype/referenced-media-writer.mjs';
import {createShelfAuthority} from '../../prototype/shelf-authority.mjs';
import {createOwnedMediaCollector,recordedOwner} from '../../prototype/owned-media-collector.mjs';
import {createShelfStorage,SHELF_KEY} from '../../prototype/shelf-storage.mjs';
const kv=()=>{const values=new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)}};
function mockStrictStore(){
 const stores=new Map(['operations','legacy','authority','tombstones'].map(name=>[name,new Map()]));
 let fail=false;
 return {fail:()=>{fail=true;},restore:()=>{fail=false;},
  finalizeOperation:async(key,authority,operation)=>{if(fail)throw Error('quota');assert.deepEqual(stores.get('operations').get(operation.expected.id),operation.expected);stores.get('authority').set(key,structuredClone(authority));stores.get('operations').set(operation.expected.id,structuredClone(operation.next));},
  verify:async()=>{if(fail)throw Error('strict unavailable');},
  get:async(name,key)=>structuredClone(stores.get(name).get(key)),
  all:async name=>[...stores.get(name).values()].map(value=>structuredClone(value)),
  add:async(name,key,value)=>{if(fail)throw Error('quota');if(stores.get(name).has(key))throw Error('collision');stores.get(name).set(key,structuredClone(value));},
  put:async(name,key,value)=>{if(fail)throw Error('quota');stores.get(name).set(key,structuredClone(value));}};
}
test('v2 legacy bytes are quarantined idempotently without adopting any media ownership',async()=>{
 const s=kv(),store=mockStrictStore(),c=createMutationCoordinator(navigator.locks);
 const raw='[{"malformed":"legacy"}]';s.setItem(MUTATION_LEDGER_KEY,raw);
 const first=createDurableMutationLedger(s,c,{store});
 await c.run(token=>first.initialize(token));await c.run(token=>first.initialize(token));
 const legacy=await store.all('legacy');assert.equal(legacy.length,1);assert.equal(legacy[0].raw,raw);assert.equal(legacy[0].phase,'quarantined');
 assert.deepEqual(await first.read(),[]);assert.equal(s.getItem(MUTATION_LEDGER_KEY),raw);
});
test('durable prepared, metadataCommitted, done ownership records survive new coordinator and failed stage',async()=>{
 const s=kv(),store=mockStrictStore(),c=createMutationCoordinator(navigator.locks),l=createDurableMutationLedger(s,c,{store});
 let ticket;const book={entryId:crypto.randomUUID(),incarnation:crypto.randomUUID()};
 await c.run(async token=>{ticket=await l.beginImport(token);book.textKey=ticket.keys.textKey;await l.markWritten(ticket,book,token);store.fail();await assert.rejects(l.markCommitted(ticket,token,book),/quota/);});
 assert.equal((await l.read())[0].phase,'prepared');store.restore();
 await c.run(async token=>{await l.markCommitted(ticket,token,book);await l.committed(ticket,token,{book});});
 const c2=createMutationCoordinator(navigator.locks),l2=createDurableMutationLedger(s,c2,{store});
 const [saved]=await l2.read();assert.equal(saved.phase,'done');assert.equal(saved.written.textKey,book.textKey);assert.equal(saved.incarnation,book.incarnation);
 await c2.run(token=>assert.rejects(l2.markWritten(ticket,book,token),/propiedad/));
});
test('missing strict store blocks new intent; failed legacy migration does not discard bytes',async()=>{
 const store=mockStrictStore(),s=kv(),c=createMutationCoordinator(navigator.locks);store.fail();
 s.setItem(MUTATION_LEDGER_KEY,'legacy-corrupt');
 const l=createDurableMutationLedger(s,c,{store});await assert.rejects(c.run(token=>l.initialize(token)),/strict/);
 assert.equal(s.getItem(MUTATION_LEDGER_KEY),'legacy-corrupt');assert.deepEqual(await l.read(),[]);
});
test('per-source writer rechecks durable references after queued removal and cannot resurrect',async()=>{
 const s=kv(),key=crypto.randomUUID(),c=createMutationCoordinator(navigator.locks);
 const writer=createReferencedMediaWriter(s,navigator.locks,{authorityFactory:null});let writes=0,release;
 s.setItem(SHELF_KEY,JSON.stringify({books:[{pdfKey:key},{pdfKey:key}]}));
 await writer('pdfKey',key,async()=>true,()=>writes++);assert.equal(writes,1);
 const gate=new Promise(r=>{release=r});
 const remove=c.run(async()=>{s.setItem(SHELF_KEY,JSON.stringify({books:[]}));await gate;});
 const late=writer('pdfKey',key,async()=>true,()=>writes++);release();await remove;
 await assert.rejects(late,/ya no está/);assert.equal(writes,1);
 s.setItem(SHELF_KEY,JSON.stringify({books:[{pdfKey:key}]}));
 await assert.rejects(writer('pdfKey',key,async()=>false,()=>writes++),/no existe/);assert.equal(writes,1);
});

test('strict transaction refuses a relaxed durability fallback before a request is issued',()=>{
 let aborted=false;const db={transaction:()=>({durability:'relaxed',abort:()=>{aborted=true;}})};
 assert.throws(()=>storageTransaction(db,'media','readwrite'),/estricta/);assert.equal(aborted,true);
});

const shelfState=books=>({books,bookIndex:0,page:0,positions:{},pdfPositions:{},bookmarks:{},removedProgress:{}});
async function commitProjection(storage,authority,books,token){
 const shelf=createShelfStorage(storage),plan=shelf.prepare(shelfState(books));
 await authority.prepare(plan,token);shelf.commit(plan);await authority.finalize(plan,token);return plan.raw;
}
test('authority recovery resolves prepared-before-projection and projection-before-finalize failpoints',async()=>{
 const storage=kv(),store=mockStrictStore(),c=createMutationCoordinator(navigator.locks);
 const authority=createShelfAuthority(storage,c,{store});let plan;
 await c.run(async token=>{
  await authority.recover(token);
  plan=createShelfStorage(storage).prepare(shelfState([{title:'not acknowledged'}]));
  await authority.prepare(plan,token);
  await assert.rejects(authority.confirmed(token),/sin confirmación/);
 });
 const newer=createMutationCoordinator(navigator.locks),recovery=createShelfAuthority(storage,newer,{store});
 await newer.run(async token=>{await recovery.recover(token);assert.deepEqual((await recovery.confirmed(token)).state.books,[]);});
 await newer.run(async token=>{
  const shelf=createShelfStorage(storage);plan=shelf.prepare(shelfState([{title:'projected'}]));
  await recovery.prepare(plan,token);shelf.commit(plan);
 });
 const latest=createMutationCoordinator(navigator.locks),resume=createShelfAuthority(storage,latest,{store});
 await latest.run(async token=>{await resume.recover(token);assert.equal((await resume.confirmed(token)).state.books[0].title,'projected');});
});
test('known exact previous projection is restored after loss; unknown external edit is quarantined',async()=>{
 const storage=kv(),store=mockStrictStore(),c=createMutationCoordinator(navigator.locks),authority=createShelfAuthority(storage,c,{store});
 let earlier,latest;
 await c.run(async token=>{await authority.recover(token);earlier=await commitProjection(storage,authority,[{title:'old'}],token);latest=await commitProjection(storage,authority,[{title:'new'}],token);});
 storage.setItem(SHELF_KEY,earlier);
 await c.run(async token=>{await authority.recover(token);assert.equal(storage.getItem(SHELF_KEY),latest);});
 storage.setItem(SHELF_KEY,JSON.stringify(shelfState([{title:'external edit'}])));
 const unknown=storage.getItem(SHELF_KEY);
 await assert.rejects(c.run(token=>authority.recover(token)),/fuera de la autoridad/);
 assert.equal(storage.getItem(SHELF_KEY),unknown);
 await assert.rejects(c.run(token=>authority.confirmed(token)),/sin confirmación/);
});
test('cleanup all kinds: shared media retained until final durable removal; legacy unowned untouched; retry idempotent',async()=>{
 const storage=kv(),store=mockStrictStore(),c=createMutationCoordinator(navigator.locks),authority=createShelfAuthority(storage,c,{store}),ledger=createDurableMutationLedger(storage,c,{store});
 const media=new Set(),calls=[],remove=async key=>{calls.push(key);media.delete(key);};
 const collector=createOwnedMediaCollector({ledger,authority,remove:{pdf:remove,comic:remove,text:remove,cover:remove}});
 let book,other,legacy,owner,first,second,priorRaw;
 await c.run(async token=>{
  await authority.recover(token);owner=await ledger.beginImport(token);
  book={title:'Owned',format:'pdf',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),...owner.keys};
  other={...book,title:'Shared',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),coverFront:book.coverBack,coverBack:book.coverFront};
  legacy={title:'Unowned',format:'txt',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),textKey:crypto.randomUUID()};
  Object.values(owner.keys).forEach(key=>media.add(key));media.add(legacy.textKey);
  await ledger.markWritten(owner,book,token);await commitProjection(storage,authority,[book,other,legacy],token);await ledger.committed(owner,token,{book});
  first=await ledger.prepare('remove',{book,cleanup:owner.keys},token);await commitProjection(storage,authority,[other,legacy],token);await ledger.committed(first,token,{retain:true});
  assert.equal(await collector.collect(first,token),false);assert.equal(calls.length,0);
  priorRaw=storage.getItem(SHELF_KEY);
  second=await ledger.prepare('remove',{book:other,cleanup:owner.keys},token);await commitProjection(storage,authority,[legacy],token);await ledger.committed(second,token,{retain:true});
  assert.equal(await collector.collect(second,token),true);
  assert.equal(calls.length,5);assert.equal(media.size,1);assert.ok(media.has(legacy.textKey));
  const legacyTicket=await ledger.prepare('remove',{book:legacy,cleanup:{textKey:legacy.textKey}},token);await commitProjection(storage,authority,[],token);await ledger.committed(legacyTicket,token,{retain:true});assert.equal(await collector.collect(legacyTicket,token),false);
  await assert.rejects(ledger.prepare('import',{keys:{textKey:book.textKey}},token),/Identidad/);
  await assert.rejects(ledger.assertReferenceable([book],token),/retirada/);
 });
 storage.setItem(SHELF_KEY,priorRaw);
 await c.run(async token=>{await authority.recover(token);assert.deepEqual((await authority.confirmed(token)).state.books,[]);});
 assert.equal(media.size,1);
 const saved=(await ledger.read()).find(row=>row.id===second.id);assert.equal(saved.phase,'done');assert.ok(Object.values(saved.cleanupState).every(proof=>proof.status==='deleted'));
 const proofOwner=(await ledger.read()).find(row=>row.id===owner.id);
 assert.equal(recordedOwner([proofOwner,{...proofOwner,id:crypto.randomUUID()}],'textKey',book.textKey),null);
});
test('crash after delete before completion leaves retryable tombstone, new coordinator can finish safely',async()=>{
 const storage=kv(),store=mockStrictStore(),c=createMutationCoordinator(navigator.locks),authority=createShelfAuthority(storage,c,{store}),ledger=createDurableMutationLedger(storage,c,{store});
 let key,ticket,deletes=0,failMarker=true;
 const original=store.put;store.put=async(name,id,value)=>{if(failMarker&&name==='operations'&&Object.values(value.cleanupState||{}).some(p=>p.status==='deleted'))throw Error('simulated process failure');return original(name,id,value);};
 const remove=async()=>{deletes++;};
 const collector=createOwnedMediaCollector({ledger,authority,remove:{text:remove}});
 await c.run(async token=>{
  await authority.recover(token);const owner=await ledger.beginImport(token);key=owner.keys.textKey;
  const book={title:'Owned',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),textKey:key};
  await ledger.markWritten(owner,book,token);await commitProjection(storage,authority,[book],token);await ledger.committed(owner,token,{book});
  ticket=await ledger.prepare('remove',{book,cleanup:{textKey:key}},token);await commitProjection(storage,authority,[],token);await ledger.committed(ticket,token,{retain:true});
  assert.equal(await collector.collect(ticket,token),false);
 });
 assert.equal(deletes,1);assert.equal((await ledger.read()).find(r=>r.id===ticket.id).cleanupState.textKey.status,'pending');
 failMarker=false;
 const c2=createMutationCoordinator(navigator.locks),l2=createDurableMutationLedger(storage,c2,{store}),a2=createShelfAuthority(storage,c2,{store});
 const retry=createOwnedMediaCollector({ledger:l2,authority:a2,remove:{text:remove}});
 await c2.run(async token=>{await a2.recover(token);assert.equal(await retry.collect(ticket,token),true);});
 assert.equal(deletes,1);assert.equal((await l2.read()).find(r=>r.id===ticket.id).phase,'done');
});

test('repository acknowledges only strict authority finalize; interruption retains and recovers projection',async()=>{
 const storage=kv(),store=mockStrictStore(),options={
  ledgerFactory:(s,c)=>createDurableMutationLedger(s,c,{store}),
  authorityFactory:(s,c)=>createShelfAuthority(s,c,{store})
 };
 const repo=await createLibraryRepository(storage,options);
 const book={title:'A',format:'txt',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),textKey:crypto.randomUUID()};
 const prior=storage.getItem(SHELF_KEY),put=store.put;
 let fail='prepare';store.put=async(name,id,value)=>{if(name==='authority'&&((fail==='prepare'&&value.pending)||(fail==='finalize'&&!value.pending)))throw Error('quota authority');return put(name,id,value);};
 await assert.rejects(repo.persistProjection(()=>shelfState([book])),/quota authority/);
 assert.equal(storage.getItem(SHELF_KEY),prior);
 await assert.rejects(repo.persistProjection(()=>shelfState([])),/quota authority/);
 fail=null;
 const retry=await createLibraryRepository(storage,options);fail='finalize';
 await assert.rejects(retry.persistProjection(()=>shelfState([book])),/quota authority/);
 assert.equal(JSON.parse(storage.getItem(SHELF_KEY)).books[0].entryId,book.entryId);
 fail=null;
 const recovered=await createLibraryRepository(storage,options);
 assert.equal(recovered.initial.books[0].entryId,book.entryId);
});

test('each media staging boundary failure retains intents and any already written bytes; never deletes on uncertainty',async()=>{
 for(const failure of ['pdf','front','back','text','comic','fixedEpub','embedded']){
  const storage=kv(),store=mockStrictStore(),c=createMutationCoordinator(navigator.locks),ledger=createDurableMutationLedger(storage,c,{store});
  const authority=createShelfAuthority(storage,c,{store}),books=[],bytes=new Set(),deleted=[];
  await c.run(token=>authority.recover(token));
  async function put(field,key){bytes.add(key);if(failure===field)throw Error('synthetic failure '+field);return key;}
  const services={
   readLocalBook:async()=>({title:'Synthetic source',format:failure==='text'?'txt':'pdf',content:'original',warnings:[]}),
   storePdf:(_file,key)=>put('pdf',key),
   persistPdfCoverPair:async(_file,keys)=>({coverFront:await put('front',keys.coverFront),coverBack:await put('back',keys.coverBack)}),
   storeBookText:(_text,_structure,key)=>put('text',key),
   importComic:async(_file,key)=>({title:'Synthetic comic',format:'cbz',comicKey:await put('comic',key),warnings:[],embeddedCover:new Blob()}),
   importImageEpub:async(_file,key)=>({title:'Synthetic fixed EPUB',format:'epub',comicKey:await put('fixedEpub',key),warnings:[]}),
   storeCoverWithColor:async(_blob,key)=>({key:await put('embedded',key),color:'#fff'}),
   forgetPdf:key=>deleted.push(key),forgetComic:key=>deleted.push(key),forgetAssignedCover:key=>deleted.push(key),forgetBookText:key=>deleted.push(key)
  };
  const journal={begin:token=>ledger.beginImport(token),noteWritten:(t,b,k)=>ledger.markWritten(t,b,k),inspect:(t,b)=>ledger.inspect(t,b),
   markCommitted:(t,k,b)=>ledger.markCommitted(t,k,b),finish:(t,k,b)=>ledger.committed(t,k,{book:b,retain:!!b.warnings.length}),retain:()=>{}};
  const run=createBookImporter({getBooks:()=>books,driveIndex:()=>-1,save:()=>{},services,journal,mutate:action=>c.run(action),
   commit:async(record,_source,token,afterCommit)=>{Object.assign(record,{entryId:crypto.randomUUID(),incarnation:crypto.randomUUID()});await commitProjection(storage,authority,[record],token);await afterCommit();books.push(record);return {committed:true};}});
  const ext=failure==='text'?'txt':failure==='fixedEpub'?'epub':['comic','embedded'].includes(failure)?'cbz':'pdf';
  const file=new File(['original '+failure],'fixture.'+ext);
  if(['front','back','embedded'].includes(failure)){
   const book=await run(file);assert.equal(books.length,1);assert.ok(book.warnings.length, failure);
   assert.equal((await ledger.read())[0].phase,'cleanupPending',failure);
  }else{
   await assert.rejects(run(file),/synthetic failure/,failure);assert.equal(books.length,0);
   assert.equal((await ledger.read())[0].phase,'prepared',failure);
  }
  assert.equal(deleted.length,0,failure);assert.ok(bytes.size>0,failure);
 }
});
test('each owned media namespace retries independently after a failed first cleanup while other keys continue',async()=>{
 for(const field of ['pdfKey','comicKey','textKey','coverFront','coverBack']){
  const storage=kv(),store=mockStrictStore(),c=createMutationCoordinator(navigator.locks),authority=createShelfAuthority(storage,c,{store}),ledger=createDurableMutationLedger(storage,c,{store});
  const media=new Set();let failedKey,once=true,ticket;
  const remove=async key=>{if(key===failedKey&&once){once=false;throw Error('disk busy');}media.delete(key);};
  const collector=createOwnedMediaCollector({ledger,authority,remove:{pdf:remove,comic:remove,text:remove,cover:remove}});
  await c.run(async token=>{
   await authority.recover(token);const owner=await ledger.beginImport(token);
   const book={title:'Owned fault fixture',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),...owner.keys};
   Object.values(owner.keys).forEach(key=>media.add(key));failedKey=owner.keys[field];
   await ledger.markWritten(owner,book,token);await commitProjection(storage,authority,[book],token);await ledger.committed(owner,token,{book});
   ticket=await ledger.prepare('remove',{book,cleanup:owner.keys},token);await commitProjection(storage,authority,[],token);await ledger.committed(ticket,token,{retain:true});
   assert.equal(await collector.collect(ticket,token),false,field);assert.deepEqual([...media],[failedKey],field);
   assert.equal((await ledger.read()).find(row=>row.id===ticket.id).cleanupState[field].status,'pending');
   assert.equal(await collector.collect(ticket,token),true,field);assert.equal(media.size,0,field);
  });
 }
});

test('missing authority with any durable operations or tombstones fails closed',async()=>{
 for(const name of ['operations','tombstones']){
  const storage=kv(),store=mockStrictStore(),c=createMutationCoordinator(navigator.locks),authority=createShelfAuthority(storage,c,{store});
  const raw=JSON.stringify(shelfState([{title:'unverified legacy'}]));storage.setItem(SHELF_KEY,raw);
  await store.add(name,'existing',{evidence:'retained'});
  await assert.rejects(c.run(token=>authority.recover(token)),/Falta autoridad/);
  assert.equal(storage.getItem(SHELF_KEY),raw);assert.equal(await store.get('authority','shelf'),undefined);
 }
});
test('reserve keys against dangling live references and tombstones before any write',async()=>{
 const storage=kv(),store=mockStrictStore(),c=createMutationCoordinator(navigator.locks),ledger=createDurableMutationLedger(storage,c,{store});
 const key=crypto.randomUUID();storage.setItem(SHELF_KEY,JSON.stringify(shelfState([{title:'dangling',coverBack:key}])));
 await assert.rejects(c.run(token=>ledger.prepare('import',{keys:{coverFront:key}},token)),/ya referenciada/);
 assert.deepEqual(await ledger.read(),[]);
 storage.setItem(SHELF_KEY,JSON.stringify(shelfState([])));await store.add('tombstones','cover:'+key,{key});
 await assert.rejects(c.run(token=>ledger.prepare('cover',{keys:{coverFront:key}},token)),/ya referenciada/);
 assert.deepEqual(await ledger.read(),[]);
});

test('atomic authority receipt recovers each committed import/remove/cover at finalization failure',async()=>{
 for(const kind of ['import','remove','cover']){
  const storage=kv(),store=mockStrictStore(),c=createMutationCoordinator(navigator.locks),a=createShelfAuthority(storage,c,{store}),l=createDurableMutationLedger(storage,c,{store});
  let book,ticket,before,after;
  await c.run(async token=>{
   await a.recover(token);
   const identity={entryId:crypto.randomUUID(),incarnation:crypto.randomUUID()};
   const initial={title:'Synthetic',format:'txt',...identity,textKey:crypto.randomUUID(),coverFront:crypto.randomUUID()};
   if(kind!=='import')await commitProjection(storage,a,[initial],token);
   if(kind==='import'){ticket=await l.beginImport(token);book={title:'Synthetic',format:'txt',...identity,textKey:ticket.keys.textKey};await l.markWritten(ticket,book,token);}
   if(kind==='remove'){book=initial;ticket=await l.prepare(kind,{book,cleanup:mediaReferencesForTest(book)},token);}
   if(kind==='cover'){ticket=await l.prepare(kind,{book:initial,keys:{coverFront:crypto.randomUUID()},cleanup:{coverFront:initial.coverFront}},token);book={...initial,coverFront:ticket.keys.coverFront};await l.markWritten(ticket,book,token);}
   const shelf=createShelfStorage(storage),plan=shelf.prepare(shelfState(kind==='remove'?[]:[book]));before=(await a.confirmed(token)).hash;
   await a.prepare(plan,token,{ticket,target:identity});shelf.commit(plan);
   after=(await store.get('authority','shelf')).pending.hash;
   store.fail();await assert.rejects(a.finalize(plan,token),/quota/);store.restore();
   assert.equal((await l.read())[0].phase,'prepared');
   await assert.rejects(a.confirmed(token),/sin confirmación/);
  });
  const c2=createMutationCoordinator(navigator.locks),a2=createShelfAuthority(storage,c2,{store}),l2=createDurableMutationLedger(storage,c2,{store});
  await c2.run(async token=>{await a2.recover(token);await a2.recover(token);assert.equal((await a2.confirmed(token)).hash,after);});
  const row=(await l2.read())[0];assert.equal(row.phase,kind==='import'?'done':'cleanupPending');
  assert.deepEqual(row.receipt,{mutationId:ticket.id,kind,entryId:book.entryId,incarnation:book.incarnation,beforeHash:before,afterHash:after});
 }
});
function mediaReferencesForTest(book){return Object.fromEntries(['coverFront','textKey'].filter(k=>book[k]).map(k=>[k,book[k]]));}

test('receipt binding rejects mismatched entry, media, collateral change and tampered proof',async()=>{
 const storage=kv(),store=mockStrictStore(),c=createMutationCoordinator(navigator.locks),a=createShelfAuthority(storage,c,{store}),l=createDurableMutationLedger(storage,c,{store});
 await c.run(async token=>{
  await a.recover(token);
  const original={title:'Other',format:'txt',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),textKey:crypto.randomUUID()};
  await commitProjection(storage,a,[original],token);
  const ticket=await l.beginImport(token),book={title:'New',format:'txt',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),textKey:ticket.keys.textKey};
  await l.markWritten(ticket,book,token);
  const shelf=createShelfStorage(storage);
  for(const candidate of [[book],[original,{...book,textKey:crypto.randomUUID()}],[original,{...book,entryId:crypto.randomUUID()}]]){
   await assert.rejects(a.prepare(shelf.prepare(shelfState(candidate)),token,{ticket,target:{entryId:book.entryId,incarnation:book.incarnation}}),/no coincide/);
  }
  const plan=shelf.prepare(shelfState([original,book]));
  await assert.rejects(a.prepare(plan,token,{ticket:{...ticket,owner:crypto.randomUUID()},target:book}),/no autorizada/);
  await a.prepare(plan,token,{ticket,target:{entryId:book.entryId,incarnation:book.incarnation}});shelf.commit(plan);
  const record=await store.get('authority','shelf');record.pending.operation.next.receipt.beforeHash='f'.repeat(64);
  await store.put('authority','shelf',record);
  await assert.rejects(a.recover(token),/contradictorio/);
  assert.equal((await l.read()).find(row=>row.id===ticket.id).phase,'prepared');
  assert.equal(JSON.parse(storage.getItem(SHELF_KEY)).books.length,2);
 });
});

test('cover receipt limits transition to selected cover and proves exact previous cleanup',async()=>{
 const storage=kv(),store=mockStrictStore(),c=createMutationCoordinator(navigator.locks),a=createShelfAuthority(storage,c,{store}),l=createDurableMutationLedger(storage,c,{store});
 await c.run(async token=>{
  await a.recover(token);
  const original={title:'Original',format:'pdf',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),pdfKey:crypto.randomUUID(),textKey:crypto.randomUUID(),coverFront:crypto.randomUUID(),coverBack:crypto.randomUUID()};
  await commitProjection(storage,a,[original],token);
  const shelf=createShelfStorage(storage);
  const bad=await l.prepare('cover',{book:original,keys:{coverFront:crypto.randomUUID()},cleanup:{coverFront:crypto.randomUUID()}},token);
  const candidate={...original,coverFront:bad.keys.coverFront};await l.markWritten(bad,candidate,token);
  await assert.rejects(a.prepare(shelf.prepare(shelfState([candidate])),token,{ticket:bad,target:original}),/no coincide/);
  const ticket=await l.prepare('cover',{book:original,keys:{coverFront:crypto.randomUUID()},cleanup:{coverFront:original.coverFront}},token);
  const replacement={...original,coverFront:ticket.keys.coverFront};await l.markWritten(ticket,replacement,token);
  for(const field of ['pdfKey','textKey','coverBack'])await assert.rejects(a.prepare(shelf.prepare(shelfState([{...replacement,[field]:crypto.randomUUID()}])),token,{ticket,target:original}),/no coincide/);
  const plan=shelf.prepare(shelfState([replacement]));await a.prepare(plan,token,{ticket,target:original});shelf.commit(plan);await a.finalize(plan,token);
  assert.equal((await l.read()).find(row=>row.id===ticket.id).phase,'cleanupPending');
  assert.equal((await a.confirmed(token)).state.books[0].coverFront,replacement.coverFront);
 });
});

test('complete authority/ledger loss cannot silently adopt an existing revision',async()=>{
 const storage=kv(),c=createMutationCoordinator(navigator.locks);
 const original={...shelfState([{title:'fixture PDF',pdfKey:crypto.randomUUID(),entryId:crypto.randomUUID(),incarnation:crypto.randomUUID()}]),mutationRevision:1};
 // Simulate a positively versioned projection left behind after the whole IDB was removed.
 storage.setItem(SHELF_KEY,JSON.stringify(original));
 const raw=storage.getItem(SHELF_KEY),empty=mockStrictStore(),recover=createShelfAuthority(storage,c,{store:empty});
 await assert.rejects(c.run(token=>recover.recover(token)),/Falta el registro durable/);
 assert.equal(storage.getItem(SHELF_KEY),raw);assert.equal(await empty.get('authority','shelf'),undefined);assert.deepEqual(await empty.all('operations'),[]);
 await assert.rejects(c.run(token=>recover.recover(token)),/Falta el registro durable/);
 assert.equal(storage.getItem(SHELF_KEY),raw);
});
