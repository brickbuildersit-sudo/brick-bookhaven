// @ts-check
import {createDownloadSelection} from './library-download-use-case.mjs';
/** @typedef {{id:string,path?:Array<{id:string,title:string}>,[key:string]:any}} CatalogBook */
/** @typedef {{busy?:boolean,connected?:boolean,catalogStatus?:string,phase?:string,message?:string,networkPaused?:boolean,wifiOnly?:boolean,remaining?:number,pendingBytes?:number,total?:number,done?:number,paused?:boolean,pauseRequested?:boolean,cancelRequested?:boolean,[key:string]:any}} ImportState */
/** @typedef {{getCatalog:()=>CatalogBook[],getFolders:()=>any[],canDownload:(book:CatalogBook)=>boolean,constraints:()=>{network:string,[key:string]:any},refreshConstraints?:()=>Promise<{network:string,[key:string]:any}>,download:(books:CatalogBook[],options:any)=>boolean,startSync:()=>unknown,pause?:()=>unknown,cancel:()=>unknown,resume:(options?:{allowMobile:boolean})=>unknown}} DrivePort */
/** @typedef {{getState:()=>ImportState,start:(files:File[])=>unknown,pause:()=>unknown,resume:()=>unknown,cancel:()=>unknown}} LocalPort */
/** @typedef {{snapshot:()=>{query:string},currentView:()=>{entries:CatalogBook[]},navigate:(target:{type:string,path:string[],crumbs:string[]})=>void,importedItem:(record:any,source:any,index:(id:string,legacyId?:string)=>number)=>CatalogBook|undefined}} NavigationPort */
/** Library import policy and transport orchestration. UI only receives commands and read models.
 * @param {{drive:DrivePort,getDriveState:()=>ImportState,local:LocalPort,driveIndex:(id:string,legacyId?:string)=>number,getCatalog:()=>CatalogBook[],mergeSelection:(books:CatalogBook[])=>void,getPending:()=>string[],recordPending:(ids:string[])=>void,typeOf:(book:CatalogBook)=>string,navigation:NavigationPort,getSource:()=>string,setSource:(source:string)=>void}} ports
 */
export function createLibraryImportWorkflow({drive,getDriveState,local,driveIndex,getCatalog,mergeSelection,getPending,recordPending,typeOf,navigation,getSource,setSource}){
 const busy=()=>!!(local.getState().busy||getDriveState().busy);
 const connected=()=>!!getDriveState().connected;
 const state=()=>{
  const l=local.getState(),d=getDriveState();
  if(l.busy)return {...l,source:'local'};
  if(d.busy)return {...d,source:'drive'};
  return getSource()==='local'?{...l,source:'local'}:{...d,source:'drive'};
 };
 const ready=()=>['complete','legacy'].includes(getDriveState().catalogStatus||'');
 /** @param {CatalogBook} book */
 const canDownload=book=>drive.canDownload(book);
 const liveCatalog=()=>drive.getCatalog();
 const mergedCatalog=()=>{
  const d=getDriveState();
  if(d.connected&&!d.busy&&ready())return liveCatalog();
  const map=new Map(getCatalog().map(b=>[b.id,b]));
  for(const b of liveCatalog())map.set(b.id,b);
  return [...map.values()];
 };
 /** @param {string} id */
 const alreadyLocal=id=>{
  const book=liveCatalog().find(b=>b.id===id)||getCatalog().find(b=>b.id===id);
  return driveIndex(id,book?.legacyId)>=0;
 };
 /** @param {boolean} forceRefresh @param {()=>void} onNavigate */
 function prepareDrive(forceRefresh,onNavigate){
  if(busy())return null;
  setSource('drive');
  const refresh=forceRefresh||!connected()||!ready();
  const selection=createDownloadSelection({
   canDownload:book=>drive.canDownload(book),isLocal:book=>driveIndex(book.id,book.legacyId)>=0,typeOf,
   mergeSelection,navigate:target=>{navigation.navigate(target);onNavigate();},
   startDownload:(eligible,options)=>drive.download(eligible,options),
   errorMessage:()=>getDriveState().message||'',recordPending
  });
  return Object.freeze({
   dialog:{getCatalog:mergedCatalog,getFolders:()=>drive.getFolders(),getState:getDriveState,alreadyLocal,canDownload,
    getLiveIds:()=>new Set(liveCatalog().map(b=>b.id)),getConstraints:()=>drive.constraints(),refreshConstraints:drive.refreshConstraints?()=>drive.refreshConstraints?.():undefined,getPending,onConfirm:selection.confirm,
    onCancel:()=>drive.cancel(),onRetry:()=>{if(!busy())drive.startSync();}},
   start:()=>{if(refresh)drive.startSync();},
   close:()=>{if(['connecting','refreshing'].includes(getDriveState().phase||''))drive.cancel();}
  });
 }
 function resumeDrive(){
  const d=getDriveState(),gate=drive.constraints();
  if(drive.refreshConstraints&&gate.network==='unknown')return {kind:'message',message:'No se confirmó una red autorizada.'};
  if(d.networkPaused&&gate.network!=='wifi'){
   if(gate.network==='offline')return {kind:'message',message:'Sin conexión.'};
   if(d.wifiOnly)return {kind:'message',message:'Conéctate a Wi-Fi para continuar.'};
   return {kind:'mobile',count:d.remaining,bytes:d.pendingBytes,resume:()=>drive.resume({allowMobile:true})};
  }
  drive.resume();return {kind:'done'};
 }
 /** @param {'local'|'drive'} source @param {'resume'|'pause'|'cancel'} id */
 function command(source,id){
  if(source==='local'){local[id]();return {kind:'done'};}
  if(id==='resume')return drive.refreshConstraints?drive.refreshConstraints().then(resumeDrive):resumeDrive();
  drive[id]?.();return {kind:'done'};
 }
 function placeholders(){
  const s=state(),query=navigation.snapshot().query;
  return {importing:!!s.busy&&!s.paused&&!s.pauseRequested&&!s.cancelRequested&&!query,
   pendingCount:query?0:Math.max(0,(s.total||0)-(s.done||0))};
 }
 /** @param {any} record @param {any} source @param {string|null|undefined} selectedId */
 function arrival(record,source,selectedId){
  if(!record||record.duplicate)return null;
  const item=navigation.importedItem(record,source,driveIndex);
  if(!item)return null;
  if(navigation.currentView().entries.some(b=>b.id===item.id)||selectedId)return {id:item.id,navigated:false};
  navigation.navigate({type:item.type,path:(item.path||[]).map(p=>p.id),crumbs:(item.path||[]).map(p=>p.title)});
  return {id:item.id,navigated:true};
 }
 return Object.freeze({busy,connected,state,driveState:getDriveState,prepareDrive,command,placeholders,arrival,
  startLocal:local.start});
}
