import {storageTransaction} from '../../prototype/storage-transaction.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createMutationCoordinator} from '../../prototype/library-mutation.mjs';
import {createDurableMutationLedger} from '../../prototype/durable-mutation-ledger.mjs';
import {MUTATION_LEDGER_KEY} from '../../prototype/library-mutation-ledger.mjs';
import {createReferencedMediaWriter} from '../../prototype/referenced-media-writer.mjs';
import {SHELF_KEY} from '../../prototype/shelf-storage.mjs';
const kv=()=>{const values=new Map();return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)}};
function mockStrictStore(){
 const stores=new Map(['operations','legacy','authority'].map(name=>[name,new Map()]));
 let fail=false;
 return {fail:()=>{fail=true;},restore:()=>{fail=false;},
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
 const writer=createReferencedMediaWriter(s,navigator.locks);let writes=0,release;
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
