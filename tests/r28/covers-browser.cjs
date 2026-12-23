const {chromium}=require('playwright'),sp=require('@sparticuz/chromium').default,fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{const browser=await chromium.launch({executablePath:await sp.executablePath(),args:sp.args,headless:true});try{
 const ctx=await browser.newContext();const origin='https://appassets.androidplatform.net';
 const ext={'.mjs':'application/javascript','.js':'application/javascript','.wasm':'application/wasm','.pdf':'application/pdf'};
 await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();
   if(u.pathname==='/fixture')return r.fulfill({body:'<html><body><main id="fixture"></main></body></html>',contentType:'text/html'});
   const f=path.resolve('.'+u.pathname);if(!f.startsWith(process.cwd()))return r.fulfill({status:404});
   try{return r.fulfill({body:await fs.readFile(f),contentType:ext[path.extname(f)]||'application/octet-stream'});}catch{return r.fulfill({status:404});}
 });
 const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));await page.goto(origin+'/fixture');
 const result=await page.evaluate(async()=>{
   const {persistPdfCoverPair,mountBookCovers}=await import('/prototype/book-covers.mjs');
   const {storePdf}=await import('/prototype/pdf-library.mjs');
   const {storeAssignedCover,getAssignedCover}=await import('/prototype/assigned-covers.mjs');
   const {normalizeCoverBlob}=await import('/prototype/cover-processing.mjs');
   const files=['synthetic-illustrated-covers.pdf','synthetic-scanned-cover.pdf','synthetic-two-pages.pdf'];
   const results={};
   for(const name of files){
     const b=await (await fetch('/tests/fixtures/'+name)).blob(),f=new File([b],name,{type:'application/pdf'});
     const record=await persistPdfCoverPair(f);record.pdfKey=await storePdf(f);results[name]=record;
   }
   const canvas=document.createElement('canvas');canvas.width=100;canvas.height=140;const q=canvas.getContext('2d');q.fillStyle='#fdfdfd';q.fillRect(0,0,100,140);q.fillStyle='#14304b';q.fillRect(10,12,80,116);
   const blob=await new Promise(ok=>canvas.toBlob(ok,'image/png')),norm=await normalizeCoverBlob(blob),bmp=await createImageBitmap(norm.blob);
   const oldLegacy=results['synthetic-two-pages.pdf'],textNoArt=!oldLegacy.coverFront&&!oldLegacy.coverBack;oldLegacy.coverFront=await storeAssignedCover(blob);oldLegacy.coverFrontKind='pdf-page';delete oldLegacy.coverFrontColor;
   oldLegacy.coverBack=await storeAssignedCover(blob);oldLegacy.coverBackKind='pdf-last-page';
   const elementFor=id=>{const el=document.createElement('section');el.id=id;el.style.width='200px';el.style.height='200px';document.body.append(el);return el;};
   mountBookCovers(elementFor('legacy-front'),oldLegacy);
   mountBookCovers(elementFor('legacy-back'),oldLegacy,{rear:true});
   const valid=results['synthetic-illustrated-covers.pdf'];mountBookCovers(elementFor('valid-front'),valid);mountBookCovers(elementFor('valid-back'),valid,{rear:true});
   const a=await getAssignedCover(valid.coverFront),z=await getAssignedCover(valid.coverBack);
   return {results,textNoArt,norm:{width:bmp.width,height:bmp.height,color:norm.color},bytes:{front:a?.size,back:z?.size}};
 });
 const valid=result.results['synthetic-illustrated-covers.pdf'],single=result.results['synthetic-scanned-cover.pdf'],body=result.results['synthetic-two-pages.pdf'];
 assert.ok(valid.coverFront&&valid.coverBack&&/^#[a-f0-9]{6}$/.test(valid.coverFrontColor));assert.equal(valid.coverBackKind,'pdf-back-cover');
 assert.ok(single.coverFront);assert.equal(single.coverBack,undefined);
 assert.equal(result.textNoArt,true);assert.equal(body.coverBackKind,'pdf-last-page'); // artificial legacy test record only; must remain stored and be rejected when displayed.
 assert.ok(result.bytes.front&&result.bytes.back);
 assert.ok(result.norm.width<100&&result.norm.height<140);
 assert.ok(/^#[a-f0-9]{6}$/.test(result.norm.color));
 for(const name of ['valid-front','valid-back']){const img=page.locator('#'+name+' img');await img.waitFor();assert.ok(await img.evaluate(i=>i.decode().then(()=>i.naturalWidth>0)));assert.match(await page.locator('#'+name+' .book-covers').getAttribute('style'),/background-color/);}
 await page.waitForTimeout(1200);
 assert.equal(await page.locator('#legacy-front img,#legacy-back img').count(),0);assert.deepEqual(errors,[]);
 console.log(JSON.stringify({status:'PASS',whiteMargin:result.norm,validBack:valid.coverBackKind,singleFrontOnly:true,legacyTextOnlySuppressed:true,actualCoverBytes:result.bytes,errors,androidPhysical:'NOT_RUN'},null,2));
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
