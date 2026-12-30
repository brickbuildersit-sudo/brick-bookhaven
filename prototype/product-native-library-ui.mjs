/** Presentation adapter for the actual native catalog. Native receipts are the sole
 * mutation authority; a changed shelf is projected only after the typed ACK. */
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function coverRole(book,side,file){
 if(file!==undefined||!['front','back'].includes(side)||!book?.entryId||!book.incarnation)throw Error('Cubierta nativa inválida.');
 return side==='front'?'coverFront':'coverBack';
}
function validCoverSelection(candidate,current,before){
 if(!candidate||Object.keys(candidate).length!==2||!uuid.test(candidate.receipt||'')||!Number.isSafeInteger(candidate.generation)||candidate.generation<1||current!==before)throw Error('Selección de cubierta no confirmada.');
}
function confirmedCoverPatch(books,book,role,previous){
 const updated=books.find(row=>row.entryId===book.entryId&&row.incarnation===book.incarnation);
 if(!updated||updated[role]===previous||!uuid.test(updated[role]||'')||updated[role+'Kind']!=='assigned'||!/^#[0-9a-f]{6}$/i.test(updated[role+'Color']||''))throw Error('Cubierta nativa no confirmada.');
 return Object.fromEntries([role,role+'Kind',role+'Color'].map(key=>[key,updated[key]]));
}
export function createNativeLibraryUi({repository,replaceBooks,changed,notify=()=>{}}){
 const project=async()=>{const next=repository.initial.books;replaceBooks(next);await changed();return next;};
 async function importReceipt(origin,receipt,generation){
  const reply=await repository.importNativeReceipt(origin,receipt,generation);
  if(reply?.duplicate===true){
   const book=repository.initial.books.find(row=>row.entryId===reply.book?.id&&row.incarnation===reply.book?.incarnation);
   if(!book)throw Error('No se confirmó el ejemplar existente.');return {...book,duplicate:true};
  }
  const next=await project();
  const book=next.find(row=>row.entryId===reply?.book?.id);if(!book)throw Error('No se confirmó el libro nativo.');
  if(reply.embeddedCover?.status==='UNAVAILABLE'||reply.originalCbrCover?.status==='UNAVAILABLE')try{notify('Se conservó el libro y su lectura, pero no se pudo confirmar la portada integrada.');}catch{/* A warning cannot invalidate a confirmed source receipt. */}
  return book;
 }
 async function assignCover(book,side,file){
  const role=coverRole(book,side,file),before=repository.revision,previous=book[role];
  const candidate=await repository.pickCover(book,role);
  if(candidate?.cancelled===true&&Object.keys(candidate).length===1)return null;
  validCoverSelection(candidate,repository.revision,before);
  await repository.assignCover(book,role,candidate.receipt,candidate.generation);
  const patch=confirmedCoverPatch(repository.initial.books,book,role,previous);
  await project();return patch;
 }
 const useCases={move:async(book,path)=>{await repository.moveBook(book,path);await project();},remove:async book=>{await repository.removeBook(book);await project();return false;},
  assignCover};
 return Object.freeze({importReceipt,assignCover,useCases});
}
