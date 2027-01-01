// Run only with exact selected vendor staged and pinned synthetic CBR fixtures.

const {chromium}=require('playwright'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const [stage,fixtures,report]=process.argv.slice(2),origin='https://selected-qa.invalid',sha=b=>createHash('sha256').update(b).digest('hex');
const router=fs.readFileSync(path.join(stage,'android-build/src/org/brick/bookhaven/r13/OfflineRequestRouter.java'),'utf8');
const csp=router.match(/headers\.put\("Content-Security-Policy","([^"]+)"\)/)?.[1];assert(csp&&csp.includes("script-src 'self' 'wasm-unsafe-eval'"));
const input=JSON.parse(fs.readFileSync(path.join(fixtures,'manifest.json'))).filter(f=>['small4.cbr','small5.cbr','bad-dupe.cbr','bad-path.cbr'].includes(f.name)).map(f=>{const bytes=fs.readFileSync(path.join(fixtures,f.name));assert.equal(sha(bytes),f.hash);return {...f,bytes:bytes.toString('base64')}});
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.BOOKHAVEN_LAB_CHROME,args:['--no-sandbox','--disable-background-networking']});const outcomes={csp};try{
 for(const mode of ['rar','ocr','ocr-tamper','ocr-glue-tamper','ocr-cancel']){
 const ctx=await browser.newContext({serviceWorkers:'block'}),page=await ctx.newPage(),outside=[],errors=[],requests=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin){outside.push(u.origin);return r.abort();}const name=u.pathname.slice(1);if(!name)return r.fulfill({contentType:'text/html',headers:{'Content-Security-Policy':csp},body:'<!doctype html><body>synthetic QA</body>'});
 if(!name.startsWith('prototype/')||name.split('/').includes('..'))return r.fulfill({status:404});
 requests.push(name);
 const file=path.join(stage,name);if(!fs.existsSync(file))return r.fulfill({status:404});
 let bytes=fs.readFileSync(file);
 if(mode==='ocr-tamper'&&name.endsWith('/bookhaven-raw-plain.wasm')||mode==='ocr-glue-tamper'&&name.endsWith('/bookhaven-raw-plain.js')){bytes=Buffer.from(bytes);bytes[0]^=1;}
 if(mode==='ocr-cancel'&&name.endsWith('/bookhaven-raw-plain.wasm'))await new Promise(resolve=>setTimeout(resolve,400));
 return r.fulfill({contentType:name.endsWith('.js')||name.endsWith('.mjs')?'text/javascript':name.endsWith('.wasm')?'application/wasm':'application/octet-stream',headers:{'Content-Security-Policy':csp},body:bytes}).catch(()=>{if(mode!=='ocr-cancel')throw Error('route fulfill');});
 });
 await page.goto(origin);
 if(mode==='rar'){
 const rows=await page.evaluate(async fixtures=>{
 const {readRarEntries}=await import('/prototype/rar-reader-r49.mjs'),hex=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
 const results=[];
 for(const f of fixtures){try{const entries=await readRarEntries(Uint8Array.from(atob(f.bytes),c=>c.charCodeAt(0)),{select:()=>true});results.push({name:f.name,files:Object.fromEntries(await Promise.all([...entries].map(async([n,b])=>[n,await hex(b)])))});}catch(e){results.push({name:f.name,error:String(e.message)});}}
 const wasm=await fetch('/prototype/vendor/libarchive-r49/bsdtar-core.wasm').then(r=>r.arrayBuffer());
 const direct=[];
 for(const name of [' spaced.png','a -> b.png','a link to b.png','../a.png']){const worker=new Worker('/prototype/rar-worker-r49.js');try{const response=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('timeout')),15000);worker.onmessage=e=>{clearTimeout(timer);resolve(e.data)};worker.onerror=e=>{clearTimeout(timer);reject(Error(e.message))};worker.postMessage({mode:'extract',bytes:Uint8Array.from(atob(fixtures[0].bytes),c=>c.charCodeAt(0)).buffer,entries:[{name,size:1}],wasm});});direct.push({name,error:response.error});}finally{worker.terminate();}}
 const bad=wasm.slice(0);new Uint8Array(bad)[0]^=1;const worker=new Worker('/prototype/rar-worker-r49.js');
 try{const response=await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('timeout')),15000);worker.onmessage=e=>{clearTimeout(timer);resolve(e.data)};worker.onerror=e=>{clearTimeout(timer);reject(Error(e.message))};worker.postMessage({mode:'version',bytes:new ArrayBuffer(0),entries:[],wasm:bad});});direct.push({name:'tampered wasm',error:response.error});}finally{worker.terminate();}
 return {results,direct};
 },input);
 for(const f of input){const row=rows.results.find(x=>x.name===f.name);if(f.hostile)assert(row.error,f.name);else{assert(!row.error,f.name+': '+row.error);for(const p of f.pages)assert.equal(row.files[p.name],p.hash);}}
 assert(rows.direct.every(x=>x.error),JSON.stringify(rows.direct));assert(rows.direct.slice(0,4).every(x=>x.error==='Entrada RAR inv\u00e1lida.'));outcomes.rar=rows;
 }else{
 const result=await page.evaluate(async mode=>{
 const {createPdfOcrSession}=await import('/prototype/pdf-ocr.mjs');
 const ctrl=new AbortController(),stages=[];
 let session=createPdfOcrSession({signal:ctrl.signal,onStage:s=>{stages.push(s.stage);if(mode==='ocr-cancel'&&s.stage==='loading')setTimeout(()=>ctrl.abort(),100);}});
 const fixture={getViewport({scale}){return {width:400*scale,height:500*scale,scale}},render({canvasContext,viewport}){const c=canvasContext;c.save();c.scale(viewport.scale,viewport.scale);c.fillStyle='white';c.fillRect(0,0,400,500);c.fillStyle='black';c.font='24px Arial';['La niña leyó un libro.','Una canción para mamá.','El corazón y la poesía.','The clever reader smiles.'].forEach((x,i)=>c.fillText(x,25,60+i*40));c.restore();return {promise:Promise.resolve(),cancel(){}}}};
 let outcome;try{outcome=await session.recognize(fixture,1);}catch(e){outcome={error:String(e.message),code:e.code||null};}finally{session.close();}
 return {outcome,stages};
 },mode);
 if(mode==='ocr'){assert(!result.outcome.error,JSON.stringify(result));assert.deepEqual(result.outcome.lines.map(x=>x.text),['La ni\u00f1a ley\u00f3 un libro.','Una canci\u00f3n para mam\u00e1.','El coraz\u00f3n y la poes\u00eda.','The clever reader smiles.']);assert(result.outcome.confidence>=70);}
 else if(mode==='ocr-tamper'||mode==='ocr-glue-tamper'){assert.match(result.outcome.error,/core integrity/);assert(!requests.some(x=>x.includes('/models/')));}
 else{assert.equal(result.outcome.code,'CANCELLED');assert.equal(result.outcome.error,'Preparaci\u00f3n pausada. Puedes continuar desde la \u00faltima p\u00e1gina guardada.');}
 outcomes[mode]=result;
 }
 assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);outcomes[mode+'-requests']=requests;await ctx.close();console.log('PASS',mode);
 }
 fs.writeFileSync(report,JSON.stringify(outcomes,null,2));
 }finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});
