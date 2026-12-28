/** Synthetic PDF action non-execution and parser parity; no real documents or external network. */
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('playwright');
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
const marker='BH_SCRIPT_MARKER';
function fixture(scripted){
 const script=Buffer.from("app.alert('"+marker+"');app.launchURL('https://bookhaven.test/forbidden',true);").toString('hex');
 const action=scripted?' /OpenAction 6 0 R /Names << /JavaScript 7 0 R >>':'';
 const stream=(text)=>`<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`;
 const objs=[
  '<< /Type /Catalog /Pages 2 0 R'+action+' >>',
  '<< /Type /Pages /Count 2 /Kids [3 0 R 9 0 R] >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 240 300] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R'+(scripted?' /AA << /O 6 0 R >> /Annots [8 0 R]':'')+' >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  stream('0.1 0.2 0.3 rg 0 0 240 300 re f 1 1 1 rg BT /F1 20 Tf 25 150 Td (BH QA page 1) Tj ET'),
  '<< /S /JavaScript /JS <'+script+'> >>',
  '<< /Names [(BHProbe) 6 0 R] >>',
  '<< /Type /Annot /Subtype /Link /Rect [5 5 10 10] /A 6 0 R /Border [0 0 0] >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 240 300] /Resources << /Font << /F1 4 0 R >> >> /Contents 10 0 R >>',
  stream('0.3 0.2 0.1 rg 0 0 240 300 re f 1 1 1 rg BT /F1 20 Tf 25 150 Td (BH QA page 2) Tj ET')
 ];
 let body='%PDF-1.7\n',offsets=[];for(let i=0;i<objs.length;i++){offsets.push(Buffer.byteLength(body));body+=(i+1)+' 0 obj\n'+objs[i]+'\nendobj\n';}
 const offset=Buffer.byteLength(body);body+='xref\n0 '+(objs.length+1)+'\n0000000000 65535 f \n'+offsets.map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+(objs.length+1)+' /Root 1 0 R >>\nstartxref\n'+offset+'\n%%EOF\n';
 return Buffer.from(body);
}
(async()=>{
 const root=path.resolve('.'),vendor=process.env.BOOKHAVEN_TEST_VENDOR,omitted=process.env.BOOKHAVEN_OMITTED_VENDOR,chrome=process.env.BOOKHAVEN_LAB_CHROME;
 assert(vendor&&omitted&&chrome,'Explicit public vendor, physically omitted profile and local browser required');
 const quickjs=['quickjs-eval.js','quickjs-eval.wasm'];for(const file of quickjs){assert((await fs.stat(path.join(vendor,'pdfjs','wasm',file))).size>0);await assert.rejects(fs.stat(path.join(omitted,'pdfjs','wasm',file)),{code:'ENOENT'});}
 const browser=await chromium.launch({headless:true,executablePath:chrome});const arms=[];
 try{for(const denyQuickjs of [false,true]){
  const context=await browser.newContext({viewport:{width:393,height:852},hasTouch:true,isMobile:true}),page=await context.newPage();
  const requests=[],outside=[],errors=[],dialogs=[];const origin='https://bookhaven.test';
  page.on('pageerror',e=>errors.push(e.message));page.on('dialog',async d=>{dialogs.push(d.type());await d.dismiss();});
  await context.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.origin!==origin){outside.push(u.origin);return route.abort();}
   requests.push(u.pathname);
   if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="stylesheet" href="/prototype/reader-v2.css"><div id="reader" style="position:absolute;inset:0"></div>'});
   if(u.pathname==='/forbidden')return route.fulfill({status:403,body:''});
   const rel=decodeURIComponent(u.pathname.slice(1));
   if(!rel.startsWith('prototype/')||rel.split('/').includes('..'))return route.fulfill({status:404,body:''});
   const name=rel.startsWith('prototype/vendor/')?path.join(denyQuickjs?omitted:vendor,rel.slice(17)):path.join(root,rel);
   const mime=rel.endsWith('.mjs')||rel.endsWith('.js')?'text/javascript':rel.endsWith('.css')?'text/css':rel.endsWith('.wasm')?'application/wasm':'application/octet-stream';
   try{return route.fulfill({contentType:mime,body:await fs.readFile(name)});}catch{return route.fulfill({status:404,body:''});}
  });
  const rows=[];
  for(const scripted of [false,true]){
   await page.goto(origin);const bytes=fixture(scripted);
   const parsed=await page.evaluate(async({bytes,scripted,marker,hash})=>{
    const {openPdfBlob,readPdfMetadata}=await import('/prototype/local-books.mjs');
    const {mountComicReader}=await import('/prototype/comic-reader.mjs');
    const blob=new File([new Uint8Array(bytes)],'qa-script.pdf',{type:'application/pdf'});
    const opened=await openPdfBlob(blob),doc=await opened.task.promise;
    let actions,scriptPresent,text=[];try{
     actions=await doc.getJSActions();const actionValues=actions instanceof Map?[...actions.values()]:actions;scriptPresent=JSON.stringify(actionValues||{}).includes(marker);
     if(scriptPresent!==scripted)throw Error('Fixture script presence oracle failed: scripted='+scripted);
     for(let i=1;i<=doc.numPages;i++){const p=await doc.getPage(i);text.push((await p.getTextContent()).items.map(x=>x.str).join(' '));p.cleanup();}
     const metadata=await readPdfMetadata(doc);
     window.__qaReader=mountComicReader(document.querySelector('#reader'),{title:'QA PDF',format:'pdf',pdfKey:'synthetic-pdf-'+hash,contentHash:hash,metadata},{initialPage:1,documentPorts:{getPdf:async()=>blob,openPdf:openPdfBlob,getPreparation:async()=>null,prepare:async()=>{throw Error('Not requested')}}});
     return {pages:doc.numPages,scriptPresent,text};
    }finally{await opened.dispose();}
   },{bytes:[...bytes],scripted,marker,hash:sha(bytes)});
   assert.equal(parsed.pages,2);assert(parsed.text[0].includes('page 1'));assert(parsed.text[1].includes('page 2'));
   const digest=async n=>{
    await page.waitForFunction(n=>{const s=document.querySelector('.cr2'),c=s?.querySelector('.cr2-body:not(.cr2-curl-buffer) .cr2-page canvas');return s?.dataset.rendering==='false'&&s.querySelector('.cr2-status').textContent.includes('P\u00e1gina '+n+' /')&&c?.width>0&&c.height>0;},n,{timeout:30000});
    return page.evaluate(async()=>{const c=document.querySelector('.cr2-body:not(.cr2-curl-buffer) .cr2-page canvas'),pixels=c.getContext('2d').getImageData(0,0,c.width,c.height).data;return {width:c.width,height:c.height,sha:Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',pixels)),x=>x.toString(16).padStart(2,'0')).join('')};});
   };
   const first=await digest(1);await page.getByRole('button',{name:'P\u00e1gina siguiente',exact:true}).tap();const second=await digest(2);assert.notEqual(first.sha,second.sha);
   await page.evaluate(()=>window.__qaReader.destroy());rows.push({scripted,fixtureSha:sha(bytes),...parsed,first,second});
  }
  const quickjsRequests=requests.filter(p=>quickjs.some(name=>p.endsWith('/'+name)));
  assert.deepEqual(quickjsRequests,[]);assert(!requests.includes('/forbidden'));assert.deepEqual(outside,[]);assert.deepEqual(dialogs,[]);assert.deepEqual(errors,[]);
  const readerRequests=requests.length;
  const control=await page.evaluate(async names=>{const result=[];for(const name of names){const r=await fetch('/prototype/vendor/pdfjs/wasm/'+name);result.push(r.status);await r.body?.cancel();}return result;},quickjs);
  assert.deepEqual(control,denyQuickjs?[404,404]:[200,200]);assert.deepEqual(outside,[]);
  arms.push({denyQuickjs,rows,quickjsRequests:0,externalRequests:0,markerRequests:0,dialogs:0,errors:0,requests:readerRequests,assetControlStatus:control});await context.close();
 }}finally{await browser.close();}
 assert.deepEqual(arms[0].rows,arms[1].rows);
 for(const arm of arms){assert.deepEqual(arm.rows[0].first,arm.rows[1].first);assert.deepEqual(arm.rows[0].second,arm.rows[1].second);}
 console.log(JSON.stringify({status:'PASS synthetic real PDF.js app parser + graphic reader; scoped denial not runtime removal or global reachability proof',arms}));
})().catch(e=>{console.error(e);process.exitCode=1});