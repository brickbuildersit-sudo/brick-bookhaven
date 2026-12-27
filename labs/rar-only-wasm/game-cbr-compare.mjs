// Actual room/library file input, existing importer + IndexedDB + graphical reader.
// Only RAR core route differs; synthetic assets, fresh browser context, offline network.
import {chromium} from 'playwright';
import {readFileSync,existsSync,writeFileSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
const [mode,fixturesDir,vendorDir,rarDir,report,stage]=process.argv.slice(2),root=resolve(stage||'.');
assert(['legacy','candidate'].includes(mode));const fixtures=JSON.parse(readFileSync(resolve(fixturesDir,'manifest.json'))),vendor=resolve(vendorDir),origin='https://appassets.androidplatform.net';
const sha=b=>createHash('sha256').update(b).digest('hex');
const original=readFileSync(resolve(root,'prototype/rar-worker-r49.js'),'utf8'),marker=original.indexOf('/* Local, dedicated WebWorker.');
assert(marker>0);const wasm=readFileSync(resolve(rarDir,'bsdtar-core.wasm'));
const factory=mode==='candidate'?readFileSync(resolve(rarDir,'bsdtar-core.js'),'utf8'):null;
if(factory){assert.equal(sha(wasm),'efda416e35a3238698188806879ea22fb9978d28bdd5d712804a34abb8272ab8');assert.equal(sha(Buffer.from(factory)),'755498b696656bd95b2365c1747abdc9dbb8225b2ee8715fb51e5a9d2abb50d8');}
else assert.equal(sha(wasm),'32a805935a2034b8c5be67eea61349c2861669b3a5ec803e710578bc660ada66');
const worker=stage?original:mode==='candidate'?factory+'\n;\n'+original.slice(marker):original;
const contentType={'.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.html':'text/html','.css':'text/css','.wasm':'application/wasm','.svg':'image/svg+xml'};
function asset(url){const scenery=url.includes('backgrounds/')||url.includes('room-clean-candidate'),cabinet=url.includes('/cabinet/');const w=scenery?1448:cabinet?900:200,h=scenery?1086:cabinet?1300:240;return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#784a38"/></svg>`;}
const browser=await chromium.launch({headless:true,executablePath:process.env.BOOKHAVEN_LAB_CHROME,args:['--no-sandbox']});
try{
 const ctx=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'}),page=await ctx.newPage(),errors=[],external=[],results=[];
 const cdp=await ctx.newCDPSession(page);page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))console.log('console',m.text().slice(0,160));});
 await ctx.route('**/*',async r=>{
  const u=new URL(r.request().url());if(u.origin!==origin){if(!['data:','blob:'].includes(u.protocol))external.push(u.origin);return r.abort();}
  if(u.pathname==='/motion-assets/flow-manifest.json')return r.fulfill({contentType:'application/json',body:'{"schema":1,"clips":{}}'});
  if(u.pathname==='/assets/r24/asset-manifest.json')return r.fulfill({contentType:'application/json',body:JSON.stringify({schema:1,cabinet:{width:904,height:1482,carcass:'assets/cabinet/synthetic-carcass.png',doorLeft:{file:'assets/cabinet/synthetic-left.png',closedRect:[60,180,392,960],pivotInDoorNormalized:[0,.5],swingDeg:-105},doorRight:{file:'assets/cabinet/synthetic-right.png',closedRect:[452,180,392,960],pivotInDoorNormalized:[1,.5],swingDeg:105},shelfOpenings:[200,520,840].map(y=>({rect:[80,y,744,300],baseY:y+300}))}})});
  if(u.pathname.startsWith('/assets/')&&/\.(png|webp|svg)$/.test(u.pathname))return r.fulfill({contentType:'image/svg+xml',body:asset(u.pathname)});
  if(u.pathname==='/prototype/rar-worker-r49.js')return r.fulfill({contentType:'text/javascript',body:worker});
  if(u.pathname==='/prototype/vendor/libarchive-r49/bsdtar-core.wasm')return r.fulfill({contentType:'application/wasm',body:wasm});
  if(!/^\/prototype\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+$/.test(u.pathname))return r.fulfill({status:404});
  const name=u.pathname.slice('/prototype/'.length),f=name.startsWith('vendor/')?resolve(vendor,name.slice(7)):resolve(root,'prototype',name);
  if(!existsSync(f))return r.fulfill({status:404});return r.fulfill({contentType:contentType[extname(name)]||'application/octet-stream',body:readFileSync(f)});
 });
 async function boot(){await page.goto(origin+'/prototype/index.html');await page.waitForFunction(()=>window.bookhavenQA?.ready&&window.bookhavenQA.snapshot().frames>1,{timeout:30000});}
 async function library(){if(!await page.locator('#local-book-input').count())await page.locator('#library').click();await page.locator('#local-book-input').waitFor({state:'attached'});}
 async function books(){return page.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books?.filter(b=>b.format==='cbr')||[]);}
 async function waitCount(n){await page.waitForFunction(n=>(JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books||[]).filter(b=>b.format==='cbr').length===n,n,{timeout:180000});}
 async function heap(){const m=await cdp.send('Runtime.getHeapUsage');return {used:m.usedSize,total:m.totalSize};}
 async function inspect(b){return page.evaluate(async b=>{
  const {getComic}=await import('/prototype/comic-library.mjs'),{getAssignedCover}=await import('/prototype/assigned-covers.mjs');
  const digest=async blob=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');
  const pages=await getComic(b.comicKey),cover=b.coverFront?await getAssignedCover(b.coverFront):null;
  return {title:b.title,contentHash:b.contentHash,entryId:b.entryId,incarnation:b.incarnation,comicKey:b.comicKey,pages:await Promise.all(pages.map(async p=>({name:p.name,hash:await digest(p.blob),width:p.width,height:p.height}))),coverHash:cover?await digest(cover):null};
 },b);}
 async function searchBook(title,n=0){const search=page.getByRole('button',{name:'Buscar en la biblioteca',exact:true}),field=page.getByRole('searchbox',{name:'Buscar un libro'});if(!await field.isVisible())await search.click();await field.fill(title);await page.waitForTimeout(500);const handles=page.getByRole('button',{name:'Abrir librero por los tiradores',exact:true});if(await handles.count()&&await handles.isVisible())await handles.click({force:true});await page.getByRole('button',{name:`Abrir ficha de ${title}`,exact:true}).nth(n).click({force:true,timeout:12000});await page.getByRole('button',{name:'Leer',exact:true}).click({force:true});}
 async function readyPage(n){await page.waitForFunction(n=>{const s=document.querySelector('.cr2'),img=s?.querySelector('.cr2-body img');return s?.dataset.rendering==='false'&&img?.complete&&img.naturalWidth===100&&img.naturalHeight===150&&s.querySelector('.cr2-status')?.textContent.includes(n+' / 2');},n,{timeout:20000});return page.locator('.cr2-body img').first().evaluate(async i=>{const c=document.createElement('canvas');c.width=1;c.height=1;const ctx=c.getContext('2d');ctx.drawImage(i,0,0,1,1);return Array.from(ctx.getImageData(0,0,1,1).data);});}
 async function closeReader(){await page.getByRole('button',{name:'Cerrar cómic',exact:true}).click({force:true});await page.waitForTimeout(300);}
 await boot();await library();
 let count=0;
 for(const f of fixtures.filter(x=>!x.hostile)){
  const before=await heap(),at=performance.now();await page.locator('#local-book-input').setInputFiles(resolve(fixturesDir,f.name));await waitCount(++count);const elapsed=performance.now()-at;await page.waitForTimeout(400);
  const row=(await books()).at(-1),actual=await inspect(row);assert.equal(actual.title,f.title);assert.deepEqual(actual.pages,f.pages);assert(actual.coverHash,'cover not persisted');
  results.push({...actual,size:f.size,archiveSha:f.hash,format:f.version,elapsedMs:Math.round(elapsed),heapBefore:before,heapAfter:await heap()});console.log('PASS import',mode,f.name,f.version,f.size,Math.round(elapsed));
 }
 const same=results.filter(x=>x.title==='QA same title');assert.equal(same.length,2);assert.notEqual(same[0].entryId,same[1].entryId);assert.notEqual(same[0].comicKey,same[1].comicKey);assert.notEqual(same[0].contentHash,same[1].contentHash);assert(same.every(x=>x.contentHash.startsWith('sha256-chunks-v1:')));
 for(const f of fixtures.filter(x=>x.hostile)){
  const before=await books();await page.locator('#local-book-input').setInputFiles(resolve(fixturesDir,f.name));await page.waitForTimeout(2500);assert.deepEqual(await books(),before);
  const parserError=await page.evaluate(async encoded=>{const {readRarEntries}=await import('/prototype/rar-reader-r49.mjs');try{await readRarEntries(Uint8Array.from(atob(encoded),c=>c.charCodeAt(0)),{select:()=>true});return null;}catch(e){return String(e.message);}},readFileSync(resolve(fixturesDir,f.name)).toString('base64'));
  assert(parserError,'Hostile archive accepted by parser');results.push({hostile:f.hostile,parserError,shelfUnchanged:true});console.log('PASS parser rejection and no shelf mutation',f.hostile,parserError);
 }
 for(const title of ['QA RAR4','QA RAR5','QA same title']){
  await library();await searchBook(title);const first=await readyPage(1);await page.getByRole('button',{name:'Página siguiente',exact:true}).click({force:true});const second=await readyPage(2);assert.notDeepEqual(first,second);await closeReader();results.find(x=>x.title===title).reader=[first,second];console.log('PASS actual reader',title,first,second);
 }
 await library();await searchBook('QA same title',1);const otherPixel=await readyPage(1);assert.notDeepEqual(otherPixel,results.find(x=>x.title==='QA same title').reader[0]);await closeReader();results.filter(x=>x.title==='QA same title')[1].reader=[otherPixel];
 await boot();await library();assert.equal((await books()).length,4);await searchBook('QA same title',0);const samePage=await readyPage(2);assert.deepEqual(samePage,results.find(x=>x.title==='QA same title').reader[1]);await closeReader();await library();await searchBook('QA same title',1);assert.deepEqual(await readyPage(1),otherPixel);await closeReader();console.log('PASS separate same-title 68MiB CBR progress after cold reload');
 await library();await searchBook('QA RAR5');const persisted=await readyPage(2);assert.deepEqual(persisted,results.find(x=>x.title==='QA RAR5').reader[1]);console.log('PASS cold reader page2');
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 writeFileSync(report,JSON.stringify({mode,wasmSha256:sha(wasm),wasmBytes:wasm.length,results,errors,external,status:'PASS'},null,2));console.log('PASS staged comparison',mode);
}finally{await browser.close();}
