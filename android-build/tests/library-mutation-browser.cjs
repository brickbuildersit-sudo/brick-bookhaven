// Two real Chromium pages, same partition/origin. No external requests or credentials.
const {chromium}=require('playwright'),portable=require('@sparticuz/chromium').default;
const {readFileSync}=require('node:fs'),{resolve}=require('node:path'),assert=require('node:assert/strict');
const origin='https://library-mutation-lab.invalid';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const browser=await chromium.launch({executablePath:await portable.executablePath(),args:portable.args});
 try{
  const context=await browser.newContext();
  const external=[],errors=[];
  await context.route('**/*',r=>{
   const u=new URL(r.request().url());
   if(u.origin!==origin){external.push(u.origin);return r.abort();}
   if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<main>synthetic lab</main>'});
   if(!/^\/prototype\/[a-z0-9-]+\.mjs$/.test(u.pathname))return r.abort();
   return r.fulfill({contentType:'text/javascript',body:readFileSync(resolve('.'+u.pathname))});
  });
  async function page(){
   const p=await context.newPage();p.on('pageerror',e=>errors.push(String(e)));await p.goto(origin);
   await p.evaluate(async()=>{
    const {createLibraryRepository}=await import('/prototype/library-repository.mjs');
    const {createMutationCoordinator}=await import('/prototype/library-mutation.mjs');
    const {createDurableMutationLedger}=await import('/prototype/durable-mutation-ledger.mjs');
    if(localStorage.getItem('bookhaven-mutation-ledger-v2')===null)localStorage.setItem('bookhaven-mutation-ledger-v2','legacy synthetic malformed');
    window.repo=await createLibraryRepository(localStorage);
    window.coordinator=createMutationCoordinator(navigator.locks);
    window.ledger=createDurableMutationLedger(localStorage,coordinator);
    await coordinator.run(token=>ledger.initialize(token));
    window.snapshot=books=>({books,bookIndex:0,page:0,positions:{},pdfPositions:{},bookmarks:{},removedProgress:{}});
   });return p;
  }
  const a=await page(),b=await page();
  const first=await a.evaluate(async()=>{
   const book={title:'Original A',format:'txt',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),textKey:crypto.randomUUID()};
   await repo.persistProjection(()=>snapshot([book]));return book;
  });
  assert.match(await b.evaluate(async()=>{try{await repo.persistProjection(()=>snapshot([]));return 'wrong';}catch(e){return e.message;}}),/otra instancia/);
  const store=await b.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')));
  assert.equal(store.books[0].entryId,first.entryId);
  // Reinitialize the second renderer to the latest shelf.
  await b.reload();await b.evaluate(async()=>{const {createLibraryRepository}=await import('/prototype/library-repository.mjs');window.repo=await createLibraryRepository(localStorage);});
  await a.evaluate(()=>{
   window.hold=coordinator.run(async token=>{
    const {storeBookText}=await import('/prototype/book-content.mjs');
    const ticket=await ledger.beginImport(token);
    const key=await storeBookText('Original synthetic crash fixture',null,ticket.keys.textKey);
    await ledger.markWritten(ticket,{textKey:key},token);
    window.ticket=ticket;
    await new Promise(()=>{});
   });
  });
  await a.waitForFunction(()=>!!window.ticket,{},{polling:100});
  const ticket=await a.evaluate(()=>window.ticket);
  await b.evaluate(()=>{window.acquired=false;window.pending=repo.runMutation(()=>{acquired=true;});});
  await wait(250);
  assert.equal(await b.evaluate(()=>acquired),false);
  const locks=await b.evaluate(()=>navigator.locks.query());
  assert.ok(locks.pending.some(l=>l.name==='bookhaven-library-mutation-v2'));
  // Closing the owner renderer releases the actual browser lock, not a timer.
  await a.close();
  await b.waitForFunction(()=>acquired,{},{polling:100});
  const recovery=await b.evaluate(async ticket=>{
   const {createMutationCoordinator}=await import('/prototype/library-mutation.mjs');
   const {createDurableMutationLedger}=await import('/prototype/durable-mutation-ledger.mjs');
   const {hydrateBookContents}=await import('/prototype/book-content.mjs');
   const c=createMutationCoordinator(navigator.locks),l=createDurableMutationLedger(localStorage,c,{clock:()=>Date.now()+31*60000});
   const state=await c.run(token=>l.reconcile(token));
   const [row]=await l.read(),[book]=await hydrateBookContents([{title:'synthetic',textKey:ticket.keys.textKey}]);
   return {state,phase:row.phase,owner:row.owner,id:row.id,content:book.content};
  },ticket);
  assert.deepEqual(recovery.state,{recovered:0,blocked:true});assert.equal(recovery.id,ticket.id);assert.equal(recovery.phase,'prepared');
  assert.equal(recovery.content,'Original synthetic crash fixture');
  // Actual strict IDB text update and source existence guard after last reference.
  const shared=await b.evaluate(async()=>{
   const {storeBookText,updateBookStructure,loadBookStructure}=await import('/prototype/book-content.mjs');
   const {storePdf,hasStoredPdf}=await import('/prototype/pdf-library.mjs');
   const {writeReferencedMedia}=await import('/prototype/referenced-media-writer.mjs');
   const {createStrictLedgerStore}=await import('/prototype/strict-ledger-store.mjs');
   const textKey=await storeBookText('Original text','initial');
   const pdfKey=await storePdf(new Blob(['%PDF-synthetic'],{type:'application/pdf'}));
   const data=()=>({title:'Shared',format:'pdf',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),textKey,pdfKey});
   const a=data(),other=data();
   await repo.persistProjection(()=>({books:[a,other],bookIndex:0,page:0,positions:{},pdfPositions:{},bookmarks:{},removedProgress:{}}));
   await updateBookStructure(textKey,'Original text','first');
   await repo.persistProjection(()=>({books:[other],bookIndex:0,page:0,positions:{},pdfPositions:{},bookmarks:{},removedProgress:{}}));
   await updateBookStructure(textKey,'Original text','last reference');
   let writes=0;
   await writeReferencedMedia('pdfKey',pdfKey,()=>hasStoredPdf(pdfKey),()=>writes++);
   await repo.persistProjection(()=>({books:[],bookIndex:0,page:0,positions:{},pdfPositions:{},bookmarks:{},removedProgress:{}}));
   let textRejected=false,pdfRejected=false;
   try{await updateBookStructure(textKey,'resurrect','bad');}catch{ textRejected=true; }
   try{await writeReferencedMedia('pdfKey',pdfKey,()=>hasStoredPdf(pdfKey),()=>writes++);}catch{pdfRejected=true;}
   const legacy=await createStrictLedgerStore().all('legacy');
   return {textRejected,pdfRejected,writes,lastStructure:await loadBookStructure(textKey),legacyCount:legacy.length,legacyRaw:legacy[0]?.raw};
  });
  assert.deepEqual(shared,{textRejected:true,pdfRejected:true,writes:1,lastStructure:'last reference',legacyCount:1,legacyRaw:'legacy synthetic malformed'});
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS two pages real Web Locks: stale revision rejected; owner close releases lock; actual strict IDB ledger/staged media, legacy quarantine, shared source guard and late writer rejection.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
