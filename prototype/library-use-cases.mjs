// @ts-check
/** @typedef {Record<string, any> & {title:string,format?:string,coverFront?:string,coverBack?:string}} Book */
/** @typedef {Record<string, any> & {books:Book[],bookIndex:number,page:number,positions:Record<string,number>,pdfPositions:Record<string,number>,bookmarks:Record<string,number>,removedProgress:Record<string,any>}} Shelf */
/**
 * @typedef {{
 * persist:(state:Shelf)=>void,
 * stageImport:(state:Shelf,record:Book,source?:any)=>Partial<Shelf>,
 * stageRemoval:(state:Shelf,book:Book,identity:string,demo:Book)=>Partial<Shelf>,
 * collectRemoved:(book:Book,remaining:Book[])=>Promise<boolean>
 * }} Repository
 */
/** @typedef {{storeCover:(file:Blob)=>Promise<{key:string,color:string}>,forgetCover:(key:string)=>Promise<unknown>}} Media */
/** Domain orchestration independent of elements, alerts and rendering.
 * @param {{repository:Repository,getState:()=>Shelf,applyState:(next:Shelf)=>void,identity:(book:Book)=>string,demo:Book,media:Media,onChanged?:()=>void|Promise<void>}} dependencies
 */
export function createLibraryUseCases({repository,getState,applyState,identity,demo,media,onChanged=()=>{}}) {
  /** @returns {Shelf} */
  function snapshot() {
    const state=getState();
    return {...state,positions:{...state.positions,[state.bookIndex]:state.page}};
  }
  /** @param {Shelf} state @param {string} message */
  function persist(state,message) {
    try{repository.persist(state);}
    catch{throw Error(message);}
  }
  /** @param {Book} record @param {any} [source] */
  function commitImport(record,source) {
    const state=snapshot();
    const next={...state,...repository.stageImport(state,record,source)};
    persist(next,'No hay espacio local suficiente para guardar este libro.');
    applyState(next);
  }
  /** @param {Book} book */
  async function remove(book) {
    const state=snapshot();
    const next={...state,...repository.stageRemoval(state,book,identity(book),demo)};
    persist(next,'No se pudo actualizar el librero. No se borró el libro.');
    applyState(next);
    await onChanged();
    return repository.collectRemoved(book,next.books);
  }
  /** Persist a replacement record, then update the same live object only after
   * successful storage, preserving the renderer's object identity.
   * @param {Book} book @param {Partial<Book>} patch @param {string} message
   */
  function updateBook(book,patch,message) {
    const state=snapshot();
    if(!state.books.includes(book))throw Error('Libro no disponible.');
    const next={...state,books:state.books.map(candidate=>candidate===book?{...book,...patch}:candidate)};
    persist(next,message);
    Object.assign(book,patch);
    applyState({...next,books:state.books});
  }
  /** @param {Book} book @param {Array<{id:string,title:string}>} path */
  function move(book,path) {
    updateBook(book,{collectionPathOverride:path},'No se pudo guardar la colección.');
  }
  /** @param {Book} book @param {'front'|'back'} side @param {Blob} file */
  async function assignCover(book,side,file) {
    if(!['front','back'].includes(side))throw Error('Lado de cubierta inválido.');
    if(!getState().books.includes(book))throw Error('Libro no disponible.');
    const {key,color}=await media.storeCover(file);
    const field=side==='front'?'coverFront':'coverBack';
    const previous=book[field];
    const patch={[field]:key,[field+'Kind']:'assigned',[field+'Color']:color};
    try{updateBook(book,patch,'No hay espacio local para guardar la cubierta.');}
    catch(error){await media.forgetCover(key).catch(()=>{});throw error;}
    if(previous&&previous!==key&&!getState().books.some(candidate=>candidate.coverFront===previous||candidate.coverBack===previous)){
      await media.forgetCover(previous).catch(()=>{});
    }
    return patch;
  }
  return {commitImport,remove,move,assignCover};
}
