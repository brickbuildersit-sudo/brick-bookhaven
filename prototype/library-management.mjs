// @ts-check
/** @typedef {Record<string,any>} Projection */
/** @param {{resolve:(book:Projection)=>Projection|null,useCases:{move:(book:any,path:any)=>void|Promise<void>,remove:(book:any)=>Promise<boolean>,assignCover:(book:any,side:'front'|'back',file:Blob)=>Promise<Record<string,any>>},busy:()=>boolean,read:(book:Projection)=>unknown,onCoverChanged:()=>void}} ports */
export function createLibraryManagement({resolve,useCases,busy,read,onCoverChanged}){
 /** @param {Projection} book */
 function target(book){
  const actual=resolve(book);
  if(!actual?.format)throw Error('Libro no disponible.');
  return actual;
 }
 /** @param {Projection} book */
 function removalDescription(book){
  if(busy())return null;
  const actual=resolve(book);
  if(!actual?.format)return null;
  const fromDrive=!!(actual.driveId||actual.driveIds?.length);
  return actual.title+'. '+(fromDrive?'Se eliminará la copia descargada; el archivo en Drive queda intacto.':'Se eliminará la copia de BookHaven. El archivo original no se modifica.')+' Se conserva el progreso cuando se reconoce el libro al reimportarlo.';
 }
 /** @param {Projection} book @param {Array<{title:string,id:string}>} path */
 async function move(book,path){
  if(busy())throw Error('Hay una importación en curso.');
  await useCases.move(target(book),path);
  return 'Libro movido a '+(path.map(p=>p.title).join(' / ')||'Sin colección')+'.';
 }
 /** @param {Projection} book */
 async function remove(book){
  if(busy())throw Error('Hay una importación en curso.');
  const complete=await useCases.remove(target(book));
  return complete?'Libro retirado del librero.':'Libro retirado; queda una limpieza de archivos locales pendiente.';
 }
 /** @param {Projection} book @param {'front'|'back'} side @param {Blob} file */
 async function assignCover(book,side,file){
  const actual=resolve(book);
  if(!actual)throw Error('Libro no disponible.');
  const patch=await useCases.assignCover(actual,side,file);
  onCoverChanged();return patch;
 }
 /** @param {Projection} book */
 const canOrganize=book=>!busy()&&!!resolve(book)?.format;
 return Object.freeze({read,canOrganize,removalDescription,move,remove,assignCover});
}
