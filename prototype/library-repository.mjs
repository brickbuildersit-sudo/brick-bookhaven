import {createBookHydrator} from './book-hydrator.mjs';
import {createShelfStorage,planImportCommit} from './shelf-storage.mjs';
import {createLibraryImporter} from './library-import-services.mjs';
import {metadataOnly,hydrateBookContents} from './book-content.mjs';
import {planRemoval} from './shelf-organization.mjs';
import {IDENTITY_VERSION,isEntryId} from './book-identity.mjs';
import {createMutationCoordinator} from './library-mutation.mjs';
import {mediaReferences} from './library-mutation-ledger.mjs';
import {createDurableMutationLedger} from './durable-mutation-ledger.mjs';

// Logical repository boundary; the R50.5 storage keys, IndexedDB databases and
// native position store are unchanged. No schema migration is performed here.
export async function createLibraryRepository(storage, {locks=globalThis.navigator?.locks,ledgerFactory=createDurableMutationLedger}={}) {
  const coordinator=createMutationCoordinator(locks);
  const ledger=ledgerFactory(storage,coordinator);
  let blockedWrite;
  const initialize=async token=>{
    if(coordinator.supported)try{await ledger.initialize?.(token);}catch(error){blockedWrite=error;}
    const shelf=createShelfStorage(storage);
    if(coordinator.supported&&!shelf.damaged&&!blockedWrite){
      const state=shelf.migrateIdentities();
      const books=(state.books||[]).map(book=>book.format&&!isEntryId(book.incarnation)?{...book,incarnation:crypto.randomUUID()}:book);
      if(books.some((book,index)=>book!==state.books[index]))shelf.initial=shelf.save({...state,books});
    }
    return shelf;
  };
  const shelf=coordinator.supported?await coordinator.run(initialize):await initialize();
  const hydrator=createBookHydrator(hydrateBookContents);

  const blockWrites=reason=>{blockedWrite=reason;};
  function assertWritable(token){
    coordinator.assertHeld(token);
    if(blockedWrite)throw blockedWrite;
    if(shelf.damaged)throw Error('Biblioteca dañada; se necesita recuperación.');
    shelf.assertCurrent();
  }
  const runMutation=action=>coordinator.run(token=>{assertWritable(token);return action(token);});
  function persist(state,token) {
    assertWritable(token);
    shelf.save({...state, identityVersion:IDENTITY_VERSION, books: metadataOnly(state.books)});
  }
  function prepareRemoval(book,token){
    assertWritable(token);
    return ledger.prepare('remove',{book,cleanup:mediaReferences(book)},token);
  }
  function prepareCover(book,field,token){
    assertWritable(token);
    const key=crypto.randomUUID();
    const cleanup=book[field]?{[field]:book[field]}:{};
    return ledger.prepare('cover',{book,keys:{[field]:key},cleanup},token);
  }
  function collectRemoved(book,remaining,token,ticket){
    assertWritable(token);
    // No physical GC until PDF preparation and other late writers participate.
    return ledger.committed(ticket,token,{retain:true});
  }
  function recordCover(ticket,book,token){assertWritable(token);return ledger.markWritten(ticket,book,token);}
  function commitCover(ticket,token){
    assertWritable(token);
    return ledger.committed(ticket,token,{retain:!!Object.keys(ticket.cleanup).length});
  }
  return {
    initial: shelf.initial,
    get damaged() { return shelf.damaged; },
    hydrateBook: hydrator.hydrate,
    persist,
    runMutation,
    persistProjection:getState=>runMutation(token=>persist(getState(),token)),
    blockWrites,
    stageImport: planImportCommit,
    stageRemoval: planRemoval,
    prepareRemoval,prepareCover,recordCover,commitCover,collectRemoved,
    createImporter: options => createLibraryImporter(storage, {...options,mutate:runMutation,ledger,onUncertainCommit:blockWrites})
  };
}
