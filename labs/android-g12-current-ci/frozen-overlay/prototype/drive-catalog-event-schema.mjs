// Proposed native event contract for all Drive event families, even while transfer RPC migrates separately.
const keys=(v,required,optional=[])=>v&&typeof v==='object'&&!Array.isArray(v)&&required.every(k=>Object.hasOwn(v,k))&&Object.keys(v).every(k=>required.includes(k)||optional.includes(k));
const text=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\p{Cc}\p{Cf}]/u.test(v);
const title=(v,n)=>text(v,n)&&v.trim().length>0;
const id=(v,n=512)=>typeof v==='string'&&v.length>0&&v.length<=n&&/^[A-Za-z0-9_-]+$/.test(v);
const emptyOrId=(v,n=512)=>v===''||id(v,n);
const v1=v=>typeof v==='string'&&/^[a-z0-9][a-z0-9-]{0,47}$/.test(v);
const integer=(v,limit=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=0&&v<=limit;
const fmt=v=>['pdf','epub','cbz','cbr','txt'].includes(v);
const token=v=>typeof v==='string'&&/^\/__native_drive\/[a-f0-9]{32}$/.test(v);
const range=v=>typeof v==='string'&&/^\/__native_drive_range\/[a-f0-9]{32}$/.test(v);
const folder=x=>keys(x,['id','title'])&&id(x.id)&&title(x.title,160);
const book=x=>keys(x,['id','title','format','modifiedTime','size','theme','importable'],['legacyId'])&&id(x.id)&&title(x.title,160)&&fmt(x.format)&&typeof x.modifiedTime==='string'&&/^[A-Za-z0-9_.:-]{1,80}$/.test(x.modifiedTime)&&integer(x.size)&&x.size>0&&text(x.theme,80)&&typeof x.importable==='boolean'&&(!Object.hasOwn(x,'legacyId')||x.format==='pdf'&&typeof x.legacyId==='string'&&/^[a-f0-9]{40}$/.test(x.legacyId));
const oldBook=x=>keys(x,['id','title','theme'])&&v1(x.id)&&title(x.title,160)&&text(x.theme,80);
const base=['state','message','generation'];
const validCatalogV2=d=>keys(d,[...base,'folder','cursor','folders','books','nextCursor'])&&emptyOrId(d.folder)&&emptyOrId(d.cursor,4096)&&Array.isArray(d.folders)&&Array.isArray(d.books)&&d.books.length+d.folders.length<=50&&d.folders.every(folder)&&d.books.every(book)&&(d.nextCursor===null||id(d.nextCursor,4096));
const validImportReady=d=>keys(d,[...base,'id','title','url'],['format','size'])&&id(d.id)&&title(d.title,160)&&token(d.url)&&(Object.hasOwn(d,'format')?fmt(d.format)&&integer(d.size)&&d.size>0:!Object.hasOwn(d,'size')&&v1(d.id));
const validPreviewEvent=d=>d.state==='previewReady'?keys(d,[...base,'id','title','url'])&&v1(d.id)&&title(d.title,160)&&token(d.url):d.state==='rangeReady'?keys(d,[...base,'id','url','size'])&&v1(d.id)&&range(d.url)&&integer(d.size,2147483647)&&d.size>0:keys(d,[...base,'id'])&&v1(d.id);
const validLegacyCatalog=d=>keys(d,[...base,'books','legacyFallback'])&&d.legacyFallback===true&&Array.isArray(d.books)&&d.books.length<=200&&d.books.every(oldBook);
export function validDriveEvent(d){if(!d||!text(d.message,240)||!integer(d.generation,2147483647))return false;
 if(['connecting','connected','disconnected','importing'].includes(d.state))return keys(d,base);
 switch(d.state){
  case 'error':return keys(d,base,['id'])&&(!Object.hasOwn(d,'id')||id(d.id));
  case 'catalogV2':return validCatalogV2(d);
  case 'catalogLegacy':return validLegacyCatalog(d);
  case 'importReady':return validImportReady(d);
  case 'previewReady':case 'rangeReady':case 'previewError':return validPreviewEvent(d);
  default:return false;
 }
}
