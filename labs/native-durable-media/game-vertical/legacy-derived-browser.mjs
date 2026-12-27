// Actual legacy IndexedDB codecs/decoded records, pinned local public parsers.
// No native activation or Android migration is claimed by this test.
import {chromium} from 'playwright';
import portable from '@sparticuz/chromium';
import {readFileSync,existsSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const origin='https://legacy-derived-lab.invalid',vendor=resolve(process.env.BOOKHAVEN_PUBLIC_VENDOR||'prototype/vendor'),lab=resolve('labs/native-durable-media/game-vertical'),external=[],errors=[];
const fixturesRoot=resolve(process.env.BOOKHAVEN_LEGACY_FIXTURES||'../native-game-lab17/assets/fixtures'),epubRoot=resolve(process.env.BOOKHAVEN_LEGACY_EPUB||'../native-game-lab16/assets/fixtures'),cbrRoot=resolve(process.env.BOOKHAVEN_LEGACY_CBR||'../native-game-lab18/assets/fixtures');
const data=new Map([['new.cbz',readFileSync(resolve(fixturesRoot,'new.cbz'))],['new.epub',readFileSync(resolve(epubRoot,'new.epub'))],['small4.cbr',readFileSync(resolve(cbrRoot,'small4.cbr'))],['small5.cbr',readFileSync(resolve(cbrRoot,'small5.cbr'))]]);
const expected={'new.cbz':'1f150aaaf14152b846943346239b1dc0304db2bfd0da4bbc81fbbc1204f7d2c1','small4.cbr':'ea39ef567139853449f2f9723beff8be452b04f0c9ed1e786e4753c9b3fc2a26','small5.cbr':'e27b86896cd781b2a045565b9f4ba03d9d77463171d967a9067277b974d5120d'};
for(const [name,h] of Object.entries(expected))assert.equal(createHash('sha256').update(data.get(name)).digest('hex'),h);
const browser=await chromium.launch({headless:true,executablePath:process.env.BOOKHAVEN_LAB_CHROME||await portable.executablePath(),args:process.env.BOOKHAVEN_LAB_CHROME?['--no-sandbox']:portable.args});
try{
 const ctx=await browser.newContext();await ctx.route('**/*',r=>{
  const u=new URL(r.request().url());if(u.origin!==origin){external.push(u.origin);return r.abort();}
  if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<main>Legacy derived contract</main>'});
  if(u.pathname.startsWith('/fixture/')){const b=data.get(u.pathname.split('/').at(-1));return b?r.fulfill({body:b}):r.fulfill({status:404});}
  if(!/^\/prototype\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+$/.test(u.pathname))return r.abort();
  const rel=u.pathname.slice('/prototype/'.length),file=rel==='legacy-derived.mjs'?resolve(lab,rel):rel.startsWith('vendor/')?resolve(vendor,rel.slice('vendor/'.length)):resolve('prototype',rel);
  if(!existsSync(file))return r.fulfill({status:404});
  return r.fulfill({contentType:['.js','.mjs'].includes(extname(file))?'text/javascript':extname(file)==='.wasm'?'application/wasm':'application/octet-stream',body:readFileSync(file)});
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin);
 const result=await page.evaluate(async names=>{
  const {decodeComic,storeComicPages,getComic}=await import('/prototype/comic-library.mjs');
  const {readLocalBook}=await import('/prototype/local-books.mjs');
  const {storeBookText,hydrateBookContents,loadBookStructure}=await import('/prototype/book-content.mjs');
  const {encodeLegacyDerived,decodeLegacyDerived}=await import('/prototype/legacy-derived.mjs');
  const {contentFingerprint}=await import('/prototype/content-fingerprint.mjs');
  const {storeCoverWithColor,getAssignedCover}=await import('/prototype/assigned-covers.mjs');
  const outputs=[],canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v,same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
  for(const name of names){
   const file=new File([await (await fetch('/fixture/'+name)).blob()],name),historicalHash=await contentFingerprint(file),format=name.split('.').at(-1),book={entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),format,contentHash:historicalHash};
   let legacy;if(format==='epub'){
    const parsed=await readLocalBook(file);book.textKey=await storeBookText(parsed.content,parsed.structure);const hydrated={...book};await hydrateBookContents([hydrated]);legacy={content:hydrated.content,structure:await loadBookStructure(book.textKey)};
   }else{const {pages}=await decodeComic(file);book.comicKey=await storeComicPages(pages);legacy={pages:await getComic(book.comicKey)};}
   if(name==='new.cbz'){const front=await storeCoverWithColor(legacy.pages[0].blob),back=await storeCoverWithColor(legacy.pages[1].blob);book.coverFront=front.key;book.coverBack=back.key;legacy.covers={front:await getAssignedCover(front.key),back:await getAssignedCover(back.key)};}
   const first=await encodeLegacyDerived(book,legacy),again=await encodeLegacyDerived(book,legacy),recovered=await decodeLegacyDerived(book,first.bytes,first.derivedHash);
   if(first.derivedHash!==again.derivedHash||first.derivedHash===historicalHash)throw Error('Identity confusion');
   if(legacy.pages){for(const [i,p] of legacy.pages.entries()){const q=recovered.pages[i],bm=await createImageBitmap(q.blob);if(bm.width!==p.width||bm.height!==p.height||q.width!==p.width||q.height!==p.height||await contentFingerprint(p.blob)!==await contentFingerprint(q.blob))throw Error('Decoded parity');bm.close();}const still=await getComic(book.comicKey);if(still.length!==legacy.pages.length)throw Error('Legacy bytes changed');for(const [i,p] of still.entries())if(await contentFingerprint(p.blob)!==await contentFingerprint(legacy.pages[i].blob))throw Error('Legacy bytes changed');}
   else if(recovered.content!==legacy.content||!same(recovered.structure,legacy.structure))throw Error('Reflow parity');
   let rejects=0;for(const attempt of [()=>decodeLegacyDerived({...book,incarnation:crypto.randomUUID()},first.bytes,first.derivedHash),()=>decodeLegacyDerived({...book,contentHash:'0'.repeat(64)},first.bytes,first.derivedHash),()=>decodeLegacyDerived(book,first.bytes,'0'.repeat(64))])try{await attempt();}catch{rejects++;}
   if(rejects!==3)throw Error('Negative provenance admitted');
   if(legacy.covers){for(const role of ['front','back']){const key=book[role==='front'?'coverFront':'coverBack'],before=await contentFingerprint(legacy.covers[role]);if(await contentFingerprint(recovered.covers[role])!==before||await contentFingerprint(await getAssignedCover(key))!==before)throw Error('Historical cover bytes changed');}let missing=false;try{await encodeLegacyDerived(book,{pages:legacy.pages});}catch{missing=true;}if(!missing)throw Error('Missing cover was ignored');rejects++;}

   const tamper=JSON.parse(new TextDecoder().decode(first.bytes));if(legacy.pages)tamper.pages[0].width++;else tamper.structure.blocks[0].offset++;
   const altered=new TextEncoder().encode(JSON.stringify(canonical(tamper))),alteredHash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',altered)),b=>b.toString(16).padStart(2,'0')).join('');
   let badShape=false;try{await decodeLegacyDerived(book,altered,alteredHash);}catch{badShape=true;}if(!badShape)throw Error('Rehashed malformed derived payload admitted');rejects++;
   outputs.push({name,historicalHash,derivedHash:first.derivedHash,size:first.size,kind:first.kind,pages:recovered.pages?.length||null,blocks:recovered.structure?.blocks.length||null,covers:Object.keys(recovered.covers||{}).length,rejects});
  }return outputs;
 },[...data.keys()]);
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log(JSON.stringify(result,null,2));console.log('PASS actual legacy IDB CBZ/CBR4/CBR5/EPUB decoded bytes/semantic parity; native migration NOT_RUN');
}finally{await browser.close();}
