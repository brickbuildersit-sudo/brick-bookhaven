const {chromium}=require('playwright'),sp=require('@sparticuz/chromium').default,fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({executablePath:await sp.executablePath(),args:sp.args,headless:true});try{
 const context=await browser.newContext({viewport:{width:393,height:852},isMobile:true});
 const origin='https://appassets.androidplatform.net',fixture=fs.readFileSync('tests/fixtures/synthetic-illustrated-covers.pdf');
 const tokens=new Map(),requests=[],errors=[];
 await context.route('**/*',async r=>{
   const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();
   if(tokens.has(u.pathname)){const body=tokens.get(u.pathname);tokens.delete(u.pathname);return r.fulfill({body,contentType:'application/pdf'});}
   if(u.pathname==='/'||u.pathname==='/fixture'){return r.fulfill({contentType:'text/html',body:'<html><body><main id="importer"></main></body></html>'})}
   const f=path.resolve('.'+u.pathname);if(!f.startsWith(process.cwd())||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404});
   const ext=path.extname(f),type=ext==='.mjs'||ext==='.js'?'application/javascript':ext==='.wasm'?'application/wasm':'application/octet-stream';
   const body=fs.readFileSync(f);return r.fulfill({body,contentType:type});
 });
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.exposeFunction('documentToken',async id=>{requests.push(id);const token='/__native_drive/'+requests.length.toString(16).padStart(32,'0');tokens.set(token,id==='bad-pdf'?Buffer.from('not pdf'):fixture);return token;});
 await page.goto(origin+'/fixture');
 await page.evaluate(async()=>{
   const {createOriginalLibrary}=await import('/prototype/original-library.mjs');
   const {persistPdfCoverPair}=await import('/prototype/book-covers.mjs');
   const {readLocalBook}=await import('/prototype/local-books.mjs');
   const {storePdf}=await import('/prototype/pdf-library.mjs');
   const emit=(state,extra={})=>dispatchEvent(new CustomEvent('bh-original-library',{detail:{state,...extra}}));
   const catalog=[{id:'first',title:'Primer PDF'},{id:'second',title:'Segundo PDF'},{id:'bad-pdf',title:'PDF inválido'}];
   window.BookhavenAndroid={
     connectOriginalLibrary(){emit('connected');emit('catalog',{books:catalog});},
     refreshOriginalLibrary(){emit('catalog',{books:catalog});},
     disconnectOriginalLibrary(){emit('disconnected');},
     async importOriginalPdf(id){const url=await documentToken(id);emit('importReady',{id,url,title:catalog.find(b=>b.id===id).title});},
   };
   window.records=[];window.result=null;window.states=[];
   const lib=createOriginalLibrary({
      importPdf:async(file,{id,title})=>{const record=await readLocalBook(file,{allowVisualOnly:true});record.pdfKey=await storePdf(file);
      const {warnings,...covers}=await persistPdfCoverPair(file);Object.assign(record,covers);record.warnings.push(...warnings);record.driveId=id;record.title=title;
      window.records.push(record);localStorage.setItem('test-books',JSON.stringify(window.records));return record;},
      alreadyImported:id=>window.records.some(r=>r.driveId===id),
      onImported:(record)=>{if(!record?.pdfKey)throw Error('Not persisted')},
      onBatchComplete:result=>window.result=result,
      onStateChange:state=>window.states.push(state),
   });window.lib=lib;lib.mount(document.querySelector('#importer'));
 });
 await page.getByRole('button',{name:'Conectar biblioteca de Drive'}).click();
 assert.equal(await page.locator('.physical-shelf').count(),0);
 await page.getByRole('searchbox',{name:'Buscar en Drive'}).fill('Primer');
 await page.getByRole('button',{name:'Seleccionar todos',exact:true}).click();
 assert.equal(await page.getByRole('checkbox',{name:'Seleccionar Primer PDF'}).isChecked(),true);
 await page.getByRole('searchbox',{name:'Buscar en Drive'}).fill('');
 assert.equal(await page.getByRole('checkbox',{name:'Seleccionar Segundo PDF'}).isChecked(),false);
 await page.getByRole('button',{name:'Limpiar selección',exact:true}).click();
 assert.equal(await page.getByRole('checkbox',{name:'Seleccionar Primer PDF'}).isChecked(),false);
 await page.getByRole('button',{name:'Seleccionar todos',exact:true}).click();
 await page.getByRole('button',{name:'Importar seleccionados'}).click();
 await page.waitForFunction(()=>window.result!==null,null,{timeout:120000});
 const result=await page.evaluate(()=>({result,records,states:states.slice(-3)}));
 assert.deepEqual(requests,['first','second','bad-pdf']);assert.equal(result.result.imported.length,2);assert.equal(result.result.failed.length,1);
 assert.equal(result.records.length,2);for(const record of result.records){assert.ok(record.pdfKey&&record.coverFront&&record.coverBack);assert.equal(record.coverFrontKind,'pdf-page');assert.equal(record.coverBackKind,'pdf-last-page');}
 assert.equal(await page.getByRole('checkbox',{name:'Seleccionar Primer PDF'}).isDisabled(),true);
 assert.equal(await page.getByRole('checkbox',{name:'Seleccionar Segundo PDF'}).isDisabled(),true);
 assert.equal(await page.getByText('En tu librero',{exact:true}).count(),2);
 // Real cover bytes after reopening a clean page; no native preview or cache.
 await page.reload();
 const persisted=await page.evaluate(async()=>{const {getAssignedCover}=await import('/prototype/assigned-covers.mjs');const {getStoredPdf}=await import('/prototype/pdf-library.mjs');const recs=JSON.parse(localStorage.getItem('test-books'));
 const out=[];for(const r of recs){const front=await getAssignedCover(r.coverFront),back=await getAssignedCover(r.coverBack);out.push({id:r.driveId,front:front?.size,back:back?.size,pdf:(await getStoredPdf(r.pdfKey))?.size,different:front&&back&&JSON.stringify(Array.from(new Uint8Array(await front.arrayBuffer())))!==JSON.stringify(Array.from(new Uint8Array(await back.arrayBuffer())))})}return out;});
 assert.ok(persisted.every(r=>r.front&&r.back&&r.pdf&&r.different));assert.deepEqual(errors,[]);
 console.log(JSON.stringify({status:'PASS',sequential:requests,imported:result.result.imported,failed:result.result.failed,persisted,errors,actualNative:'NOT_RUN'},null,2));
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
