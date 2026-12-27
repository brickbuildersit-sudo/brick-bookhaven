// Actual pinned PDF.js and application classifier; injected persistence is a
// synthetic contract double, not native SQLite or an Android audiobook test.
import {chromium} from 'playwright';
import portable from '@sparticuz/chromium';
import {readFileSync,existsSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import assert from 'node:assert/strict';
import {makeFixtures} from './mock-native-authority.mjs';
const origin='https://pdf-preparation-lab.invalid',vendor=resolve(process.env.BOOKHAVEN_PUBLIC_VENDOR||'prototype/vendor'),external=[],errors=[];
const fixture=makeFixtures().get('new.pdf');
const browser=await chromium.launch({headless:true,executablePath:process.env.BOOKHAVEN_LAB_CHROME||await portable.executablePath(),args:process.env.BOOKHAVEN_LAB_CHROME?['--no-sandbox']:portable.args});
try{
 const ctx=await browser.newContext();
 await ctx.route('**/*',r=>{
  const u=new URL(r.request().url());if(u.origin!==origin){external.push(u.origin);return r.abort();}
  if(u.pathname==='/')return r.fulfill({contentType:'text/html',body:'<main>PDF store contract</main>'});
  if(u.pathname==='/fixture.pdf')return r.fulfill({contentType:'application/pdf',body:fixture.bytes});
  if(!/^\/prototype\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+$/.test(u.pathname))return r.abort();
  const rel=u.pathname.slice('/prototype/'.length),file=rel.startsWith('vendor/pdfjs/')?resolve(vendor,rel.slice('vendor/'.length)):resolve('prototype',rel);
  if(!existsSync(file))return r.fulfill({status:404});
  return r.fulfill({contentType:['.js','.mjs'].includes(extname(file))?'text/javascript':'application/octet-stream',body:readFileSync(file)});
 });
 const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));await page.goto(origin);
 const result=await page.evaluate(async()=>{
  const {createLibraryRepository}=await import('/prototype/library-repository.mjs');
  const {storePdf}=await import('/prototype/pdf-library.mjs');
  const {preparePdfAudio,createPdfPreparationRunner,getPdfPreparation,getPreparedPdfPage}=await import('/prototype/pdf-audio.mjs');
  const file=new File([await (await fetch('/fixture.pdf')).blob()],'new.pdf',{type:'application/pdf'}),key=await storePdf(file);
  const repo=await createLibraryRepository(localStorage),book={title:'Source fixture',format:'pdf',entryId:crypto.randomUUID(),incarnation:crypto.randomUUID(),pdfKey:key};
  await repo.persistProjection(()=>({books:[book],bookIndex:0,page:0,positions:{},pdfPositions:{},bookmarks:{},removedProgress:{}}));
  if(await getPdfPreparation(key)!==null)throw Error('eager preparation');
  const baseline=await preparePdfAudio(key,file),baselinePages=[await getPreparedPdfPage(key,1),await getPreparedPdfPage(key,2)];
  const clone=structuredClone;let meta=null,pages=[],closed=0,opens=0,fail=false,commits=[];
  const openStore=async(k,f)=>{if(k!==key||f!==file)throw Error('wrong source');opens++;return {
    getMeta:async()=>clone(meta),writeMeta:async value=>{if(meta&&value.done<meta.done)throw Error('stale cursor');meta=clone(value);},
    commitPage:async(n,doc,next)=>{if(fail&&n===2)throw Error('synthetic quota');if(n!==(meta?.done||0)+1||doc.sourcePage!==n||next.done!==n)throw Error('invalid page');pages[n-1]=clone(doc);meta=clone(next);commits.push(n);},close:async()=>{closed++;}
  }};
  const forbidden=()=>{throw Error('unexpected legacy IndexedDB fallback');};indexedDB.open=forbidden;
  const runner=createPdfPreparationRunner(openStore),ctrl=new AbortController();
  const pending=runner(key,file,{signal:ctrl.signal,onProgress:m=>{if(m.done===1)ctrl.abort();}});
  const coalesced=pending===runner(key,file);
  let cancelled=false;try{await pending;}catch(e){cancelled=e.code==='CANCELLED';}
  const paused=clone(meta);fail=true;let quota=false;try{await runner(key,file);}catch(e){quota=e.message==='synthetic quota';}
  const failed=clone(meta);fail=false;const resumed=await runner(key,file);
  return {baseline,baselinePages,resumed,pages,paused,failed,coalesced,cancelled,quota,closed,opens,commits};
 });
 assert.equal(result.baseline.status,'ready');assert.equal(result.resumed.status,'ready');
 assert.deepEqual(result.pages,result.baselinePages);assert.deepEqual(result.resumed,result.baseline);
 assert.deepEqual(result.commits,[1,2]);assert.equal(result.paused.done,1);assert.equal(result.paused.status,'paused');assert.equal(result.failed.done,1);assert.equal(result.failed.status,'error');
 assert.ok(result.coalesced&&result.cancelled&&result.quota);assert.equal(result.closed,3);assert.equal(result.opens,3);
 for(const [i,doc] of result.pages.entries()){assert.equal(doc.sourcePage,i+1);assert.equal(doc.extraction,'native');assert.ok(doc.blocks.every(b=>b.id.startsWith(`p${i+1}-b`)&&b.sourcePage===i+1));assert.ok(doc.blocks.some(b=>b.text.includes(`new synthetic page ${i+1}`)));}
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);
 console.log('PASS actual PDF.js source page extraction, default IDB vs injected storage byte-equivalent JSON, pause/resume, quota rejection, no IDB fallback, same job, two exact source pages; native durable storage NOT_RUN');
}finally{await browser.close();}
