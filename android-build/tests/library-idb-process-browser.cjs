// Real Chromium persistent profile and strict IDB quota/process death. Synthetic local origin only.
const {chromium}=require('playwright');
const {spawn}=require('node:child_process');
const {readFileSync,existsSync,mkdtempSync,writeFileSync}=require('node:fs');
const {join,resolve}=require('node:path');
const {tmpdir}=require('node:os');
const {createServer}=require('node:http');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const root=mkdtempSync(join(tmpdir(),'bh-idb-kill-'));
const executable=process.env.BOOKHAVEN_LAB_CHROME||chromium.executablePath();
const server=createServer((req,res)=>{
 const url=new URL(req.url,'http://127.0.0.1');
 if(url.pathname==='/'){res.setHeader('Content-Type','text/html');res.end('<main>synthetic local IDB QA</main>');return;}
 if(!/^\/prototype\/[a-z0-9-]+\.mjs$/.test(url.pathname)){res.statusCode=404;res.end();return;}
 try{res.setHeader('Content-Type','application/javascript');res.end(readFileSync(resolve('.'+url.pathname)));}catch{res.statusCode=404;res.end();}
});
let origin,active;const errors=[],external=[];
async function launch(profile){
 assert.ok(existsSync(executable),'Explicit Chromium executable required');
 const args=['--headless=new','--no-first-run','--no-default-browser-check','--disable-background-networking','--disable-component-update','--disable-sync','--disable-extensions','--disable-features=Translate','--remote-debugging-port=0','--remote-debugging-address=127.0.0.1','--user-data-dir='+profile,'about:blank'];
 if(process.platform!=='win32')args.unshift('--no-sandbox');
 const child=spawn(executable,args,{stdio:'ignore',windowsHide:true});
 const exit=once(child,'exit');active={child,exit};
 const marker=join(profile,'DevToolsActivePort');let browser;
 for(let i=0;i<100;i++){
  if(child.exitCode!==null)throw Error('Private Chromium exited');
  if(existsSync(marker))try{const port=Number(readFileSync(marker,'utf8').split(/\r?\n/)[0]);if(port>0)browser=await chromium.connectOverCDP('http://127.0.0.1:'+port,{timeout:1000});}catch{}
  if(browser)break;await sleep(100);
 }
 assert.ok(browser,'Private Chrome CDP unavailable');active.browser=browser;
 const context=browser.contexts()[0];assert.ok(context);
 await context.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==origin){external.push(u.origin);return route.abort();}return route.continue();});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(String(e)));await page.goto(origin);
 await page.evaluate(async()=>{
  const {createLibraryRepository}=await import('/prototype/library-repository.mjs');const {createMutationCoordinator}=await import('/prototype/library-mutation.mjs');const {createDurableMutationLedger}=await import('/prototype/durable-mutation-ledger.mjs');const {createStrictLedgerStore}=await import('/prototype/strict-ledger-store.mjs');const {createShelfAuthority}=await import('/prototype/shelf-authority.mjs');const {createShelfStorage}=await import('/prototype/shelf-storage.mjs');const {storeBookText,hydrateBookContents,hasStoredBookText}=await import('/prototype/book-content.mjs');
  window.qa={repo:await createLibraryRepository(localStorage),coordinator:createMutationCoordinator(navigator.locks),store:createStrictLedgerStore(),createDurableMutationLedger,createShelfAuthority,createShelfStorage,storeBookText,hydrateBookContents,hasStoredBookText};
  qa.ledger=createDurableMutationLedger(localStorage,qa.coordinator);await qa.coordinator.run(token=>qa.ledger.initialize(token));
  qa.snapshot=books=>({identityVersion:1,books,bookIndex:0,page:0,positions:{},pdfPositions:{},bookmarks:{},removedProgress:{}});
  qa.hash=async text=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(n=>n.toString(16).padStart(2,'0')).join('');
  qa.read=async key=>{const [book]=await qa.hydrateBookContents([{title:'synthetic',textKey:key}]);return {hash:await qa.hash(book.content),missing:!!book.textUnavailable};};
  qa.seed=async()=>{const text='Original persistent synthetic source';const ticket=await qa.coordinator.run(token=>qa.ledger.beginImport(token));return qa.coordinator.run(async token=>{
    const book={title:'Original',format:'txt',identityVersion:1,entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),textKey:await qa.storeBookText(text,null,ticket.keys.textKey)};
    await qa.ledger.markWritten(ticket,book,token);const shelf=qa.createShelfStorage(localStorage),authority=qa.createShelfAuthority(localStorage,qa.coordinator),plan=shelf.prepare(qa.snapshot([book]));await authority.prepare(plan,token,{ticket,target:{entryId:book.entryId,incarnation:book.incarnation}});shelf.commit(plan);await authority.finalize(plan,token);return {book,ticket,hash:await qa.hash(text),raw:localStorage.getItem('bookhaven-lab-state')};
  });};
  qa.inspect=async()=>({raw:localStorage.getItem('bookhaven-lab-state'),authority:await qa.store.get('authority','shelf'),rows:await qa.store.all('operations'),tombstones:await qa.store.all('tombstones'),legacy:await qa.store.all('legacy')});
 });
 return {browser,context,page,child,exit};
}
async function kill(lab){
 const pid=lab.child.pid;assert.ok(pid>0);assert.ok(lab.child.kill('SIGKILL'),'Private Chrome hard kill failed');
 const [code,signal]=await Promise.race([lab.exit,sleep(10000).then(()=>{throw Error('Private browser did not exit');})]);
 assert.ok(signal==='SIGKILL'||code!==0,'Expected non-graceful process exit');
 await Promise.race([lab.browser.isConnected()?once(lab.browser,'disconnected'):Promise.resolve(),sleep(5000).then(()=>{throw Error('CDP still connected');})]);
 active=null;await sleep(300);return {pid,code,signal};
}
async function close(lab){const session=await lab.browser.newBrowserCDPSession();await session.send('Browser.close').catch(()=>{});await Promise.race([lab.exit,sleep(10000).then(()=>{throw Error('Private browser did not close');})]);active=null;}
function assertPrior(before,after,seed){
 const prior=before.rows.find(r=>r.id===seed.ticket.id);assert.deepEqual(after.rows.find(r=>r.id===seed.ticket.id),prior);
 assert.equal(prior.phase,'done');assert.ok(prior.receipt);assert.equal(after.tombstones.length,0);assert.equal(after.legacy.length,0);
 const state=JSON.parse(after.raw);assert.deepEqual(state.books[0],seed.book);assert.equal(after.authority.committed.raw,after.raw);assert.equal(after.authority.pending,null);
}
async function quota(){
 const lab=await launch(join(root,'quota'));const p=lab.page,session=await lab.context.newCDPSession(p);const seed=await p.evaluate(()=>qa.seed());const before=await p.evaluate(()=>qa.inspect());
 const ticket=await p.evaluate(async()=>{window.quotaTicket=await qa.coordinator.run(token=>qa.ledger.beginImport(token));window.quotaBytes=Array.from({length:20},()=>Array.from(crypto.getRandomValues(new Uint8Array(16000)),b=>String.fromCharCode(33+b%90)).join('')).join('');window.idbErrors=[];const original=IDBDatabase.prototype.transaction;IDBDatabase.prototype.transaction=function(...args){const tx=original.apply(this,args);tx.addEventListener('abort',()=>idbErrors.push({database:this.name,name:tx.error?.name}));return tx;};return quotaTicket;});
 const usage=await session.send('Storage.getUsageAndQuota',{origin});await session.send('Storage.overrideQuotaForOrigin',{origin,quotaSize:1});const override=await session.send('Storage.getUsageAndQuota',{origin});console.log('Quota override',JSON.stringify({before:usage,after:override,estimate:await p.evaluate(()=>navigator.storage.estimate())}));assert.equal(override.quota,1);assert.equal(override.overrideActive,true);await sleep(32000); // Chromium BucketContext cache expires after 30s.
 try{
  const rejected=await p.evaluate(async()=>{try{await qa.coordinator.run(()=>qa.storeBookText(quotaBytes,null,quotaTicket.keys.textKey));return false;}catch{return true;}});assert.equal(rejected,true,'Quota must fail actual strict media transaction');
  const idbErrors=await p.evaluate(()=>window.idbErrors);assert.ok(idbErrors.some(e=>e.database==='bookhaven-library-text-v1'&&e.name==='QuotaExceededError'),JSON.stringify(idbErrors));
  const after=await p.evaluate(()=>qa.inspect());assertPrior(before,after,seed);assert.equal(after.raw,before.raw);assert.equal(after.rows.find(r=>r.id===ticket.id).phase,'prepared');assert.equal(await p.evaluate(()=>qa.hasStoredBookText(quotaTicket.keys.textKey)),false);
  await session.send('Storage.overrideQuotaForOrigin',{origin});
  const committed=await p.evaluate(async()=>qa.coordinator.run(async token=>{
   const book={title:'Quota Retry',format:'txt',identityVersion:1,entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),textKey:await qa.storeBookText(quotaBytes,null,quotaTicket.keys.textKey)};
   await qa.ledger.markWritten(quotaTicket,book,token);const shelf=qa.createShelfStorage(localStorage),authority=qa.createShelfAuthority(localStorage,qa.coordinator),before=JSON.parse(localStorage.getItem('bookhaven-lab-state')),plan=shelf.prepare(qa.snapshot([...before.books,book]));await authority.prepare(plan,token,{ticket:quotaTicket,target:{entryId:book.entryId,incarnation:book.incarnation}});shelf.commit(plan);await authority.finalize(plan,token);let collision=false;try{await qa.storeBookText(quotaBytes,null,book.textKey);}catch{collision=true;}return {book,hash:await qa.hash(quotaBytes),collision};
  }));assert.equal(committed.collision,true);
  const final=await p.evaluate(()=>qa.inspect());assertPrior(before,final,seed);assert.equal(final.rows.length,2);assert.equal(final.rows.find(r=>r.id===ticket.id).phase,'done');assert.ok(final.rows.find(r=>r.id===ticket.id).receipt);assert.equal(JSON.parse(final.raw).books.length,2);
  assert.deepEqual(await p.evaluate(k=>qa.read(k),committed.book.textKey),{hash:committed.hash,missing:false});assert.deepEqual(await p.evaluate(k=>qa.read(k),seed.book.textKey),{hash:seed.hash,missing:false});
  const evidence={usage:usage.usage,quota:override.quota,idbErrors,sameTicket:ticket.id,priorHash:seed.hash,retryHash:committed.hash,receipt:final.rows.find(r=>r.id===ticket.id).receipt};await close(lab);return evidence;
 }finally{if(active)await session.send('Storage.overrideQuotaForOrigin',{origin}).catch(()=>{});}
}
async function interruption(phase){
 const profile=join(root,phase),lab=await launch(profile),p=lab.page;const seed=await p.evaluate(()=>qa.seed()),before=await p.evaluate(()=>qa.inspect());
 await p.evaluate(phase=>{window.operationPending=qa.coordinator.run(async token=>{
  const ticket=await qa.ledger.beginImport(token),text='Synthetic persistent process death '+phase,book={title:'Receipt '+phase,format:'txt',identityVersion:1,entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),textKey:await qa.storeBookText(text,null,ticket.keys.textKey)};await qa.ledger.markWritten(ticket,book,token);
  const shelf=qa.createShelfStorage(localStorage),authority=qa.createShelfAuthority(localStorage,qa.coordinator),state=JSON.parse(localStorage.getItem('bookhaven-lab-state')),plan=shelf.prepare(qa.snapshot([...state.books,book]));await authority.prepare(plan,token,{ticket,target:{entryId:book.entryId,incarnation:book.incarnation}});if(phase!=='prepared')shelf.commit(plan);if(phase==='finalized')await authority.finalize(plan,token);
  window.operationInfo={id:ticket.id,book,hash:await qa.hash(text),raw:localStorage.getItem('bookhaven-lab-state')};await new Promise(()=>{});
 });},phase);await p.waitForFunction(()=>!!window.operationInfo);
 const operation=await p.evaluate(()=>operationInfo);const atBoundary=await p.evaluate(()=>qa.inspect());
 // Chromium localStorage writeback is asynchronous; leave a bounded 6s while the owner remains blocked at the exact phase. This is process-kill, not instantaneous power loss.
 await sleep(6000);const killed=await kill(lab);
 const second=await launch(profile);const after=await second.page.evaluate(()=>qa.inspect());assertPrior(before,after,seed);assert.equal(after.rows.length,2);
 const row=after.rows.find(r=>r.id===operation.id),projected=phase!=='prepared';assert.equal(row.phase,projected?'done':'prepared');assert.equal(!!row.receipt,projected);
 assert.equal(JSON.parse(after.raw).books.length,projected?2:1);if(projected)assert.deepEqual(JSON.parse(after.raw).books[1],operation.book);else assert.equal(after.raw,before.raw);
 assert.deepEqual(await second.page.evaluate(k=>qa.read(k),seed.book.textKey),{hash:seed.hash,missing:false});assert.deepEqual(await second.page.evaluate(k=>qa.read(k),operation.book.textKey),{hash:operation.hash,missing:false});
 const repeat=await second.page.evaluate(async()=>{const {createLibraryRepository}=await import('/prototype/library-repository.mjs');await createLibraryRepository(localStorage);return qa.inspect();});assert.deepEqual(repeat,after);
 const evidence={phase,killed,newPid:second.child.pid,oldRaw:before.raw,boundaryRaw:atBoundary.raw,recoveredRaw:after.raw,operation:row,priorHash:seed.hash,sourceHash:operation.hash};await close(second);return evidence;
}
(async()=>{try{server.listen(0,'127.0.0.1');await once(server,'listening');origin='http://127.0.0.1:'+server.address().port;const report={origin,quota:null,kills:[]};if(!process.argv.includes('--kills-only')){report.quota=await quota();console.log('PASS actual IndexedDB QuotaExceededError, exact retry');writeFileSync(join(root,'quota-report.json'),JSON.stringify(report,null,2));}for(const phase of process.argv.includes('--quota-only')?[]:['prepared','projected','finalized']){report.kills.push(await interruption(phase));console.log('PASS actual Chromium hard kill '+phase);}assert.deepEqual(errors,[]);assert.deepEqual(external,[]);report.result='PASS';report.errors=errors;report.external=external;writeFileSync(join(root,'report.json'),JSON.stringify(report,null,2));console.log('Evidence: '+join(root,'report.json'));}finally{if(active){active.child.kill('SIGKILL');await active.exit.catch(()=>{});}server.closeAllConnections();server.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
