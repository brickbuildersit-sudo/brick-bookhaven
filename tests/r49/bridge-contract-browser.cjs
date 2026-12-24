// Real v2 handler + frontend catalog in Chromium, simulated Android transport.
// Uses synthetic metadata and one short text file. No remote service.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const origin='https://appassets.androidplatform.net',base=path.resolve(process.argv[2]||'.');
const stamp='2026-01-01T00:00:00.000Z',txt=Buffer.from('Prueba sintética local de contrato.');
(async()=>{
 const {createDriveV2}=await import('../../backend/drive-v2.mjs');
 const scope={key:'qa-reader',root:'r'},rows={r:[{id:'series',name:'QA',mimeType:'application/vnd.google-apps.folder'},{id:'note',name:'Manual.txt',mimeType:'text/plain',size:txt.length,modifiedTime:stamp}],series:Array.from({length:401},(_,i)=>({id:'issue'+i,name:'QA '+(i+1)+'.cbr',mimeType:'application/x-cbr',size:10500,modifiedTime:stamp}))};
 const meta=new Map(Object.values(rows).flat().map(x=>[x.id,x]));let ranges=0;
 const handle=await createDriveV2({authorize:async()=>scope,secret:new Uint8Array(32).fill(12),provider:{
  within:async(_,id,{folder})=>folder?Object.hasOwn(rows,id):meta.has(id)&&!Object.hasOwn(rows,id),
  list:async(_,id,{pageToken,pageSize})=>{let index=Number(pageToken||0),entries=rows[id].slice(index,index+pageSize);return {entries,nextPageToken:index+pageSize<rows[id].length?String(index+pageSize):null}},
  stat:async(_,id)=>meta.get(id),
  readRange:async(_,id,{start,end})=>{assert.equal(id,'note');ranges++;return new Response(txt.subarray(start,end+1),{status:206,headers:{'Content-Type':'text/plain','Content-Range':`bytes ${start}-${end}/${txt.length}`}})}
 }});
 // Exact native/WebView contract in an isolated browser context.
 const sp=(await import('@sparticuz/chromium')).default,b=await chromium.launch({executablePath:await sp.executablePath(),args:sp.args,headless:true});
 try{
 const c=await b.newContext(),p=await c.newPage();let downloaded=null,access=[];
 await c.route('**/*',async r=>{
  const u=new URL(r.request().url());assert.equal(u.origin,origin);
  if(u.pathname==='/qa')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Contract test</title>'});
  if(u.pathname==='/__native_drive/'+'a'.repeat(32)){
    assert.ok(downloaded);return r.fulfill({body:downloaded,headers:{'Content-Type':'text/plain','Content-Length':String(downloaded.length)}})
  }
  const rel=u.pathname.slice(1);assert.match(rel,/^prototype\/[a-z0-9-]+\.mjs$/);
  return r.fulfill({body:await fs.readFile(path.join(base,rel)),contentType:'application/javascript'});
 });
 await p.exposeFunction('qaCatalog',async(folder,cursor)=>{
  const u=new URL('https://worker.invalid/__bookhaven/v2/catalog');if(folder)u.searchParams.set('folder',folder);if(cursor)u.searchParams.set('cursor',cursor);
  access.push('catalog');const resp=await handle(new Request(u));assert.equal(resp.status,200);return resp.json()
 });
 await p.exposeFunction('qaDownload',async(id,format,version,size)=>{
  access.push('download');const url=new URL('https://worker.invalid/__bookhaven/v2/file/'+id);url.searchParams.set('version',version);
  const r=await handle(new Request(url,{headers:{Range:`bytes=0-${size-1}`}}));assert.equal(r.status,206);
  assert.equal(r.headers.get('content-type'),'text/plain');downloaded=Buffer.from(await r.arrayBuffer());return '/__native_drive/'+'a'.repeat(32);
 });
 await p.goto(origin+'/qa');
 const result=await p.evaluate(async()=>{
  const {createOriginalCatalog}=await import('/prototype/original-catalog-r49.mjs');
  const event=d=>queueMicrotask(()=>dispatchEvent(new CustomEvent('bh-original-library',{detail:d})));
  let imported=new Set(),content='';
  window.BookhavenAndroid={
   connectOriginalLibrary(){event({state:'connected'})},connectOriginalLibraryV2(){event({state:'connected'})},
   async refreshOriginalLibraryV2(folder,cursor){try{const data=await qaCatalog(folder,cursor);event({state:'catalogV2',folder,...data})}catch(e){event({state:'error',message:e.message})}},
   downloadNetworkState(){return 'wifi'},availableDownloadBytes(){return 1e9},setOriginalWifiOnly(){},cancelOriginalLibraryV2(){},
   async importOriginalBook(id,format,version,size){try{const url=await qaDownload(id,format,version,size);event({state:'importReady',id,format,size,url})}catch(e){event({state:'error',id,message:e.message})}}
  };
  const api=createOriginalCatalog({alreadyImported:id=>imported.has(id),async importBook(file,book){content=await file.text();imported.add(book.id);return {}},onImported(){}});
  const wait=async predicate=>{for(let i=0;i<500;i++){if(predicate())return;await new Promise(r=>setTimeout(r,12))}throw Error(JSON.stringify(api.getState()))};
  api.startSync();await wait(()=>api.getState().phase==='idle');
  const items=api.getCatalog();const note=items.find(x=>x.format==='txt');
  const before=imported.size;api.download([note],{wifiOnly:true});await wait(()=>api.getState().phase==='idle'&&api.getState().done===1);
  return {total:items.length,comics:items.filter(x=>x.format==='cbr').length,opaque:items.every(x=>x.id.length>20&&!/^issue\d+$/.test(x.id)),before,imported:imported.size,content,failed:api.getState().failed};
 });
 assert.deepEqual(result,{total:402,comics:401,opaque:true,before:0,imported:1,content:txt.toString(),failed:0});
 assert.equal(ranges,1);assert.equal(access.filter(x=>x==='download').length,1);
 console.log(JSON.stringify({...result,catalogPages:access.filter(x=>x==='catalog').length,actualRanges:ranges}));
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
