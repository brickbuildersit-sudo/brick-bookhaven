// Actual index/game, real UI, real browser readers and old IndexedDB; native channel MOCK.
import {chromium} from 'playwright';
import portable from '@sparticuz/chromium';
import {readFileSync,existsSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {makeMockAuthority,assertNegatives} from './mock-native-authority.mjs';
import {stagedSource} from './stage.mjs';
const root=resolve('.'),lab=resolve(root,'labs/native-durable-media/game-vertical'),vendor=resolve(process.env.BOOKHAVEN_PUBLIC_VENDOR||'prototype/vendor');
const origin='https://appassets.androidplatform.net',chooser=process.env.BOOKHAVEN_LAB_FIXTURE_CHOOSER==='1';
const mock=makeMockAuthority();await assertNegatives();
const contentType={'.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.html':'text/html','.css':'text/css','.wasm':'application/wasm','.pdf':'application/pdf','.txt':'text/plain','.svg':'image/svg+xml'};
function asset(url){const scenery=url.includes('backgrounds/')||url.includes('room-clean-candidate'),cabinet=url.includes('/cabinet/');const w=scenery?1448:cabinet?900:200,h=scenery?1086:cabinet?1300:240;return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#784a38"/></svg>`;}
const browser=await chromium.launch({headless:true,executablePath:process.env.BOOKHAVEN_LAB_CHROME||await portable.executablePath(),args:process.env.BOOKHAVEN_LAB_CHROME?["--no-sandbox"]:portable.args});
try{
 const ctx=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'}),page=await ctx.newPage();const errors=[],external=[];
 page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error'&&!m.text().includes('404'))console.log('browser error',m.text().slice(0,200));});
 await ctx.exposeBinding('nativeMockRequest',async({frame},r)=>{assert.equal(frame,page.mainFrame());assert.equal(new URL(frame.url()).searchParams.get('nav'),r.nav);return mock.request(r);});
 await ctx.addInitScript(()=>{window.BookhavenSecureNative={postMessage(raw){const req=JSON.parse(raw);window.nativeMockRequest(req).then(reply=>this.onmessage?.({data:JSON.stringify(reply)}),()=>this.onmessage?.({data:JSON.stringify({id:req.id,nav:req.nav,ok:false,error:'MOCK_DENIED'})}));}};});
 await ctx.route('**/*',async r=>{
  const u=new URL(r.request().url());if(u.origin!==origin){if(!['data:','blob:'].includes(u.protocol))external.push(u.origin);return r.abort();}
  if(u.pathname.startsWith('/__native_book/')){try{const nav=new URL(r.request().frame().url()).searchParams.get('nav'),f=mock.range(u.pathname.split('/').at(-1),r.request().headers().range,nav);return r.fulfill({status:206,headers:{'content-type':f.kind==='pdf'?'application/pdf':'text/plain','content-range':`bytes 0-${f.size-1}/${f.size}`,'content-length':String(f.size),'cache-control':'no-store'},body:f.bytes});}catch{return r.fulfill({status:404});}}
  if(u.pathname.startsWith('/fixtures/')){const f=mock.fixtures.get(u.pathname.split('/').at(-1));return f?r.fulfill({body:f.bytes,contentType:f.kind==='pdf'?'application/pdf':'text/plain'}):r.fulfill({status:404});}
  if(u.pathname==='/motion-assets/flow-manifest.json')return r.fulfill({contentType:'application/json',body:'{"schema":1,"clips":{}}'});
  if(u.pathname==='/assets/r24/asset-manifest.json')return r.fulfill({contentType:'application/json',body:JSON.stringify({schema:1,cabinet:{width:904,height:1482,carcass:'assets/cabinet/synthetic-carcass.png',doorLeft:{file:'assets/cabinet/synthetic-left.png',closedRect:[60,180,392,960],pivotInDoorNormalized:[0,.5],swingDeg:-105},doorRight:{file:'assets/cabinet/synthetic-right.png',closedRect:[452,180,392,960],pivotInDoorNormalized:[1,.5],swingDeg:105},shelfOpenings:[200,520,840].map(y=>({rect:[80,y,744,300],baseY:y+300}))}})});
  if(u.pathname.startsWith('/assets/')&&/\.(png|webp|svg)$/.test(u.pathname))return r.fulfill({contentType:'image/svg+xml',body:asset(u.pathname)});
  if(!/^\/prototype\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+$/.test(u.pathname))return r.fulfill({status:404});
  const name=u.pathname.slice('/prototype/'.length),overlay=stagedSource(root,name);
  if(overlay!==null)return r.fulfill({contentType:contentType[extname(name)],body:overlay});
  if(chooser&&name==='native-game-bootstrap.mjs')return r.fulfill({contentType:'text/javascript',body:"import {startNativeGame} from './native-game-composition.mjs';import {installChooser} from './android-fixture-chooser.mjs';startNativeGame().then(installChooser).catch(()=>{});"});
  let f=resolve(root,'prototype',name);
  if(['game-native-authority.mjs','native-large-profile.mjs','native-cbr-pages.mjs','secure-host-contract.mjs','native-game-composition.mjs','visible-frame-readiness.mjs','native-game-bootstrap.mjs','android-fixture-chooser.mjs','serial-storage-transport.mjs','legacy-derived.mjs','legacy-derived-migration.mjs','native-activation-receipt.mjs'].includes(name))f=resolve(lab,name);
  else if(name==='secure-native.mjs')f=resolve(root,'android-build/lab/g17-real-adapter/assets/prototype/secure-native.mjs');
  else if(name.startsWith('vendor/pdfjs/'))f=resolve(vendor,name.slice('vendor/'.length));
  if(!existsSync(f))return r.fulfill({status:404});
  return r.fulfill({contentType:contentType[extname(name)]||'application/octet-stream',body:readFileSync(f)});
 });
 async function boot(){await page.goto(origin+'/prototype/index.html?nav='+randomUUID());await page.waitForFunction(()=>document.documentElement.dataset.nativeAuthority==='ready'||document.documentElement.dataset.nativeAuthority==='blocked',{timeout:60000});const state=await page.locator('html').getAttribute('data-native-authority');if(state!=='ready')throw Error(await page.locator('#native-authority-state').innerText());await page.waitForFunction(()=>window.bookhavenQA?.ready&&window.bookhavenQA.snapshot().frames>1,{timeout:20000});}
 async function waitNative(predicate){for(let n=0;n<80;n++){if(predicate(mock.get()))return;await new Promise(r=>setTimeout(r,250));}throw Error('Native state timeout '+JSON.stringify({revision:mock.get().revision,books:mock.get().books.map(x=>({title:x.record.title,page:x.page,reader:x.reader})),status:await page.locator('#native-authority-state').innerText(),readerStatus:await page.locator('.cr2-status').count()?await page.locator('.cr2-status').innerText():null}));}
 async function library(){if(!await page.locator('#local-book-input').count())await page.locator('#library').click();await page.locator('#local-book-input').waitFor({state:'attached'});}
 async function importFile(name,expected){const f=mock.fixtures.get(name);if(chooser)await page.getByRole('button',{name:f.kind==='pdf'?'PDF sintético':'TXT sintético',exact:true}).click();else await page.locator('#local-book-input').setInputFiles({name,mimeType:f.kind==='pdf'?'application/pdf':'text/plain',buffer:f.bytes});await waitNative(s=>s.books.length===expected);await page.waitForTimeout(800);}
 async function searchBook(title,read=true){const search=page.getByRole('button',{name:'Buscar en la biblioteca',exact:true});const field=page.getByRole('searchbox',{name:'Buscar un libro'});if(!await field.isVisible())await search.click();await field.fill(title);await page.waitForTimeout(500);const handles=page.getByRole('button',{name:'Abrir librero por los tiradores',exact:true});if(await handles.count()&&await handles.isVisible())await handles.click({force:true});await page.getByRole('button',{name:`Abrir ficha de ${title}`,exact:true}).click({force:true,timeout:12000});if(read)await page.getByRole('button',{name:'Leer',exact:true}).click({force:true});}
 async function readyPDF(n){await page.waitForFunction(i=>{const stage=document.querySelector('.cr2'),canvas=stage?.querySelector('canvas');return stage?.dataset.rendering==='false'&&canvas?.width>0&&canvas?.height>0&&stage.querySelector('.cr2-status')?.textContent.includes(i+' / 2');},n,{timeout:20000});}
 async function closeReader(){const b=page.getByRole('button',{name:'Cerrar libro',exact:true});await b.click({force:true});await page.waitForTimeout(500);}
 mock.failNext('shadowAfter');await assert.rejects(boot());assert.equal(mock.get().mode,'SHADOW');
 const interruptedRaw=await page.evaluate(()=>[localStorage.getItem('bookhaven.reader.v2'),localStorage.getItem('bookhaven.comic.reader.v1'),localStorage.getItem('bh-native-game-migration-intent-v1')]);assert(interruptedRaw.every(Boolean));
 mock.failNext('afterCommit');await assert.rejects(boot());assert.equal(mock.get().mode,'ACTIVE');assert.equal(mock.get().books.length,2);
 mock.failNext('tamperActiveSnapshot');const trueActive=mock.get();await assert.rejects(boot());assert.deepEqual(mock.get(),trueActive);console.log('PASS tampered ACTIVE full metadata witness rejected');
 await boot();assert.equal(mock.get().books.length,2);const initial=mock.get().books.map(x=>x.record.entryId);
 assert.equal(mock.get().books[0].reader.text.notes[0].text,'Nota anterior');assert.equal(mock.get().books[0].reader.text.marks.length,1);assert.equal(mock.get().books[1].reader.graphic.index,1);
 assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('bookhaven.reader.v2'),localStorage.getItem('bookhaven.comic.reader.v1')]),interruptedRaw.slice(0,2));
 console.log('PASS shadow and activation ACK loss recover exact legacy sources, page, reader records');
 const old=await page.evaluate(()=>localStorage.getItem('bh-native-game-legacy-proof'));assert(old);
 await library();mock.failNext('importReserved');const interruptedImport=importFile('new.txt',3).catch(()=>{});
 await waitNative(s=>s.pending===1);const importRaw=await page.evaluate(()=>localStorage.getItem('bh-native-game-import-intent-v1'));assert(importRaw);
 const reserved=mock.get();const nav=randomUUID();assert.throws(()=>mock.invoke('libraryPendingImport',[reserved.revision-1],nav),/PENDING_QUERY/);const canonical=mock.invoke('libraryPendingImport',[reserved.revision],nav);assert.equal(canonical.opId,JSON.parse(importRaw).opId);assert.deepEqual(canonical.record,JSON.parse(importRaw).record);await page.evaluate(raw=>{const x=JSON.parse(raw);x.opId=crypto.randomUUID();localStorage.setItem('bh-native-game-import-intent-v1',JSON.stringify(x));},importRaw);
 await assert.rejects(boot());assert.deepEqual(mock.get(),reserved);
 await page.evaluate(()=>localStorage.removeItem('bh-native-game-import-intent-v1'));await boot();await interruptedImport;
 assert.equal(mock.get().books.length,3);assert.equal(mock.get().pending,0);assert.throws(()=>mock.invoke('libraryPendingImport',[mock.get().revision],nav),/PENDING_QUERY/);console.log('PASS actual TXT reserved import native exact operation replay without LS intent; altered op rejected',mock.get().revision);
 await library();mock.failNext('afterCommit');const lostImport=importFile('new.pdf',4).catch(()=>{});await waitNative(s=>s.pending===0&&s.books.length===4);await lostImport;await boot();
 assert.equal(mock.get().books.length,4);assert.equal(await page.evaluate(()=>localStorage.getItem('bh-native-game-import-intent-v1')),null);console.log('PASS actual PDF import lost ACK exact canonical reconciliation',mock.get().revision);
 await library();
 const txt=mock.get().books.find(x=>x.hash===mock.fixtures.get('new.txt').hash),pdf=mock.get().books.find(x=>x.hash===mock.fixtures.get('new.pdf').hash);assert(txt&&pdf);
 await searchBook(txt.record.title);await page.locator('.rv2-text').waitFor();await page.waitForFunction(()=>document.querySelector('.rv2-text')?.innerText?.includes('Párrafo'),{timeout:10000});assert.match(await page.locator('.rv2-text').innerText(),/Párrafo/);console.log('PASS actual TXT reader');await page.locator('.rv2-text').click({force:true});await page.waitForFunction(()=>document.querySelector('.rv2')?.dataset.chrome==='true');await page.getByRole('button',{name:'Mis marcadores',exact:true}).click({force:true});await page.getByRole('button',{name:'Guardar marcador aquí',exact:true}).click({force:true});await waitNative(s=>s.books.find(x=>x.record.entryId===txt.record.entryId)?.reader?.text?.marks?.length===1);console.log('PASS actual TXT marker durable mock ACK');await page.getByRole('button',{name:'Ocultar panel',exact:true}).click({force:true});
 const line=await page.locator('.rv2-text [data-block]').first().evaluate(element=>{const walker=document.createTreeWalker(element,NodeFilter.SHOW_TEXT);const node=walker.nextNode();const range=document.createRange();range.setStart(node,0);range.setEnd(node,Math.min(node.length,15));const r=range.getClientRects()[0];return {from:r.left+1,to:r.right-1,y:r.y+r.height/2};});
 await page.mouse.move(line.from,line.y);await page.mouse.down();await page.mouse.move(line.to,line.y,{steps:12});await page.mouse.up();await page.getByRole('textbox',{name:'Nota personal'}).fill('Nota de prueba');await page.getByRole('button',{name:'Guardar nota',exact:true}).click({force:true});await waitNative(s=>s.books.find(x=>x.record.entryId===txt.record.entryId)?.reader?.text?.notes?.length===1);console.log('PASS actual TXT note durable mock ACK');const noteClose=page.getByRole('button',{name:'Ocultar panel',exact:true});if(await noteClose.isVisible())await noteClose.click({force:true});
 await closeReader();await library();await searchBook(txt.record.title,false);await page.getByRole('button',{name:'Mover a colección',exact:true}).click({force:true});await page.getByRole('button',{name:'Nueva colección',exact:true}).click();await page.getByRole('textbox',{name:'Nombre de nueva colección'}).fill('Colección de prueba');await page.getByRole('button',{name:'Mover libro',exact:true}).click();await waitNative(s=>s.books.find(x=>x.record.entryId===txt.record.entryId)?.record?.collectionPathOverride?.[0]?.title==='Colección de prueba');await page.getByRole('dialog',{name:'Mover a colección'}).waitFor({state:'hidden'});assert.equal(mock.get().books.find(x=>x.record.entryId===txt.record.entryId).reader.text.marks.length,1);assert.equal(mock.get().books.find(x=>x.record.entryId===txt.record.entryId).reader.text.notes.length,1);console.log('PASS actual collection move with reader record intact');
 const unrelated=mock.get().books[0];await searchBook(txt.record.title,false);await page.getByRole('button',{name:'Mover a colección',exact:true}).click({force:true});await page.getByRole('button',{name:'Nueva colección',exact:true}).click();await page.getByRole('textbox',{name:'Nombre de nueva colección'}).fill('Segunda colección');mock.failNext('tamperMoveSnapshot');await page.getByRole('button',{name:'Mover libro',exact:true}).click({force:true});
 await page.waitForFunction(()=>document.querySelector('#native-authority-state')?.dataset.state==='error');assert.deepEqual(mock.get().books[0],unrelated);await boot();await library();console.log('PASS actual move rejects unrelated tampered response before adoption, canonical reload intact');await searchBook(pdf.record.title);await readyPDF(1);await page.getByRole('button',{name:'Página siguiente',exact:true}).click({force:true});await waitNative(s=>s.books.find(x=>x.record.entryId===pdf.record.entryId)?.page===2);console.log('PASS actual PDF page2 with durable mock ACK');
 const beforeText=mock.log.filter(x=>x.op==='range'&&x.hash===txt.hash).length;await boot();assert.equal(mock.get().books.length,4);assert.deepEqual(mock.get().books.slice(0,2).map(x=>x.record.entryId),initial);assert.equal(await page.evaluate(()=>localStorage.getItem('bh-native-game-legacy-proof')),old);
 await library();await searchBook(txt.record.title);await page.locator('.rv2-text').waitFor();
 await page.waitForFunction(()=>document.querySelector('.rv2-text')?.innerText?.includes('Párrafo'));
 assert(mock.log.filter(x=>x.op==='range'&&x.hash===txt.hash).length>beforeText,'Cold TXT must read native source');
 await page.locator('.rv2-text').click({force:true});await page.getByRole('button',{name:'Mis marcadores',exact:true}).click({force:true});
 await page.getByText('Nota de prueba',{exact:true}).waitFor();await page.getByRole('button',{name:'Ocultar panel',exact:true}).click({force:true});
 console.log('PASS cold TXT reads native source and reopens saved note');await closeReader();await library();
 const beforeUnfile=mock.get().books.find(x=>x.record.entryId===txt.record.entryId);assert.equal(beforeUnfile.record.collectionPathOverride[0].title,'Segunda colección');
 await searchBook(txt.record.title,false);await page.getByRole('button',{name:'Mover a colección',exact:true}).click({force:true});
 await page.getByRole('radio',{name:'Sin colección',exact:true}).click({force:true});await page.getByRole('button',{name:'Mover libro',exact:true}).click({force:true});
 await waitNative(s=>!Object.hasOwn(s.books.find(x=>x.record.entryId===txt.record.entryId).record,'collectionPathOverride'));
 await page.getByRole('dialog',{name:'Mover a colección'}).waitFor({state:'hidden'});
 assert.notEqual(await page.locator('#native-authority-state').getAttribute('data-state'),'error');
 const unfiled=mock.get().books.find(x=>x.record.entryId===txt.record.entryId);assert.equal(unfiled.page,beforeUnfile.page);assert.deepEqual(unfiled.reader,beforeUnfile.reader);
 await boot();assert.deepEqual(mock.get().books.find(x=>x.record.entryId===txt.record.entryId),unfiled);console.log('PASS actual Sin colección canonical absent override, ACK and reload retain notes/marks/page');
 await library();await searchBook(pdf.record.title);await readyPDF(2);console.log('PASS actual PDF page2 after reload and legacy unchanged');const savedTxt=mock.get().books.find(x=>x.record.entryId===txt.record.entryId);assert.equal(savedTxt.reader.text.marks.length,1);assert.equal(savedTxt.reader.text.notes[0].text,'Nota de prueba');assert(!Object.hasOwn(savedTxt.record,'collectionPathOverride'));mock.failNext('quota');await page.getByRole('button',{name:'Página anterior',exact:true}).click({force:true});await page.waitForFunction(()=>document.querySelector('#native-authority-state')?.dataset.state==='error');assert.equal(mock.get().books.find(x=>x.record.entryId===pdf.record.entryId).page,2);console.log('PASS actual reader quota shows unconfirmed and preserves prior native page');await boot();assert.equal(mock.get().books.find(x=>x.record.entryId===pdf.record.entryId).page,2);await library();await searchBook(pdf.record.title);await readyPDF(2);mock.failNext('afterCommit');await page.getByRole('button',{name:'Página anterior',exact:true}).click({force:true});await page.waitForFunction(()=>document.querySelector('#native-authority-state')?.dataset.state==='error');assert.equal(mock.get().books.find(x=>x.record.entryId===pdf.record.entryId).page,1);await boot();await library();await searchBook(pdf.record.title);await readyPDF(1);console.log('PASS actual lost ACK reload recovers committed page without duplicate write');
 const metadataAllowed=new Set(['title','format','metadata','warnings','contentHash','entryId','incarnation','identityVersion','pdfKey','textKey','hasStructure','collectionPathOverride','legacyReaderIdentity']);
 for(const row of mock.get().books){const b=row.record;assert(Object.keys(b).every(k=>metadataAllowed.has(k)),'Not admitted by native fixture schema');assert.equal(b.identityVersion,1);assert(Array.isArray(b.warnings));assert(b.warnings.length<=8);
  if(b.format==='pdf'){assert.equal(b.metadata.pages,2);assert.equal(b.metadata.title,b.title);assert(!b.metadata.author&&!b.metadata.language);}else assert.deepEqual(b.metadata,{});
 }
 console.log('PASS actual fixture record fields match strict native schema profile');
 const finalNative=mock.get();assert.deepEqual(await page.evaluate(()=>[localStorage.getItem('bookhaven.reader.v2'),localStorage.getItem('bookhaven.comic.reader.v1')]),interruptedRaw.slice(0,2));
 await page.evaluate(()=>localStorage.setItem('bookhaven.reader.v2','{malformed'));await assert.rejects(boot());
 assert.deepEqual(mock.get(),finalNative);await page.evaluate(raw=>localStorage.setItem('bookhaven.reader.v2',raw),interruptedRaw[0]);
 await boot();assert.deepEqual(mock.get(),finalNative);console.log('PASS malformed legacy record fails closed without mutation; exact restore reopens');
  const beforeLostShelf=mock.get(),beforeLostShelfCalls=mock.log.length;
 const oldShelf=await page.evaluate(()=>localStorage.getItem('bookhaven-lab-state'));assert(oldShelf);
 for(const value of [null,'{}']){
  await page.evaluate(v=>{const k='bookhaven-lab-state';if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);},value);
  await assert.rejects(boot(),/Missing or malformed legacy shelf; recovery required/);
  assert.deepEqual(mock.get(),beforeLostShelf);assert.equal(mock.log.length,beforeLostShelfCalls);
  assert.equal(await page.evaluate(()=>localStorage.getItem('bookhaven-lab-state')),value);
  assert.equal(await page.locator('main').evaluate(x=>x.inert),true);
 }
 await page.evaluate(v=>localStorage.setItem('bookhaven-lab-state',v),oldShelf);await boot();assert.deepEqual(mock.get(),beforeLostShelf);
 console.log('PASS ACTIVE missing/malformed legacy shelf fails closed, exact restore reopens, no reseed or native writes');
 const beforeLegacyAdmission=mock.get(),beforeLegacyCalls=mock.log.length;
 await ctx.addInitScript(()=>{window.BookhavenAndroid={};});await assert.rejects(boot());
 assert.equal(await page.locator('html').getAttribute('data-native-authority'),'blocked');
 assert.equal(await page.locator('main').evaluate(x=>x.inert),true);
 assert.match(await page.locator('#native-authority-state').innerText(),/Legacy LAB bridge present/);
 assert.deepEqual(mock.get(),beforeLegacyAdmission);assert.equal(mock.log.length,beforeLegacyCalls);
 console.log('PASS actual game rejects injected legacy interface before native operation');
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('PASS actual staged game; native transport MOCK only, Android NOT_RUN.');
}finally{await browser.close();}
