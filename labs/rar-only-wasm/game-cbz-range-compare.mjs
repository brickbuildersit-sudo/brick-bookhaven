// Actual large synthetic CBZ import + reader; same source and public vendor, only parser differs.
import {chromium} from 'playwright';
import {readFileSync,existsSync,writeFileSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync,execFile} from 'node:child_process';
import {promisify} from 'node:util';
import assert from 'node:assert/strict';
import {performance} from 'node:perf_hooks';
const [mode,fixture,vendorDir,report]=process.argv.slice(2),root=resolve('.'),vendor=resolve(vendorDir),origin='https://appassets.androidplatform.net';
assert(['before','range'].includes(mode));
const previous=execFileSync('git',['show','d6d4bd33206c7baa6c19a3f28ac88f72b7a26829:prototype/comic-library.mjs']);
const sha=b=>createHash('sha256').update(b).digest('hex'),archiveSha=sha(readFileSync(fixture));
const contentType={'.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.html':'text/html','.css':'text/css','.wasm':'application/wasm','.svg':'image/svg+xml'};
function asset(url){const scenery=url.includes('backgrounds/')||url.includes('room-clean-candidate'),cabinet=url.includes('/cabinet/');const w=scenery?1448:cabinet?900:200,h=scenery?1086:cabinet?1300:240;return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#784a38"/></svg>`;}
const browser=await chromium.launch({headless:true,executablePath:process.env.BOOKHAVEN_LAB_CHROME,args:['--no-sandbox']});
try{
 const ctx=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'}),page=await ctx.newPage(),errors=[],external=[],results=[];
 await ctx.addInitScript(()=>{const old=Blob.prototype.arrayBuffer;window.rangeQA={calls:[],bitmap:{active:0,max:0,calls:0}};Blob.prototype.arrayBuffer=function(){rangeQA.calls.push(this.size);return old.apply(this,arguments)};const create=window.createImageBitmap;window.createImageBitmap=async function(){rangeQA.bitmap.calls++;rangeQA.bitmap.active++;rangeQA.bitmap.max=Math.max(rangeQA.bitmap.max,rangeQA.bitmap.active);try{return await create.apply(this,arguments)}finally{rangeQA.bitmap.active--}}});
 const cdp=await ctx.newCDPSession(page);page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))console.log('console',m.text().slice(0,160));});
 await ctx.route('**/*',async r=>{
  const u=new URL(r.request().url());if(u.origin!==origin){if(!['data:','blob:'].includes(u.protocol))external.push(u.origin);return r.abort();}
  if(u.pathname==='/motion-assets/flow-manifest.json')return r.fulfill({contentType:'application/json',body:'{"schema":1,"clips":{}}'});
  if(u.pathname==='/assets/r24/asset-manifest.json')return r.fulfill({contentType:'application/json',body:JSON.stringify({schema:1,cabinet:{width:904,height:1482,carcass:'assets/cabinet/synthetic-carcass.png',doorLeft:{file:'assets/cabinet/synthetic-left.png',closedRect:[60,180,392,960],pivotInDoorNormalized:[0,.5],swingDeg:-105},doorRight:{file:'assets/cabinet/synthetic-right.png',closedRect:[452,180,392,960],pivotInDoorNormalized:[1,.5],swingDeg:105},shelfOpenings:[200,520,840].map(y=>({rect:[80,y,744,300],baseY:y+300}))}})});
  if(u.pathname.startsWith('/assets/')&&/\.(png|webp|svg)$/.test(u.pathname))return r.fulfill({contentType:'image/svg+xml',body:asset(u.pathname)});
  if(u.pathname==='/prototype/comic-library.mjs'&&mode==='before')return r.fulfill({contentType:'text/javascript',body:previous});
  if(!/^\/prototype\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+$/.test(u.pathname))return r.fulfill({status:404});
  const name=u.pathname.slice('/prototype/'.length),f=name.startsWith('vendor/')?resolve(vendor,name.slice(7)):resolve(root,'prototype',name);
  if(!existsSync(f))return r.fulfill({status:404});return r.fulfill({contentType:contentType[extname(name)]||'application/octet-stream',body:readFileSync(f)});
 });
 async function boot(){await page.goto(origin+'/prototype/index.html');await page.waitForFunction(()=>window.bookhavenQA?.ready&&window.bookhavenQA.snapshot().frames>1,{timeout:30000});}
 async function library(){if(!await page.locator('#local-book-input').count())await page.locator('#library').click();await page.locator('#local-book-input').waitFor({state:'attached'});}
 async function books(){return page.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books?.filter(b=>b.format==='cbz')||[]);}
 async function waitCount(n){await page.waitForFunction(n=>(JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books||[]).filter(b=>b.format==='cbz').length===n,n,{timeout:180000});}
 async function heap(){const m=await cdp.send('Runtime.getHeapUsage');return {used:m.usedSize,total:m.totalSize};}
 async function inspect(b){return page.evaluate(async b=>{
  const {getComic}=await import('/prototype/comic-library.mjs'),{getAssignedCover}=await import('/prototype/assigned-covers.mjs');
  const digest=async blob=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');
  const pages=await getComic(b.comicKey),cover=b.coverFront?await getAssignedCover(b.coverFront):null;
  return {title:b.title,contentHash:b.contentHash,entryId:b.entryId,incarnation:b.incarnation,comicKey:b.comicKey,pages:await Promise.all(pages.map(async p=>({name:p.name,hash:await digest(p.blob),width:p.width,height:p.height}))),coverHash:cover?await digest(cover):null};
 },b);}
 async function searchBook(title,n=0){const search=page.getByRole('button',{name:'Buscar en la biblioteca',exact:true}),field=page.getByRole('searchbox',{name:'Buscar un libro'});if(!await field.isVisible())await search.click();await field.fill(title);await page.waitForTimeout(500);const handles=page.getByRole('button',{name:'Abrir librero por los tiradores',exact:true});if(await handles.count()&&await handles.isVisible())await handles.click({force:true});await page.getByRole('button',{name:`Abrir ficha de ${title}`,exact:true}).nth(n).click({force:true,timeout:12000});await page.getByRole('button',{name:'Leer',exact:true}).click({force:true});}
 async function readyPage(n){await page.waitForFunction(n=>{const s=document.querySelector('.cr2'),img=s?.querySelector('.cr2-body img');return s?.dataset.rendering==='false'&&img?.complete&&img.naturalWidth===1600&&img.naturalHeight===2400&&s.querySelector('.cr2-status')?.textContent.includes(n+' / 7');},n,{timeout:20000});return page.locator('.cr2-body img').first().evaluate(async i=>{const c=document.createElement('canvas');c.width=1;c.height=1;const ctx=c.getContext('2d');ctx.drawImage(i,0,0,1,1);return Array.from(ctx.getImageData(0,0,1,1).data);});}
 async function closeReader(){await page.getByRole('button',{name:'Cerrar cómic',exact:true}).click({force:true});await page.waitForTimeout(300);}

 await boot();await library();const initial=await heap(),at=performance.now(),processSamples=[],browserCdp=await browser.newBrowserCDPSession();
 let sampling=true;const sample=async()=>{try{const own=(await browserCdp.send('SystemInfo.getProcessInfo')).processInfo.map(p=>p.id).filter(Number.isSafeInteger);if(!own.length)return;const {stdout}=await promisify(execFile)('powershell.exe',['-NoProfile','-NonInteractive','-Command','Get-Process -Id '+own.join(',')+' -ErrorAction SilentlyContinue | Select-Object Id,WorkingSet64,PrivateMemorySize64 | ConvertTo-Json -Compress']);const rows=JSON.parse(stdout||'[]'),list=Array.isArray(rows)?rows:[rows];processSamples.push({elapsedMs:Math.round(performance.now()-at),workingSetBytes:list.reduce((n,x)=>n+x.WorkingSet64,0),privateBytes:list.reduce((n,x)=>n+x.PrivateMemorySize64,0),processes:list.length})}catch(error){processSamples.push({error:String(error)})}};
 const sampler=(async()=>{while(sampling){await sample();await new Promise(r=>setTimeout(r,350))}})();
 try{await page.locator('#local-book-input').setInputFiles(resolve(fixture));await waitCount(1)}finally{sampling=false;await sampler;}
 const elapsedMs=performance.now()-at,after=await heap(),ranges=await page.evaluate(()=>window.rangeQA);
 assert(ranges.calls.length);const maxRead=Math.max(...ranges.calls),totalRead=ranges.calls.reduce((a,b)=>a+b,0);
 if(mode==='range')assert(maxRead<=4*1024*1024);else assert(maxRead>64*1024*1024);
 const book=(await books())[0],actual=await inspect(book);assert.equal(actual.pages.length,7);assert(actual.coverHash);console.log('PASS import',mode,elapsedMs,'maxRead',maxRead,'totalRead',totalRead);
 await library();await searchBook(book.title);const pixels=[await readyPage(1)];
 for(let i=2;i<=7;i++){await page.getByRole('button',{name:'Página siguiente',exact:true}).click({force:true});pixels.push(await readyPage(i));}
 assert.equal(new Set(pixels.map(JSON.stringify)).size,7);await closeReader();
 await boot();await library();await searchBook(book.title);assert.deepEqual(await readyPage(7),pixels[6]);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 writeFileSync(report,JSON.stringify({mode,archiveSha,actual,pixels,elapsedMs,heapBefore:initial,heapAfter:after,processSamples,maxRead,totalRead,rangeCalls:ranges.calls.length,bitmapCallsDuringImport:ranges.bitmap.calls,maxConcurrentBitmapCalls:ranges.bitmap.max,errors,external},null,2));console.log('PASS actual page progression and cold reopen',mode);
}finally{await browser.close()}
