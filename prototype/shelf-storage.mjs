// Stable on-disk key and schema. Do not overwrite damaged data until backed up.
export const SHELF_KEY='bookhaven-lab-state';
export const RECOVERY_KEY='bookhaven-lab-state-recovery-v1';
const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
export function createShelfStorage(storage){
 const raw=storage.getItem(SHELF_KEY);
 let initial={},damaged=false;
 if(raw!==null){
  try{
   const candidate=JSON.parse(raw);
   if(!isObject(candidate)||('books' in candidate&&(!Array.isArray(candidate.books)||candidate.books.some(book=>!isObject(book)))))throw Error('Invalid shelf record');
   initial=candidate;
  }catch{damaged=true;}
 }
 return {initial,damaged,save(state){
  if(damaged){
   // A single known recovery key will never silently replace a different backup.
   const previous=storage.getItem(RECOVERY_KEY);
   if(previous!==null&&previous!==raw)throw Error('Existe una biblioteca dañada pendiente de recuperación.');
   if(previous===null)storage.setItem(RECOVERY_KEY,raw);
  }
  storage.setItem(SHELF_KEY,JSON.stringify(state));damaged=false;
 }};
}
/** Stage metadata/progress by cloning maps. Existing state remains unchanged
 * on a failed commit (including restored progress for removed books). */
export function planImportCommit(state,record,source){
 const {books,bookIndex,page,removedProgress}=state;
 const positions={...state.positions,[bookIndex]:page},pdfPositions={...state.pdfPositions},bookmarks={...state.bookmarks};
 const keys=[record.contentHash,source?.id,source?.legacyId].filter(Boolean);
 const previous=keys.map(k=>removedProgress[k]).find(Boolean);
 if(previous){
  record.progressIdentity=previous.identity;
  if(record.pdfKey&&previous.pdfPage!=null)pdfPositions[record.pdfKey]=previous.pdfPage;
  positions[books.length]=previous.page||0;
  if(previous.bookmark!=null)bookmarks[books.length]=previous.bookmark;
  if(Array.isArray(previous.collectionPathOverride))record.collectionPathOverride=previous.collectionPathOverride;
 }
 return {books:[...books,record],bookIndex,page,positions,pdfPositions,bookmarks};
}
