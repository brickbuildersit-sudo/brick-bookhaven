// @ts-check
/** @typedef {Record<string, any> & {title:string,format?:string,coverFront?:string,coverBack?:string}} Book */
/** @typedef {Record<string, any> & {books:Book[],bookIndex:number,page:number,positions:Record<string,number>,pdfPositions:Record<string,number>,bookmarks:Record<string,number>,removedProgress:Record<string,any>}} Shelf */
/**
 * @typedef {{
 * persist:(state:Shelf,token?:any,mutation?:any)=>void|Promise<void>,
 * runMutation?:(action:(token:any)=>any)=>Promise<any>,
 * prepareRemoval?:(book:Book,token:any)=>any,
 * prepareCover?:(book:Book,field:string,token:any)=>any,
 * recordCover?:(ticket:any,book:Book,token:any)=>any,
 * commitCover?:(ticket:any,token:any)=>boolean|Promise<boolean>,
 * blockWrites?:(reason:Error)=>void,
 * stageImport:(state:Shelf,record:Book,source?:any)=>Partial<Shelf>,
 * stageRemoval:(state:Shelf,book:Book,identity:string,demo:Book)=>Partial<Shelf>,
 * collectRemoved:(book:Book,remaining:Book[],token?:any,ticket?:any)=>boolean|Promise<boolean>
 * }} Repository
 */
/** @typedef {{storeCover:(file:Blob,key?:string)=>Promise<{key:string,color:string}>,forgetCover:(key:string)=>Promise<unknown>}} Media */
/** Domain orchestration independent of elements, alerts and rendering.
 * @param {{repository:Repository,getState:()=>Shelf,applyState:(next:Shelf)=>void,identity:(book:Book)=>string,demo:Book,media:Media,onChanged?:()=>void|Promise<void>}} dependencies
 */
export function createLibraryUseCases({repository,getState,applyState,identity,demo,media,onChanged=()=>{}}) {
  /** @param {(token:any)=>any} action */
  const mutate=action=>repository.runMutation?repository.runMutation(action):action(undefined);
  /** @returns {Shelf} */
  function snapshot() {
    const state=getState();
    return {...state,positions:{...state.positions,[state.bookIndex]:state.page}};
  }
  /** @param {Shelf} state @param {string} message @param {any} [token] @param {any} [mutation] */
  async function persist(state,message,token,mutation) {
    try{await repository.persist(state,token,mutation);}
    catch{throw Error(message);}
  }
  /** @param {()=>void|Promise<void>} publish */
  async function presentCommitted(publish){
    try{await publish();return {committed:true};}
    catch(error){
      const failure=new Error('Los cambios se guardaron. Vuelve a abrir BookHaven para recargar la biblioteca.',{cause:error});
      repository.blockWrites?.(failure);
      return {committed:true,presentationError:failure};
    }
  }
  /** @param {Book} record @param {any} [source] @param {any} [token] @param {()=>void|Promise<void>} [afterCommit] @param {any} [ticket] */
  async function commitImport(record,source,token,afterCommit=()=>{},ticket) {
    const state=snapshot();
    const next={...state,...repository.stageImport(state,record,source)};
    await persist(next,'No hay espacio local suficiente para guardar este libro.',token,ticket?{ticket,target:{entryId:record.entryId,incarnation:record.incarnation,retain:!!record.warnings?.length}}:undefined);
    return presentCommitted(async()=>{await afterCommit();applyState(next);});
  }
  /** @param {Book} book */
  async function remove(book) {
    return mutate(async token=>{
      const state=snapshot();
      const next={...state,...repository.stageRemoval(state,book,identity(book),demo)};
      const ticket=await repository.prepareRemoval?.(book,token);
      await persist(next,'No se pudo actualizar el librero. No se borró el libro.',token,ticket?{ticket,target:{entryId:book.entryId,incarnation:book.incarnation}}:undefined);
      let collected=false;
      const receipt=await presentCommitted(async()=>{if(ticket)collected=await repository.collectRemoved(book,next.books,token,ticket);applyState(next);});
      if(receipt.presentationError)throw receipt.presentationError;
      await onChanged();
      return ticket?collected:repository.collectRemoved(book,next.books,token,ticket);
    });
  }
  /** Persist a replacement record, then update the same live object only after
   * successful storage, preserving the renderer's object identity.
   * @param {Book} book @param {Partial<Book>} patch @param {string} message @param {any} [token] @param {()=>void|Promise<void>} [afterCommit] @param {any} [ticket]
   */
  async function updateBook(book,patch,message,token,afterCommit=()=>{},ticket) {
    const state=snapshot();
    if(!state.books.includes(book))throw Error('Libro no disponible.');
    const next={...state,books:state.books.map(candidate=>candidate===book?{...book,...patch}:candidate)};
    await persist(next,message,token,ticket?{ticket,target:{entryId:book.entryId,incarnation:book.incarnation}}:undefined);
    const receipt=await presentCommitted(async()=>{await afterCommit();Object.assign(book,patch);applyState({...next,books:state.books});});
    if(receipt.presentationError)throw receipt.presentationError;
  }
  /** @param {Book} book @param {Array<{id:string,title:string}>} path */
  function move(book,path) {
    return mutate(token=>updateBook(book,{collectionPathOverride:path},'No se pudo guardar la colección.',token));
  }
  /** @param {Book} book @param {'front'|'back'} side @param {Blob} file */
  async function assignCover(book,side,file) {
    return mutate(async token=>{
      if(!['front','back'].includes(side))throw Error('Lado de cubierta inválido.');
      if(!getState().books.includes(book))throw Error('Libro no disponible.');
      const field=side==='front'?'coverFront':'coverBack';
      const ticket=await repository.prepareCover?.(book,field,token);
      const {key,color}=await media.storeCover(file,ticket?.keys[field]);
      const patch={[field]:key,[field+'Kind']:'assigned',[field+'Color']:color};
      if(ticket)await repository.recordCover?.(ticket,{...book,...patch},token);
      await updateBook(book,patch,'No hay espacio local para guardar la cubierta.',token,async()=>{if(ticket)await repository.commitCover?.(ticket,token);},ticket);
      return patch;
    });
  }
  return {commitImport,remove,move,assignCover};
}
