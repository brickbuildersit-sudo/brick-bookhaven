import {createBookHydrator} from './book-hydrator.mjs';
import {createShelfStorage,planImportCommit} from './shelf-storage.mjs';
import {createLibraryImporter,bookImportServices} from './library-import-services.mjs';
import {metadataOnly,hydrateBookContents} from './book-content.mjs';
import {planRemoval} from './shelf-organization.mjs';
import {IDENTITY_VERSION,isEntryId,planIdentityMigration} from './book-identity.mjs';
import {createMutationCoordinator} from './library-mutation.mjs';
import {mediaReferences} from './library-mutation-ledger.mjs';
import {createDurableMutationLedger} from './durable-mutation-ledger.mjs';
import {createShelfAuthority} from './shelf-authority.mjs';
import {createOwnedMediaCollector} from './owned-media-collector.mjs';
import {verifyShelfMedia} from './shelf-media-integrity.mjs';
import {forgetPdfPreparation} from './pdf-audio.mjs';

// Logical repository boundary; the R50.5 storage keys, IndexedDB databases and
// native position store are unchanged. No schema migration is performed here.
export async function createLibraryRepository(storage, options={}) {
  if(options.nativeLab!=null){
    const {createNativeLibraryLab}=await import('./native-library-lab.mjs');
    return createNativeLibraryLab({...options.nativeLab,storage,locks:options.locks});
  }
  return createWebLibraryRepository(storage,options);
}
async function createWebLibraryRepository(storage, {locks=globalThis.navigator?.locks,ledgerFactory=createDurableMutationLedger,authorityFactory=ledgerFactory===createDurableMutationLedger?createShelfAuthority:null,media=bookImportServices,forgetPreparation=forgetPdfPreparation,verifyMedia=ledgerFactory===createDurableMutationLedger?verifyShelfMedia:null}={}) {
  const coordinator=createMutationCoordinator(locks);
  const ledger=ledgerFactory(storage,coordinator),authority=authorityFactory?.(storage,coordinator);
  let blockedWrite;
  async function commitShelf(shelf,state,token,mutation){
    if(!authority)return shelf.save(state);
    const plan=shelf.prepare(state);
    try{await authority.prepare(plan,token,mutation);shelf.commit(plan);await authority.finalize(plan,token);}
    catch(error){blockedWrite=error;throw error;}
    return plan.state;
  }
  async function checkInitialMedia(shelf){
    if(!shelf.damaged&&!blockedWrite&&verifyMedia)try{await verifyMedia(shelf.initial.books);}catch(error){blockedWrite=error;}
  }
  const initialize=async token=>{
    if(coordinator.supported)try{await ledger.initialize?.(token);await authority?.recover(token);}catch(error){blockedWrite=error;}
    const shelf=createShelfStorage(storage);
    await checkInitialMedia(shelf);
    if(coordinator.supported&&!shelf.damaged&&!blockedWrite){
      const state=planIdentityMigration(shelf.initial);
      const books=(state.books||[]).map(book=>book.format&&!isEntryId(book.incarnation)?{...book,incarnation:crypto.randomUUID()}:book);
      if(state!==shelf.initial||books.some((book,index)=>book!==state.books[index]))try{shelf.initial=await commitShelf(shelf,{...state,books},token);}catch(error){blockedWrite=error;}
    }
    return shelf;
  };
  const shelf=coordinator.supported?await coordinator.run(initialize):await initialize();
  const hydrator=createBookHydrator(hydrateBookContents);
  const collector=authority&&ledger.recordCleanup?createOwnedMediaCollector({authority,ledger,remove:{
    pdf:async key=>{await forgetPreparation(key);await media.forgetPdf(key);},
    comic:key=>media.forgetComic(key),text:key=>media.forgetBookText(key),cover:key=>media.forgetAssignedCover(key)
  }}):null;

  const blockWrites=reason=>{blockedWrite=reason;};
  function assertWritable(token){
    coordinator.assertHeld(token);
    if(blockedWrite)throw blockedWrite;
    if(shelf.damaged)throw Error('Biblioteca dañada; se necesita recuperación.');
    shelf.assertCurrent();
  }
  const runMutation=action=>coordinator.run(token=>{assertWritable(token);return action(token);});
  async function persist(state,token,mutation) {
    assertWritable(token);
    const next=JSON.parse(JSON.stringify({...state,identityVersion:IDENTITY_VERSION,books:metadataOnly(state.books)}));
    await ledger.assertReferenceable?.(next.books,token);
    return commitShelf(shelf,next,token,mutation);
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
  async function collectRemoved(book,remaining,token,ticket){
    assertWritable(token);
    await ledger.committed(ticket,token,{retain:true});
    if(!collector)return false;
    try{return await collector.collect(ticket,token);}catch{return false;}
  }
  function recordCover(ticket,book,token){assertWritable(token);return ledger.markWritten(ticket,book,token);}
  async function commitCover(ticket,token){
    assertWritable(token);
    const complete=await ledger.committed(ticket,token,{retain:!!Object.keys(ticket.cleanup).length});
    if(complete||!collector)return complete;
    try{return await collector.collect(ticket,token);}catch{return false;}
  }
  return {
    initial: shelf.initial,
    get damaged() { return shelf.damaged; },
    get recoveryRequired(){return blockedWrite?.message||null;},
    hydrateBook: hydrator.hydrate,
    persist,
    runMutation,
    persistProjection:getState=>runMutation(token=>persist(getState(),token)),
    blockWrites,
    stageImport: planImportCommit,
    stageRemoval: planRemoval,
    prepareRemoval,prepareCover,recordCover,commitCover,collectRemoved,
    createImporter: options => createLibraryImporter(storage, {...options,mutate:runMutation,ledger,recoverCleanup:collector?token=>collector.reconcile(token):null,onUncertainCommit:blockWrites})
  };
}
