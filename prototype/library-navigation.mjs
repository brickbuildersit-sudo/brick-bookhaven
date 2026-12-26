import {localShelfBooks,selectView} from './library-catalog-r49.mjs';
import {resolveLocalProjection} from './library-selectors.mjs';

// All navigation intent is owned here. Views receive snapshots, never mutable arrays.
export function createLibraryNavigation({getBooks,getCatalog}){
  let state={query:'',selection:null,type:'Todos',path:[],crumbs:[],sort:'number'};
  const update=patch=>{state={...state,...patch};};
  const snapshot=()=>Object.freeze({...state,path:Object.freeze([...state.path]),crumbs:Object.freeze([...state.crumbs])});
  const select=selection=>update({selection});
  const clearFilter=()=>update({query:'',selection:null});
  const setQuery=query=>update({query,selection:null});
  const reset=()=>update({query:'',type:'Todos',path:[],crumbs:[]});
  const setType=type=>update({type,path:[],crumbs:[],query:'',selection:null});
  const enter=group=>update({path:[...state.path,group.collectionId],crumbs:[...state.crumbs,group.title],selection:null});
  const back=()=>state.query?clearFilter():update({path:state.path.slice(0,-1),crumbs:state.crumbs.slice(0,-1),selection:null});
  const toggleSort=()=>update({sort:state.sort==='number'?'title':'number',selection:null});
  const navigate=target=>update({type:target.type,path:[...target.path],crumbs:[...target.crumbs],query:'',selection:null});
  const localBooks=()=>localShelfBooks(getBooks(),getCatalog());
  const currentView=()=>selectView(localBooks(),state);
  const resolve=book=>resolveLocalProjection(getBooks(),book);
  function importedItem(record,source,indexOfDrive){
    const books=getBooks();
    const index=source?indexOfDrive(source.id,source.legacyId):books.findIndex(b=>b===record||record.contentHash&&b.contentHash===record.contentHash);
    return localBooks().find(b=>b.index===index);
  }
  const view=Object.freeze({snapshot,select,clearFilter,setQuery,setType,enter,back,toggleSort,localBooks,currentView});
  return Object.freeze({...view,view,reset,navigate,resolve,importedItem});
}
