import {formatDescriptor} from './book-formats.mjs';
// R49 metadata-only library. No media, credentials, or provider paths are stored.
export const CATALOG_KEY='bookhaven-library-catalog-r49';
export const PENDING_DRIVE_KEY='bookhaven-library-download-pending-r49';
// Clear only cached remote metadata and queued source IDs, never local library records.
export function clearRemoteLibraryCache(storage){
 let failed=false;for(const key of [CATALOG_KEY,PENDING_DRIVE_KEY])try{storage.removeItem(key);}catch{failed=true;}
 return !failed;
}
export const MAX_ENTRIES=5000;
export const types=['Todos','Libros','Cómics','Manuales'];
export const safeText=(value,max=160)=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,max):'';
export const opaque=(v,max=512)=>typeof v==='string'&&v.length>0&&v.length<=max&&/^[A-Za-z0-9_-]+$/.test(v);
export const titleOrder=new Intl.Collator('es',{numeric:true,sensitivity:'base'});
export function numberOf(b){
 // Numbered collection filenames carry the reading order before the series issue.
 const prefixNumber=safeText(b.title).match(/^\s*(\d{1,6})[.)]\s+/);
 if(prefixNumber)return Number(prefixNumber[1]);
 const explicit=b.metadata?.number??b.metadata?.volume;
 if(explicit!=null&&/^\d+(?:\.\d+)?$/.test(String(explicit)))return Number(explicit);
 const title=safeText(b.title).replace(/\.(pdf|epub|cbz|cbr|txt)$/i,'');
 const m=title.match(/(?:#|n[º°o.]\s*|(?:vol|tomo|issue|cap)\.?\s+)(\d{1,6})(?!\d)/i)||title.match(/(?:^|[\s_-])(\d{1,6})$/);
 return m?Number(m[1]):null;
}
export function typeOf(b){
 const context=[...(b.path||[]).map(p=>p.title),b.metadata?.series,b.theme,b.title].filter(Boolean).join(' ');
 if(/^(cbz|cbr)$/i.test(b.format||'')||b.comicKey||/\b(c[oó]mics?|manga|historietas?)\b/i.test(context))return 'Cómics';
 if(/\b(manual(?:es)?|inform[aá]tica|t[eé]cnica|documentaci[oó]n|manuals?)\b/i.test(context))return 'Manuales';
 return 'Libros';
}
function validRemoteHeader(id,title,format,size,modifiedTime){
 return opaque(id)&&Boolean(title)&&Boolean(formatDescriptor(format))&&Number.isSafeInteger(size)&&size>=0&&Boolean(modifiedTime);
}
export function normalizeRemote(raw,path=[]){
 const id=raw?.id,title=safeText(raw?.title),format=safeText(raw?.format,10).toLowerCase();
 const size=Number(raw?.size),modifiedTime=safeText(raw?.modifiedTime,100);
 if(!validRemoteHeader(id,title,format,size,modifiedTime))return null;
 return {id,title,format,size,modifiedTime,theme:safeText(raw.theme,80),importable:raw.importable!==false,...(format==='pdf'&&/^[a-f0-9]{40}$/.test(raw.legacyId||'')?{legacyId:raw.legacyId}:{}),path:path.filter(p=>opaque(p.id)&&safeText(p.title)).map(p=>({id:p.id,title:safeText(p.title)}))};
}
export function readCatalog(storage){
 try{const data=JSON.parse(storage.getItem(CATALOG_KEY)||'[]');if(!Array.isArray(data))return [];
 const map=new Map();for(const raw of data.slice(0,MAX_ENTRIES)){const b=normalizeRemote(raw,raw.path||[]);if(b)map.set(b.id,b);}for(const b of map.values())if(b.legacyId&&map.get(b.legacyId)?.modifiedTime==='legacy-v1')map.delete(b.legacyId);return [...map.values()];}catch{return [];}
}
export function mergeCatalog(storage,existing,selected){
 const map=new Map(existing.map(b=>[b.id,b]));
 for(const raw of selected){const b=normalizeRemote(raw,raw.path||[]);if(b){if(b.legacyId&&map.get(b.legacyId)?.modifiedTime==='legacy-v1')map.delete(b.legacyId);if(b.modifiedTime==='legacy-v1'&&[...map.values()].some(v=>v.legacyId===b.id))continue;map.set(b.id,b);}}
 if(map.size>MAX_ENTRIES)throw Error('El catálogo local alcanzó el límite de '+MAX_ENTRIES+' metadatos.');
 const next=[...map.values()];storage.setItem(CATALOG_KEY,JSON.stringify(next));return next;
}
function pathForBook(book,cloud){
 return book.collectionPathOverride??cloud?.path??book.collectionPath??(book.metadata?.series?[{id:'series:'+String(book.metadata.series),title:String(book.metadata.series)}]:[]);
}
function remoteById(remote){
 const byId=new Map(remote.map(b=>[b.id,b]));
 // Stable V2 aliases identify the same PDF as the former HMAC ID. Metadata
 // only: do not mutate the local file key, bookIndex, bookmarks or progress.
 for(const b of remote)if(b.legacyId)byId.set(b.legacyId,b);return byId;
}
const driveAliases=book=>[book.driveId,...(book.driveIds||[])].filter(Boolean);
const matchedCloud=(ids,byId)=>ids.map(id=>byId.get(id)).find(Boolean);
// The same effective path consumed by the frozen library view, local books only.
export function localCollectionPaths(local,remote){
 const byId=remoteById(remote);return local.map(book=>pathForBook(book,matchedCloud(driveAliases(book),byId)));
}
export function uniteBooks(local,remote){
 const byId=remoteById(remote),claimed=new Set();
 const union=local.map((book,index)=>{
 const ids=driveAliases(book);
 for(const id of ids){claimed.add(id);const match=byId.get(id);if(match)claimed.add(match.id);}
 const cloud=matchedCloud(ids,byId);
 const path=pathForBook(book,cloud);
 return {...book,index,id:book.entryId?'entry:'+book.entryId:book.pdfKey||book.comicKey||book.driveId||'local:'+index,demo:!book.format,path,remoteId:cloud?.id??book.driveId,availability:'local',type:typeOf({...book,path,theme:cloud?.theme})};
 });
 for(const b of remote){if(claimed.has(b.id)||b.modifiedTime==='legacy-v1'&&byId.get(b.id)?.id!==b.id)continue;union.push({...b,remoteId:b.id,id:'cloud:'+b.id,availability:'cloud',type:typeOf(b)});}
 return union;
}
const localGroup={id:'@ungrouped',title:'Sin colección'};
function prefix(path,ids){return ids.every((id,i)=>path[i]?.id===id);}
function matchLibraryEntries(items,type,q){
 return items.filter(b=>(type==='Todos'||b.type===type)&&(!q||[b.title,b.metadata?.author,b.metadata?.series,...(b.path||[]).map(t=>t.title)].some(v=>String(v||'').toLocaleLowerCase('es').includes(q))));
}
function groupedLevel(entries,path,q,groupable){
 const groups=new Map(),leaves=[];
 for(const b of entries){
  const next=b.path?.[path.length];
  if(next&&!q&&(next.id!=='@ungrouped'||(!path.length&&groupable))){
   let group=groups.get(next.id);
   if(!group){group={id:'group:'+next.id,title:next.title,collection:true,collectionId:next.id,items:[],count:0,availability:'mixed'};groups.set(next.id,group);}
   group.items.push(b);group.count++;
  }else leaves.push(b);
 }
 return {groups,leaves};
}
function collectionResponse(groups,leaves,count){
 if(leaves.length)groups.set('@files',{id:'group:@files',title:'Ejemplares',collection:true,collectionId:'@files',items:leaves,count:leaves.length,availability:'mixed'});
 return {kind:'collections',entries:[...groups.values()].sort((a,b)=>a.title==='Ejemplares'?1:b.title==='Ejemplares'?-1:titleOrder.compare(a.title,b.title)),count};
}
export function libraryView(items,{type='Todos',path=[],query='',sort='number'}={}){
 const q=query.trim().toLocaleLowerCase('es');
 let entries=matchLibraryEntries(items,type,q);
 if(q)path=[];
 const groupable=entries.some(b=>b.path?.length);
 // Preserve old independent local books when no collection exists.
 if(groupable||path.length)entries=entries.map(b=>({...b,path:b.path?.length?b.path:[localGroup]}));
 entries=entries.filter(b=>prefix(b.path||[],path));
 const {groups,leaves}=groupedLevel(entries,path,q,groupable);
 if(groups.size)return collectionResponse(groups,leaves,entries.length);
 // Unclassified root books keep insertion order and stable reader anchors.
 if(!groupable&&!path.length&&!q&&type!=='Cómics')return {kind:'issues',entries:leaves,count:leaves.length};
 return {kind:'issues',entries:leaves.sort(issueComparator(sort)),count:leaves.length};
}
function issueComparator(sort){
 return (a,b)=>sort==='title'?titleOrder.compare(a.title,b.title):((numberOf(a)??Infinity)-(numberOf(b)??Infinity)||titleOrder.compare(a.title,b.title));
}
export function selectView(items,options){
 if(options.path?.at(-1)==='@files'){
 const parent=options.path.slice(0,-1);const data=items.filter(b=>prefix(b.path||[],parent)&&(b.path||[]).length===parent.length);
 return {kind:'issues',entries:data.filter(b=>options.type==='Todos'||b.type===options.type).sort(issueComparator(options.sort)),count:data.length};
 }
 return libraryView(items,options);
}
export function selectedBytes(items){return items.reduce((s,x)=>s+(Number.isSafeInteger(x.size)?x.size:0),0);}
export function bytesLabel(n){if(n<1024)return n+' B';if(n<1024**2)return (n/1024).toLocaleString('es',{maximumFractionDigits:1})+' KiB';if(n<1024**3)return (n/1024**2).toLocaleString('es',{maximumFractionDigits:1})+' MiB';return (n/1024**3).toLocaleString('es',{maximumFractionDigits:1})+' GiB';}

// A successful catalog refresh may enrich records already known to the user.
// Never add a new/unselected cloud entry and never write local reader records.
export function knownCatalogUpdates(local,stored,scanned){
 const known=new Set(stored.flatMap(b=>[b.id,b.legacyId]).filter(Boolean));
 for(const b of local){if(b.driveId)known.add(b.driveId);if(Array.isArray(b.driveIds))for(const id of b.driveIds)known.add(id);}
 return scanned.filter(b=>known.has(b.id)||b.legacyId&&known.has(b.legacyId));
}

// Physical cabinet is a projection of committed media, never cached Drive metadata.
export function localShelfBooks(local,remote){return uniteBooks(local,remote).filter(b=>b.availability==='local');}
export function collectionPaths(items){const map=new Map();for(const b of items){const path=b.path||[];for(let i=1;i<=path.length;i++){const p=path.slice(0,i);if(p.every(v=>v.id&&v.title)&&!p.some(v=>v.id.startsWith('@')))map.set(JSON.stringify(p.map(v=>v.id)),p);}}return [...map.values()].sort((a,b)=>titleOrder.compare(a.map(v=>v.title).join(' / '),b.map(v=>v.title).join(' / ')));}
export function catalogSnapshot(storage,entries){const next=entries.map(b=>normalizeRemote(b,b.path||[])).filter(Boolean).slice(0,MAX_ENTRIES);storage.setItem(CATALOG_KEY,JSON.stringify(next));return next;}
