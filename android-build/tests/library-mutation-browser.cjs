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
  // Reproduce the preceding v3 database schema with one synthetic done row.
  const seed=await context.newPage();await seed.goto(origin);
  const priorId=await seed.evaluate(async()=>{
   const hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('absent:')))].map(b=>b.toString(16).padStart(2,'0')).join('');
   return new Promise((resolve,reject)=>{
   const request=indexedDB.open('bookhaven-mutations-v3',1);
   request.onupgradeneeded=()=>{for(const name of ['operations','legacy','authority'])request.result.createObjectStore(name);};
   request.onerror=()=>reject(request.error);
   request.onsuccess=()=>{
    const db=request.result,tx=db.transaction(['operations','authority'],'readwrite',{durability:'strict'}),id=crypto.randomUUID();
    tx.objectStore('authority').add({schema:1,committed:{raw:null,hash},pending:null,history:[]},'shelf');
    tx.objectStore('operations').add({id,owner:crypto.randomUUID(),kind:'import',phase:'done',createdAt:Date.now(),keys:{},written:{},cleanup:{}},id);
    tx.oncomplete=()=>{db.close();resolve(id);};tx.onerror=()=>reject(tx.error);
   };
  });});
  await seed.close();
  const a=await page(),b=await page();
  assert.ok(await b.evaluate(async id=>!!(await ledger.read()).find(row=>row.id===id&&row.phase==='done'),priorId));
  const first=await a.evaluate(async()=>{
   const {storeBookText}=await import('/prototype/book-content.mjs');
   const book={title:'Original A',format:'txt',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),textKey:await storeBookText('Original synthetic text')};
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
   const row=(await l.read()).find(r=>r.id===ticket.id),[book]=await hydrateBookContents([{title:'synthetic',textKey:ticket.keys.textKey}]);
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
   window.unowned={textKey,pdfKey};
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
  // Actual strict IDB, every owned media namespace, shared references and tombstone.
  const gc=await b.evaluate(async()=>{
   const {createMutationCoordinator}=await import('/prototype/library-mutation.mjs');
   const {createDurableMutationLedger}=await import('/prototype/durable-mutation-ledger.mjs');
   const {storeBookText,loadBookStructure,updateBookStructure}=await import('/prototype/book-content.mjs');
   const {storePdf,hasStoredPdf}=await import('/prototype/pdf-library.mjs');
   const {storeComicPages,getComic}=await import('/prototype/comic-library.mjs');
   const {storeValidatedCover,getAssignedCover}=await import('/prototype/assigned-covers.mjs');
   const c=createMutationCoordinator(navigator.locks),l=createDurableMutationLedger(localStorage,c);
   let ticket,book,other,collisions=0;
   await c.run(async token=>{
    ticket=await l.beginImport(token);
    const k=ticket.keys,jpeg=new Blob([Uint8Array.of(255,216,255,217)],{type:'image/jpeg'});
    await storePdf(new Blob(['%PDF-synthetic owned'],{type:'application/pdf'}),k.pdfKey);
    await storeBookText('Original owned','structure',k.textKey);
    await storeComicPages([{name:'page.jpg',blob:jpeg,width:1,height:1}],k.comicKey);
    await storeValidatedCover(jpeg,k.coverFront);await storeValidatedCover(jpeg,k.coverBack);
    for(const attempt of [()=>storePdf(new Blob(['%PDF-replacement']),k.pdfKey),()=>storeBookText('replacement','bad',k.textKey),()=>storeComicPages([],k.comicKey),()=>storeValidatedCover(jpeg,k.coverFront),()=>storeValidatedCover(jpeg,k.coverBack)]){
     try{await attempt();}catch{collisions++;}
    }
    book={title:'Owned A',format:'pdf',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),...k};
    other={...book,title:'Shared B',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),coverFront:book.coverBack,coverBack:book.coverFront};
    await l.markWritten(ticket,book,token);
   });
   const shelf=books=>({books,bookIndex:0,page:0,positions:{},pdfPositions:{},bookmarks:{},removedProgress:{}});
   await repo.persistProjection(()=>shelf([book,other]));
   await c.run(token=>l.committed(ticket,token,{book}));
   const exists=async()=>[await hasStoredPdf(book.pdfKey),!!await loadBookStructure(book.textKey),!!await getComic(book.comicKey),!!await getAssignedCover(book.coverFront),!!await getAssignedCover(book.coverBack)];
   async function removeBook(target,remaining){
    return repo.runMutation(async token=>{const r=await repo.prepareRemoval(target,token);await repo.persist(shelf(remaining),token);return repo.collectRemoved(target,remaining,token,r);});
   }
   const first=await removeBook(book,[other]),sharedPresent=await exists();
   const prior=localStorage.getItem('bookhaven-lab-state');
   const last=await removeBook(other,[]),after=await exists();
   let late=false,reuse=false,relink=false;
   try{await updateBookStructure(book.textKey,'resurrect','bad');}catch{late=true;}
   await c.run(async token=>{try{await l.prepare('import',{keys:{textKey:book.textKey}},token);}catch{reuse=true;}});
   try{await repo.persistProjection(()=>shelf([book]));}catch{relink=true;}
   const rows=await l.read(),proof=rows.find(row=>row.kind==='remove'&&row.entryId===other.entryId);
   localStorage.setItem('bookhaven-lab-state',prior); // simulate known old projection, not another production writer
   return {first,last,sharedPresent,after,late,reuse,relink,collisions,unowned:[!!await loadBookStructure(window.unowned.textKey),await hasStoredPdf(window.unowned.pdfKey)],phase:proof.phase,tombstones:Object.values(proof.cleanupState).map(p=>p.status)};
  });
  assert.equal(gc.first,false);assert.equal(gc.last,true);assert.deepEqual(gc.sharedPresent,[true,true,true,true,true]);assert.deepEqual(gc.after,[false,false,false,false,false]);
  assert.equal(gc.late,true);assert.equal(gc.reuse,true);assert.equal(gc.relink,true);assert.equal(gc.collisions,5);assert.deepEqual(gc.unowned,[true,true]);assert.equal(gc.phase,'done');assert.deepEqual(gc.tombstones,['deleted','deleted','deleted','deleted','deleted']);
  await b.reload();
  const recovered=await b.evaluate(async()=>{const {createLibraryRepository}=await import('/prototype/library-repository.mjs');const repo=await createLibraryRepository(localStorage);return {count:repo.initial.books.length,stored:JSON.parse(localStorage.getItem('bookhaven-lab-state')).books.length};});
  assert.deepEqual(recovered,{count:0,stored:0});
  const retry=await b.evaluate(async()=>{
   const {createLibraryRepository}=await import('/prototype/library-repository.mjs');
   const {createMutationCoordinator}=await import('/prototype/library-mutation.mjs');
   const {createDurableMutationLedger}=await import('/prototype/durable-mutation-ledger.mjs');
   const {createShelfAuthority}=await import('/prototype/shelf-authority.mjs');
   const {createOwnedMediaCollector}=await import('/prototype/owned-media-collector.mjs');
   const {storeBookText,loadBookStructure,forgetBookText}=await import('/prototype/book-content.mjs');
   const repo=await createLibraryRepository(localStorage),c=createMutationCoordinator(navigator.locks);
   const l=createDurableMutationLedger(localStorage,c),authority=createShelfAuthority(localStorage,c);
   let owner,book,retired;const shelf=books=>({books,bookIndex:0,page:0,positions:{},pdfPositions:{},bookmarks:{},removedProgress:{}});
   await c.run(async token=>{owner=await l.beginImport(token);const textKey=await storeBookText('retry original','structure',owner.keys.textKey);book={title:'Retry',format:'txt',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),textKey};await l.markWritten(owner,book,token);});
   await repo.persistProjection(()=>shelf([book]));
   await c.run(async token=>{await l.committed(owner,token,{book});retired=await l.prepare('remove',{book,cleanup:{textKey:book.textKey}},token);});
   await repo.persistProjection(()=>shelf([]));
   await c.run(token=>l.committed(retired,token,{retain:true}));
   const collector=createOwnedMediaCollector({ledger:l,authority,remove:{text:async key=>{await forgetBookText(key);throw Error('Injected interruption after delete');}}});
   const first=await c.run(token=>collector.collect(retired,token));
   const pending=(await l.read()).find(row=>row.id===retired.id).cleanupState.textKey.status;
   const c2=createMutationCoordinator(navigator.locks),l2=createDurableMutationLedger(localStorage,c2),a2=createShelfAuthority(localStorage,c2);
   const retry=createOwnedMediaCollector({ledger:l2,authority:a2,remove:{text:forgetBookText}});
   const second=await c2.run(token=>retry.collect(retired,token));
   const done=(await l2.read()).find(row=>row.id===retired.id).phase;
   return {first,pending,second,done,missing:(await loadBookStructure(book.textKey))===null};
  });
  assert.deepEqual(retry,{first:false,pending:'pending',second:true,done:'done',missing:true});
  // Actual use cases and media stores: import, duplicate-link, shared/replaced cover.
  const lifecycle=await b.evaluate(async()=>{
   const {createLibraryRepository}=await import('/prototype/library-repository.mjs');
   const {createLibraryUseCases}=await import('/prototype/library-use-cases.mjs');
   const {createStrictLedgerStore}=await import('/prototype/strict-ledger-store.mjs');
   const {storeCoverWithColor,getAssignedCover,forgetAssignedCover}=await import('/prototype/assigned-covers.mjs');
   const repo=await createLibraryRepository(localStorage);let state={books:[],bookIndex:0,page:0,positions:{},pdfPositions:{},bookmarks:{},removedProgress:{},...repo.initial};
   const demo={title:'Demo',content:'demo'};
   const cases=createLibraryUseCases({repository:repo,getState:()=>state,applyState:next=>state=next,identity:book=>'entry:'+book.entryId,demo,media:{storeCover:storeCoverWithColor,forgetCover:forgetAssignedCover}});
   const importer=repo.createImporter({getBooks:()=>state.books,driveIndex:id=>state.books.findIndex(book=>book.driveId===id||book.driveIds?.includes(id)),save:token=>repo.persist(state,token),commit:cases.commitImport});
   const file=new File(['A narrative from a synthetic fixture.'],'same.txt',{type:'text/plain'});
   const book=await importer.importBook(file,{source:{id:'synthetic-first'}});
   const duplicate=await importer.importBook(file,{source:{id:'synthetic-alias'}});
   const canvas=document.createElement('canvas');canvas.width=32;canvas.height=48;const ctx=canvas.getContext('2d');ctx.fillStyle='#204080';ctx.fillRect(0,0,32,48);
   const cover=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   await cases.assignCover(book,'front',cover);const first=book.coverFront;
   const shared={...book,title:'Shared cover manually linked',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID()};
   state={...state,books:[book,shared]};await repo.persistProjection(()=>state);
   await cases.assignCover(book,'front',cover);const second=book.coverFront,firstStill=!!await getAssignedCover(first);
   await cases.remove(shared);const firstGone=!await getAssignedCover(first),secondStill=!!await getAssignedCover(second);
   await cases.assignCover(book,'front',cover);const third=book.coverFront;
   const secondGone=!await getAssignedCover(second),thirdStill=!!await getAssignedCover(third);
   const rows=await createStrictLedgerStore().all('operations');
   const receiptRows=rows.filter(row=>row.receipt);
   const duplicateCount=state.books.filter(row=>row.format).length;
   const own=receiptRows.filter(row=>row.entryId===book.entryId);
   const distinct=new Set([first,second,third]).size;
   await cases.remove(book);
   // Remove the local synthetic demo projection before independent recovery fixtures.
   await repo.persistProjection(()=>({...state,books:[]}));
   return {duplicate:duplicate.duplicate,alias:book.driveIds.includes('synthetic-alias'),duplicateCount,firstStill,firstGone,secondStill,secondGone,thirdStill,distinct,receipts:own.map(row=>row.kind).sort(),removalReceipt:receiptRows.some(row=>row.kind==='remove'&&row.entryId===shared.entryId)};
  });
  assert.deepEqual(lifecycle,{duplicate:true,alias:true,duplicateCount:1,firstStill:true,firstGone:true,secondStill:true,secondGone:true,thirdStill:true,distinct:3,receipts:['cover','cover','cover','import'],removalReceipt:true});
  // Browser process interruption with a staged operation, not just a shelf snapshot.
  for(const phase of ['prepared','projected','finalized']){
   const ownerPage=await page();
   await ownerPage.evaluate(phase=>{
    window.operationPending=coordinator.run(async token=>{
     const {createShelfAuthority}=await import('/prototype/shelf-authority.mjs');
     const {createShelfStorage}=await import('/prototype/shelf-storage.mjs');
     const {storeBookText}=await import('/prototype/book-content.mjs');
     const authority=createShelfAuthority(localStorage,coordinator),ticket=await ledger.beginImport(token);
     const book={title:'Receipt '+phase,format:'txt',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),textKey:await storeBookText('Synthetic receipt text',null,ticket.keys.textKey)};
     await ledger.markWritten(ticket,book,token);
     const shelf=createShelfStorage(localStorage),plan=shelf.prepare(snapshot([book]));
     await authority.prepare(plan,token,{ticket,target:{entryId:book.entryId,incarnation:book.incarnation}});
     if(phase!=='prepared')shelf.commit(plan);
     if(phase==='finalized')await authority.finalize(plan,token);
     window.operationInfo={id:ticket.id,key:book.textKey,entryId:book.entryId};
     await new Promise(()=>{});
    });
   },phase);
   await ownerPage.waitForFunction(()=>!!window.operationInfo);
   const operation=await ownerPage.evaluate(()=>operationInfo);
   await ownerPage.close();
   const verified=await b.evaluate(async operation=>{
    const {createLibraryRepository}=await import('/prototype/library-repository.mjs');
    const {createStrictLedgerStore}=await import('/prototype/strict-ledger-store.mjs');
    const {hydrateBookContents}=await import('/prototype/book-content.mjs');
    const repo=await createLibraryRepository(localStorage),row=await createStrictLedgerStore().get('operations',operation.id);
    const [text]=await hydrateBookContents([{title:'synthetic',textKey:operation.key}]);
    const present=repo.initial.books?.some(book=>book.entryId===operation.entryId)||false;
    if(present)await repo.persistProjection(()=>({...repo.initial,books:[]}));
    return {phase:row.phase,present,receipt:!!row.receipt,content:text.content};
   },operation);
   assert.deepEqual(verified,{phase:phase==='prepared'?'prepared':'done',present:phase!=='prepared',receipt:phase!=='prepared',content:'Synthetic receipt text'});
  }
  // Terminate actual Chromium owners at both authority phases. No forced
  // localStorage writeback or in-memory fake mutex is used.
  async function interrupt(project){
   const owner=await page();
   await owner.evaluate(async project=>{
    const {createMutationCoordinator}=await import('/prototype/library-mutation.mjs');
    const {createShelfAuthority}=await import('/prototype/shelf-authority.mjs');
    const {createShelfStorage}=await import('/prototype/shelf-storage.mjs');
    const coordinator=createMutationCoordinator(navigator.locks),authority=createShelfAuthority(localStorage,coordinator);
    window.interrupted=coordinator.run(async token=>{
     const shelf=createShelfStorage(localStorage),plan=shelf.prepare({books:[{title:project?'Projected before close':'Prepared before close'}],bookIndex:0,page:0});
     await authority.prepare(plan,token);
     if(project)shelf.commit(plan);
     window.interruptionReady=true;await new Promise(()=>{});
    });
   },project);
   await owner.waitForFunction(()=>interruptionReady,{},{polling:100});await owner.close();
   const next=await page();
   const titles=await next.evaluate(()=>repo.initial.books.map(book=>book.title));await next.close();return titles;
  }
  assert.deepEqual(await interrupt(false),[]);
  assert.deepEqual(await interrupt(true),['Projected before close']);
  const lossPage=await page();
  const loss=await lossPage.evaluate(async()=>{
   const {storePdf,forgetPdf}=await import('/prototype/pdf-library.mjs');
   const {createLibraryRepository}=await import('/prototype/library-repository.mjs');
   const key=await storePdf(new Blob(['%PDF-1.4 synthetic only'],{type:'application/pdf'}));
   const book={title:'Lost synthetic PDF',format:'pdf',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),pdfKey:key};
   await repo.persistProjection(()=>snapshot([book]));const raw=localStorage.getItem('bookhaven-lab-state');
   await forgetPdf(key); // Fault injection: source store disappeared outside cooperating repository.
   const recovered=await createLibraryRepository(localStorage);let blocked=false;
   try{await recovered.persistProjection(()=>snapshot([]));}catch{blocked=true;}
   const beforeReset={blocked,warning:recovered.recoveryRequired,unchanged:raw===localStorage.getItem('bookhaven-lab-state')};
   await new Promise((resolve,reject)=>{const r=indexedDB.deleteDatabase('bookhaven-mutations-v3');r.onsuccess=resolve;r.onerror=r.onblocked=reject;});
   const lost=await createLibraryRepository(localStorage);let resetBlocked=false;
   try{await lost.persistProjection(()=>snapshot([]));}catch{resetBlocked=true;}
   return {beforeReset,resetBlocked,resetWarning:lost.recoveryRequired,unchanged:raw===localStorage.getItem('bookhaven-lab-state'),sameEntry:lost.initial.books[0].entryId===book.entryId};
  });
  assert.equal(loss.beforeReset.blocked,true);assert.match(loss.beforeReset.warning,/archivos locales no disponibles/);assert.equal(loss.beforeReset.unchanged,true);
  assert.equal(loss.resetBlocked,true);assert.match(loss.resetWarning,/Falta el registro durable/);assert.equal(loss.unchanged,true);assert.equal(loss.sameEntry,true);
  await lossPage.close();
  console.log('PASS actual source loss then full ledger reset fail closed, preserve exact shelf bytes and entry identity.');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log('PASS two pages real Web Locks: stale revision rejected; owner close releases lock; actual strict IDB ledger/staged media, legacy quarantine, shared source guard, five actual owned media deletions after final ref, tombstones, strict authority recovery, two interrupted owner phases, actual collision rejection and deletion retry.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
