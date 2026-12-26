import {planIdentityMigration,newBookIdentity} from './book-identity.mjs';
// Stable on-disk key and schema. Do not overwrite damaged data until backed up.
export const SHELF_KEY='bookhaven-lab-state';
export const RECOVERY_KEY='bookhaven-lab-state-recovery-v1';
const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export function createShelfStorage(storage){
 const raw=storage.getItem(SHELF_KEY);
 let expectedRaw=raw;
 let initial={},damaged=false;
 if(raw!==null){
  try{
   const candidate=JSON.parse(raw);
   if(!isObject(candidate)||('books' in candidate&&(!Array.isArray(candidate.books)||candidate.books.some(book=>!isObject(book)))))throw Error('Invalid shelf record');
   initial=candidate;
  }catch{damaged=true;}
 }
 let revision=Number.isSafeInteger(initial.mutationRevision)&&initial.mutationRevision>=0?initial.mutationRevision:0;
 function assertCurrent(){
  if(storage.getItem(SHELF_KEY)!==expectedRaw)throw Error('La biblioteca cambió en otra instancia. Vuelve a abrir BookHaven.');
 }
 function prepare(state){
  assertCurrent();
  if(revision>=Number.MAX_SAFE_INTEGER)throw Error('Revisión de biblioteca agotada.');
  const next={...state,mutationRevision:revision+1};
  return {beforeRaw:expectedRaw,raw:JSON.stringify(next),state:next};
 }
 function commit(plan){
  assertCurrent();
  if(plan.beforeRaw!==expectedRaw||plan.raw!==JSON.stringify(plan.state))throw Error('Proyección obsoleta.');
  if(damaged){
   const previous=storage.getItem(RECOVERY_KEY);
   if(previous!==null&&previous!==raw)throw Error('Existe una biblioteca dañada pendiente de recuperación.');
   if(previous===null)storage.setItem(RECOVERY_KEY,raw);
  }
  storage.setItem(SHELF_KEY,plan.raw);
  expectedRaw=plan.raw;revision=plan.state.mutationRevision;damaged=false;
  return plan.state;
 }
 const repository={initial,damaged,assertCurrent,prepare,commit,save:state=>commit(prepare(state))};
 // Commit the complete versioned shelf before exposing new identities. On quota
 // failure old metadata and reader stores remain untouched, retry is safe.
 repository.migrateIdentities=()=>{
  if(damaged)return initial;
  const next=planIdentityMigration(initial);
  if(next!==initial){initial=repository.save(next);repository.initial=initial;}
  return initial;
 };
 return repository;
}
/** Stage metadata/progress by cloning maps. Existing state remains unchanged
 * on a failed commit (including restored progress for removed books). */
export function planImportCommit(state,record,source){
 const {books,bookIndex,page,removedProgress}=state;
 const positions={...state.positions,[bookIndex]:page},pdfPositions={...state.pdfPositions},bookmarks={...state.bookmarks};
 const keys=[record.contentHash,source?.id,source?.legacyId].filter(Boolean);
 const matches=keys.filter(k=>Object.hasOwn(removedProgress,k)).map(k=>removedProgress[k]).filter(Boolean);
 const identities=new Set(matches.flatMap(value=>value.ambiguous?value.identities:[value.identity]));
 const previous=identities.size===1&&!matches.some(value=>value.ambiguous)?matches[0]:null;
 const restored=newBookIdentity(record,previous);
 Object.assign(record,restored,{incarnation:crypto.randomUUID()});
 if(books.some(b=>b.entryId===record.entryId)){throw Error('Identidad de ejemplar duplicada.');}
 if(previous){
  record.progressIdentity=previous.identity;
  if(record.pdfKey&&previous.pdfPage!=null)pdfPositions[record.pdfKey]=previous.pdfPage;
  positions[books.length]=previous.page||0;
  if(previous.bookmark!=null)bookmarks[books.length]=previous.bookmark;
  if(Array.isArray(previous.collectionPathOverride))record.collectionPathOverride=previous.collectionPathOverride;
 }
 return {books:[...books,record],bookIndex,page,positions,pdfPositions,bookmarks};
}
