// @ts-check
/** @typedef {{id:string,title:string}} Segment */
/** @typedef {{id:string,path?:Segment[],[key:string]:any}} Book */
/** @typedef {{type:string,path:string[],crumbs:string[]}} Destination */
/** @param {Book[]} selected @param {(book:Book)=>string} typeOf @returns {Destination|null} */
function collectionTarget(selected,typeOf){
 const path=selected[0].path||[],ids=JSON.stringify(path.map(p=>p.id));
 if(!path.length||!selected.every(book=>JSON.stringify((book.path||[]).map(p=>p.id))===ids))return null;
 const type=typeOf(selected[0]);
 return {type:selected.every(book=>typeOf(book)===type)?type:'Todos',path:path.map(p=>p.id),crumbs:path.map(p=>p.title)};
}
/** A Drive selection command is independent of DOM.
 * @param {{canDownload:(book:Book)=>boolean,isLocal:(book:Book)=>boolean,typeOf:(book:Book)=>string,
 * mergeSelection:(selected:Book[])=>void,navigate:(target:Destination)=>void,
 * startDownload:(books:Book[],options:any)=>boolean,errorMessage:()=>string,
 * recordPending:(ids:string[])=>void}} dependencies
 */
export function createDownloadSelection({canDownload,isLocal,typeOf,mergeSelection,navigate,startDownload,errorMessage,recordPending}){
 /** @param {Book[]} selected @param {{wifiOnly?:boolean,allowMobile?:boolean}} options */
 function confirm(selected,options){
  if(!selected.length)return false;
  const eligible=selected.filter(book=>canDownload(book)&&!isLocal(book));
  if(!eligible.length)throw Error('No hay libros nuevos seleccionados.');
  mergeSelection(selected);
  const target=collectionTarget(selected,typeOf);
  if(target)navigate(target);
  if(!startDownload(eligible,options))throw Error(errorMessage()||'No se inició la descarga. Revisa conexión y espacio.');
  recordPending(eligible.map(book=>book.id));
  return true;
 }
 return {confirm};
}
