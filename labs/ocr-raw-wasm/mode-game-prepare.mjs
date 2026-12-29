import {chromium} from 'playwright';
import {readFileSync,existsSync,writeFileSync} from 'node:fs';
import {resolve,extname} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

let [mode,vendorDir,candidateA,candidateB,report]=process.argv.slice(2);
const physical=mode==='physical',selectedProfile=mode==='selected'||physical,combined=mode==='combined'||selectedProfile;if(combined)mode='profile';
assert(['legacy','folio','profile'].includes(mode));
const root=resolve('prototype'),vendor=resolve(vendorDir),origin='https://appassets.androidplatform.net';
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=p=>readFileSync(p);
const coreNames=['bookhaven-raw-plain.js','bookhaven-raw-plain.wasm'];
let core={};
if(mode==='folio'){
 for(const n of [...coreNames,'source-manifest.txt','Tesseract-LICENSE','Leptonica-LICENSE','public-source.txt']) {
  const a=read(resolve(candidateA,n)),b=read(resolve(candidateB,n));assert(a.equals(b),'independent outputs differ: '+n);if(coreNames.includes(n))core[n]=a;
 }
 for(const dir of [candidateA,candidateB]){
  const manifest=read(resolve(dir,'matrix-hashes.txt')).toString().trim().split(/\r?\n/);
  assert.equal(manifest.length,9);
  for(const line of manifest){const m=/^([a-f0-9]{64})  ([A-Za-z0-9.-]+)$/.exec(line);assert(m);assert.equal(sha(read(resolve(dir,m[2]))),m[1]);}
 }
 const a=read(resolve(candidateA,'matrix-identity.txt')).toString().trim().split(' '),b=read(resolve(candidateB,'matrix-identity.txt')).toString().trim().split(' ');
 assert.deepEqual(a.slice(0,3),b.slice(0,3));assert.equal(a[0],'f63c3f590937483cc520fa6f896c2578d9abe4cf');assert.equal(a[1],'52188635550');assert.equal(a[2],'1');assert.equal(a[3],'a');assert.equal(b[3],'b');
}
if(mode==='profile'){
 const locked=JSON.parse(read(resolve('docs/OCR-DERIVED-PROFILE-LOCK.json')));
 if(combined){const selected=JSON.parse(read(resolve(candidateA,'PROFILE.json')));assert.equal(selected.scope,'HOLD, not APK/distribution');assert.equal(selected.qcms,selectedProfile?'exact private A/B candidate':'original retained; reproducible candidate bytes not local');for(const [name,expected] of Object.entries(selected.files)){const data=read(resolve(candidateA,name));assert.equal(data.length,expected.size);assert.equal(sha(data),expected.sha256);}}else assert.deepEqual(JSON.parse(read(resolve(candidateA,'OCR-DERIVED-PROFILE-LOCK.json'))),locked);
 assert.equal(vendor,resolve(candidateA,'prototype/vendor'));
 const profileRoot=resolve(vendor,'ocr-raw');
 for(const [name,expected] of Object.entries(locked.files)){if(combined&&!name.startsWith('ocr-raw/'))continue;const data=read(resolve(vendor,name));assert.equal(data.length,expected.size);assert.equal(sha(data),expected.sha256);}
 for(const n of coreNames)core[n]=read(resolve(profileRoot,n));
 assert(!existsSync(resolve(vendor,'ocr')),'Legacy OCR must not be staged');
}
function replaceOnce(source,needle,text){assert.equal(source.split(needle).length,2,'stage preimage '+needle);return source.replace(needle,text)}
function stageOcr(source){
 source="import {createModeEngine} from '/lab-engine.mjs';\n"+source;
 source=replaceOnce(source,'export function createPdfOcrSession({signal,onStage=()=>{}}={})','export function createPdfOcrSession({signal,onStage=()=>{},engine=createModeEngine()}={})');
 source=replaceOnce(source,'if(owner===session)owner=null;','engine.close();if(owner===session)owner=null;');
 source=replaceOnce(source,'  owner=session;','  owner=session;\n  if(engine){try{await engine.init();started=true;return;}catch(error){terminate(error);throw error;}}');
 source=replaceOnce(source,'if(started&&worker)return;','if(started&&(worker||engine))return;');
 source=replaceOnce(source,"      let folioBytes;try{folioBytes=pngBytes(extra.canvas);}finally{release(extra.canvas);}\n      const answer=await job('recognize',{image:folioBytes,options:{tessedit_pageseg_mode:'8'},output:{text:false,tsv:true}},[folioBytes.buffer]);check(signal);","      let answer;try{answer=await engine.recognizeRaster(extra.canvas,{mode:'folio'});}finally{release(extra.canvas);}check(signal);");
 source=replaceOnce(source,"    const bytes=pngBytes(input);release(crop);crop=null;check(signal);\n    const result=await job('recognize',{image:bytes,options:{},output:{text:false,tsv:true}},[bytes.buffer]);check(signal);","    let result;try{result=await engine.recognizeRaster(input,{mode:'auto'});}finally{release(crop);crop=null;}check(signal);");
 return source;
}
const contentType={'.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.html':'text/html','.css':'text/css','.wasm':'application/wasm','.svg':'image/svg+xml'};
function asset(url){const scenery=url.includes('backgrounds/')||url.includes('room-clean-candidate'),cabinet=url.includes('/cabinet/');const w=scenery?1448:cabinet?900:200,h=scenery?1086:cabinet?1300:240;return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect width="'+w+'" height="'+h+'" fill="#784a38"/></svg>';}
const browser=await chromium.launch({headless:true,executablePath:process.env.BOOKHAVEN_LAB_CHROME,args:['--no-sandbox','--disable-background-networking']});
try{
 const ctx=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce',serviceWorkers:'block'}),page=await ctx.newPage(),errors=[],external=[],requests=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await ctx.route('**/*',async r=>{
  const u=new URL(r.request().url());if(u.origin!==origin){if(!['data:','blob:'].includes(u.protocol))external.push(u.origin);return r.abort();}requests.push(u.pathname);
  if(u.pathname==='/motion-assets/flow-manifest.json')return r.fulfill({contentType:'application/json',body:'{"schema":1,"clips":{}}'});
  if(u.pathname==='/assets/r24/asset-manifest.json')return r.fulfill({contentType:'application/json',body:JSON.stringify({schema:1,cabinet:{width:904,height:1482,carcass:'assets/cabinet/synthetic-carcass.png',doorLeft:{file:'assets/cabinet/synthetic-left.png',closedRect:[60,180,392,960],pivotInDoorNormalized:[0,.5],swingDeg:-105},doorRight:{file:'assets/cabinet/synthetic-right.png',closedRect:[452,180,392,960],pivotInDoorNormalized:[1,.5],swingDeg:105},shelfOpenings:[200,520,840].map(y=>({rect:[80,y,744,300],baseY:y+300}))}})});
  if(u.pathname.startsWith('/assets/')&&/\.(png|webp|svg)$/.test(u.pathname))return r.fulfill({contentType:'image/svg+xml',body:asset(u.pathname)});
  if(mode!=='legacy'&&!physical){
   if(u.pathname==='/lab-engine.mjs')return r.fulfill({contentType:'text/javascript',body:read(mode==='profile'?resolve(vendor,'ocr-raw/mode-engine.mjs'):resolve('labs/ocr-raw-wasm/mode-engine.mjs'))});
   if(u.pathname==='/raw.worker.js')return r.fulfill({contentType:'text/javascript',body:read(mode==='profile'?resolve(vendor,'ocr-raw/profile.worker.js'):resolve('labs/ocr-raw-wasm/raw.mode.worker.js'))});
   if(core[u.pathname.slice(1)])return r.fulfill({contentType:u.pathname.endsWith('.wasm')?'application/wasm':'text/javascript',body:core[u.pathname.slice(1)]});
   if(/^\/models\/(eng|spa)\.traineddata\.gz$/.test(u.pathname))return r.fulfill({contentType:'application/octet-stream',body:read(resolve(vendor,mode==='profile'?'ocr-raw':'ocr',u.pathname.slice(1)))});
  }
  if(!/^\/prototype\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+$/.test(u.pathname))return r.fulfill({status:404});
  const name=u.pathname.slice('/prototype/'.length),physicalFiles=['pdf-ocr.mjs','raw-ocr-selected-engine.mjs','raw-ocr-selected.worker.js'],f=name.startsWith('vendor/')?resolve(vendor,name.slice(7)):physical&&physicalFiles.includes(name)?resolve(candidateB,'assets/prototype',name):resolve(root,name);
  if(!existsSync(f))return r.fulfill({status:404});
  const body=mode!=='legacy'&&!physical&&name==='pdf-ocr.mjs'?stageOcr(read(f).toString().replace(/\r\n/g,'\n')):read(f);
  return r.fulfill({contentType:contentType[extname(name)]||'application/octet-stream',body});
 });
 async function boot(){await page.goto(origin+'/prototype/index.html');await page.waitForFunction(()=>window.bookhavenQA?.ready&&window.bookhavenQA.snapshot().frames>1,{timeout:30000});}
 async function library(){if(!await page.locator('#local-book-input').count())await page.locator('#library').click();await page.locator('#local-book-input').waitFor({state:'attached'});}
 const getMeta=key=>page.evaluate(async key=>(await import('/prototype/pdf-audio.mjs')).getPdfPreparation(key),key);
 const waitMeta=async(key,pred,timeout=180000)=>{const deadline=Date.now()+timeout;while(Date.now()<deadline){const m=await getMeta(key);if(pred(m))return m;if(m?.status==='error')throw Error(m.error);await page.waitForTimeout(50);}throw Error('Preparation timeout '+JSON.stringify(await getMeta(key)));};
 async function searchBook(title){const search=page.getByRole('button',{name:'Buscar en la biblioteca',exact:true}),field=page.getByRole('searchbox',{name:'Buscar un libro'});if(!await field.isVisible())await search.click();await field.fill(title);await page.waitForTimeout(500);const handles=page.getByRole('button',{name:'Abrir librero por los tiradores',exact:true});if(await handles.count()&&await handles.isVisible())await handles.click({force:true});await page.getByRole('button',{name:'Abrir ficha de '+title,exact:true}).click({force:true,timeout:12000});await page.getByRole('button',{name:'Leer',exact:true}).click({force:true});}
 await boot();await library();
 const fixture=await page.evaluate(async()=>{
  const e=new TextEncoder(),parts=[],offsets=[0];let pos=0;
  const add=v=>{const a=typeof v==='string'?e.encode(v):v;parts.push(a);pos+=a.length};
  const obj=(n,chunks)=>{offsets[n]=pos;add(n+' 0 obj\n');chunks.forEach(add);add('\nendobj\n')};
  const width=800,height=1100;
  const images=[['The clever reader smiles.','This is an English sentence.','A quiet room, a good book.'],['La niña leyó un libro.','¡Qué día tan hermoso!','El corazón y la canción.','España: cañón y pingüino.'],['The stars shine at night.','A gentle breeze arrives.','Open the book and read.']];
  function raster(lines,folio){const c=document.createElement('canvas');c.width=width;c.height=height;const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,width,height);x.fillStyle='#111';x.font='32px Arial';x.textBaseline='top';lines.forEach((s,i)=>x.fillText(s,60,110+i*70));if(folio)x.fillText(String(folio),380,1030);const rgba=x.getImageData(0,0,width,height).data,rgb=new Uint8Array(width*height*3);for(let i=0,j=0;i<rgba.length;i+=4){rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2];}c.width=c.height=0;return rgb}
  add('%PDF-1.4\n');obj(1,['<< /Type /Catalog /Pages 2 0 R >>']);obj(2,['<< /Type /Pages /Kids [4 0 R 6 0 R 9 0 R 11 0 R 14 0 R 16 0 R 19 0 R] /Count 7 >>']);obj(3,['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']);
  const native=(n,page)=>{obj(n,['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 550] /Resources << /Font << /F1 3 0 R >> >> /Contents '+(n+1)+' 0 R >>']);const t='BT /F1 18 Tf 30 400 Td (Native source page '+page+') Tj 0 -28 Td (This paragraph is original digital text.) Tj ET\n';obj(n+1,['<< /Length '+t.length+' >>\nstream\n',t,'endstream'])};
  const scanned=(n,lines,folio)=>{const rgb=raster(lines,folio);obj(n,['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 550] /Resources << /XObject << /Im0 '+(n+1)+' 0 R >> >> /Contents '+(n+2)+' 0 R >>']);obj(n+1,['<< /Type /XObject /Subtype /Image /Width '+width+' /Height '+height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length '+rgb.length+' >>\nstream\n',rgb,'\nendstream']);const p='q 400 0 0 550 0 0 cm /Im0 Do Q\n';obj(n+2,['<< /Length '+p.length+' >>\nstream\n',p,'endstream'])};
  native(4,1);scanned(6,images[0],2);obj(9,['<< /Type /Page /Parent 2 0 R /MediaBox [0 0 400 550] /Resources << >> /Contents 10 0 R >>']);obj(10,['<< /Length 0 >>\nstream\nendstream']);scanned(11,images[1],4);native(14,5);scanned(16,images[2],6);native(19,7);
  const xref=pos;add('xref\n0 21\n0000000000 65535 f \n');for(let i=1;i<=20;i++)add(String(offsets[i]).padStart(10,'0')+' 00000 n \n');add('trailer\n<< /Size 21 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');const data=new Uint8Array(pos);let at=0;for(const p of parts){data.set(p,at);at+=p.length};let binary="";for(let i=0;i<data.length;i+=32768)binary+=String.fromCharCode(...data.subarray(i,i+32768));return btoa(binary);
 });
 const bytes=Buffer.from(fixture,"base64");await page.locator('#local-book-input').setInputFiles({name:'QA-mixed-OCR.pdf',mimeType:'application/pdf',buffer:bytes});
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')||'{}').books?.some(b=>b.pdfKey),null,{timeout:120000});
 const book=await page.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')).books.find(b=>b.pdfKey));assert.equal(book.metadata.pages,7);
 const key=book.pdfKey;assert.equal(await getMeta(key),null);assert(!requests.some(x=>/ocr\/(?:worker|min|models)|raw.worker|bookhaven-raw/.test(x)),'OCR started during import');
 await searchBook(book.title);await page.locator('.cr2-page canvas').waitFor();
 await page.getByRole('button',{name:'Preparar audiolibro',exact:true}).click({force:true});
 await waitMeta(key,m=>m?.done>=1&&m.done<7);
 await page.getByRole('button',{name:'Pausar preparación',exact:true}).click({force:true});const paused=await waitMeta(key,m=>m?.status==='paused');
 assert(paused.done>=1&&paused.done<7);console.log('PASS paused actual checkpoint',paused.done);
 const before=await page.evaluate(async({key,done})=>{const m=await import('/prototype/pdf-audio.mjs');return Promise.all(Array.from({length:done},(_,i)=>m.getPreparedPdfPage(key,i+1)))},{key,done:paused.done});
 await boot();await page.locator('#openbook').click({force:true});await page.locator('.cr2-page canvas').waitFor();
 await page.getByRole('button',{name:'Continuar preparación del audiolibro'}).click({force:true});
 const meta=await waitMeta(key,m=>m?.status==='ready');assert.equal(meta.done,7);assert.deepEqual(meta.ocrPages,[2,4,6]);assert.deepEqual(meta.textPages,[1,2,4,5,6,7]);assert.equal(meta.emptyPages,1);
 const docs=await page.evaluate(async key=>{const m=await import('/prototype/pdf-audio.mjs');return Promise.all(Array.from({length:7},(_,i)=>m.getPreparedPdfPage(key,i+1)))},key);
 assert.deepEqual(docs.slice(0,paused.done),before);assert.deepEqual(docs.map(x=>x.sourcePage),[1,2,3,4,5,6,7]);assert.deepEqual(docs.map(x=>x.extraction),['native','ocr','empty','ocr','native','ocr','native']);
 assert(docs[6].blocks.some(x=>x.text.includes('Native source page 7')));
 const evidence={mode,fixtureSha256:sha(bytes),coreHashes:Object.fromEntries(Object.entries(core).map(([k,v])=>[k,sha(v)])),paused,meta,docs,errors,external,requests:[...new Set(requests)].sort(),preparedReader:'NOT_RUN'};
 writeFileSync(report,JSON.stringify(evidence,null,2));console.log('PASS actual UI preparation, checkpoint + cold resume, exact source map');
 try{const green=page.getByRole('button',{name:'Audiolibro preparado'});await green.waitFor();await page.waitForFunction(()=>{const b=document.querySelector('[data-audio-state=ready]');return b&&!b.disabled;});await green.click();await page.locator('.rv2-block').first().waitFor();evidence.preparedReader='PASS';}catch(error){evidence.preparedReader='FAIL';evidence.readerError=String(error);evidence.dom=await page.evaluate(()=>({body:document.body.innerText.slice(-2000),buttons:[...document.querySelectorAll('button')].filter(b=>b.getBoundingClientRect().width&&b.getBoundingClientRect().height).map(b=>({name:b.getAttribute('aria-label')||b.textContent,disabled:b.disabled}))}));throw error;}finally{writeFileSync(report,JSON.stringify(evidence,null,2));}
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);console.log('PASS prepared reader actual UI');
}finally{await browser.close()}
