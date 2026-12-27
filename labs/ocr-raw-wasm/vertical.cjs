// Isolated actual extraction/classification comparison, no production registration.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const [candidate,vendor,out]=process.argv.slice(2);
const app=path.resolve('prototype'),lab=path.resolve(__dirname),origin='https://ocr-vertical.invalid';
function replaceOnce(source,needle,text){assert.equal(source.split(needle).length,2,'stage preimage');return source.replace(needle,text)}
function stageOcr(source){
 source=replaceOnce(source,'export function createPdfOcrSession({signal,onStage=()=>{}}={})','export function createPdfOcrSession({signal,onStage=()=>{},engine=null}={})');
 source=replaceOnce(source,'if(owner===session)owner=null;','engine?.close();if(owner===session)owner=null;');
 source=replaceOnce(source,'  owner=session;','  owner=session;\n  if(engine){await engine.init();started=true;return;}');
 source=replaceOnce(source,'if(started&&worker)return;','if(started&&(worker||engine))return;');
 source=replaceOnce(source,'      let folioBytes;try{folioBytes=pngBytes(extra.canvas);}finally{release(extra.canvas);}\n      const answer=await job(\'recognize\',{image:folioBytes,options:{tessedit_pageseg_mode:\'8\'},output:{text:false,tsv:true}},[folioBytes.buffer]);check(signal);',`      let answer;try{if(engine){answer=await engine.recognizeRaster(extra.canvas,{mode:'folio'});}else{const folioBytes=pngBytes(extra.canvas);answer=await job('recognize',{image:folioBytes,options:{tessedit_pageseg_mode:'8'},output:{text:false,tsv:true}},[folioBytes.buffer]);}}finally{release(extra.canvas);}check(signal);`);
 source=replaceOnce(source,"    const bytes=pngBytes(input);release(crop);crop=null;check(signal);\n    const result=await job('recognize',{image:bytes,options:{},output:{text:false,tsv:true}},[bytes.buffer]);check(signal);",`    let result;try{if(engine){result=await engine.recognizeRaster(input,{mode:'auto'});}else{const bytes=pngBytes(input);check(signal);result=await job('recognize',{image:bytes,options:{},output:{text:false,tsv:true}},[bytes.buffer]);}}finally{release(crop);crop=null;}check(signal);`);
 return source;
}
function read(f){return fs.readFileSync(f)}
const digest=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
const workerBytes=require('node:child_process').execFileSync('git',['show','HEAD:labs/ocr-raw-wasm/raw.worker.js']);
for(const [bytes,sha] of [[workerBytes,'3ade07e452b3e5903424a58049fc1cf2d4d6a5f8ec34f3cdb22516f4861a8e3e'],[read(path.join(candidate,'bookhaven-raw-plain.js')),'e88575eea6bc6a452c724f877b3e8688f46781cb704e3d5e283cddaf309ae7fd'],[read(path.join(candidate,'bookhaven-raw-plain.wasm')),'3e9dfa55c9dba662b299fe41bb2c75491f180f563bcda521af69568d41dfcbd9'],[read(path.join(vendor,'ocr/models/eng.traineddata.gz')),'45b4cb346724ac1774f1c36f42f182b887bcdb28ebe63e6fff90ac41f3fcff91'],[read(path.join(vendor,'ocr/models/spa.traineddata.gz')),'40be52f97b5d4eb7460073dc1f94cd546b27150333c0bf854ed7e7132db6bceb']])assert.equal(digest(bytes),sha);
(async()=>{let browser=await chromium.launch({executablePath:process.env.BOOKHAVEN_LAB_CHROME,args:['--disable-background-networking']});
 try{let results={};
 for(const mode of ['legacy','candidate']){
 const context=await browser.newContext({serviceWorkers:'block'}),page=await context.newPage(),external=[],errors=[],requests=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await context.route('**/*',route=>{
  const u=new URL(route.request().url());if(u.origin!==origin){external.push(u.origin);return route.abort();}
  const n=u.pathname;requests.push(n);let body,contentType;
  if(n==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset=utf-8><body>OCR QA</body>'});
  if(n==='/raw.worker.js')body=workerBytes;
  else if(/^\/bookhaven-raw-plain\.(?:js|wasm)$/.test(n))body=read(path.join(candidate,n.slice(1)));
  else if(/^\/models\/(eng|spa)\.traineddata\.gz$/.test(n))body=read(path.join(vendor,'ocr',n.slice(1)));
  else if(n.startsWith('/prototype/vendor/')){const rel=n.slice(18);if(!/^(ocr|pdfjs)\/[\w./-]+$/.test(rel)||rel.includes('..'))return route.abort();body=read(path.join(vendor,rel));}
  else if(/^\/prototype\/[\w-]+\.mjs$/.test(n)){body=read(path.join(app,n.split('/').at(-1)));if(n.endsWith('/pdf-ocr.mjs'))body=stageOcr(body.toString().replace(/\r\n/g,'\n'));if(n.endsWith('/pdf-audio.mjs'))body=replaceOnce(body.toString(),'async function readPage(doc,number,signal,ocrSession)','export async function readPage(doc,number,signal,ocrSession)');}
  else return route.abort();
  contentType=n.endsWith('.wasm')?'application/wasm':/\.(mjs|js)$/.test(n)?'text/javascript':'application/octet-stream';
  return route.fulfill({contentType,body});
 });
 await page.goto(origin);
 const result=await page.evaluate(async mode=>{
 const {createPdfOcrSession}=await import('/prototype/pdf-ocr.mjs'),{readPage,classifySourcePage}=await import('/prototype/pdf-audio.mjs'),{openLocalPdfDocument}=await import('/prototype/local-books.mjs');
 const enc=new TextEncoder(),str=s=>enc.encode(s);
 // Original synthetic pixels, embedded as an uncompressed DeviceRGB PDF image.
 function pdf(image,w,h){const parts=[],offsets=[0];let pos=0;const add=b=>{const x=typeof b==='string'?str(b):b;parts.push(x);pos+=x.length};
  const obj=(n,chunks)=>{offsets[n]=pos;add(n+' 0 obj\n');for(const c of chunks)add(c);add('\nendobj\n')};
  add('%PDF-1.4\n');obj(1,['<< /Type /Catalog /Pages 2 0 R >>']);obj(2,['<< /Type /Pages /Kids [3 0 R] /Count 1 >>']);obj(3,[`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w/3} ${h/3}] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`]);
  obj(4,[`<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length ${image.length} >>\nstream\n`,image,'\nendstream']);
  const paint=`q ${w/3} 0 0 ${h/3} 0 0 cm /Im0 Do Q\n`;obj(5,[`<< /Length ${paint.length} >>\nstream\n`,paint,'endstream']);
  const xref=pos;add('xref\n0 6\n0000000000 65535 f \n');for(let i=1;i<=5;i++)add(String(offsets[i]).padStart(10,'0')+' 00000 n \n');add('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');const data=new Uint8Array(pos);let offset=0;for(const b of parts){data.set(b,offset);offset+=b.length}return data;
 }
 const fixtures=[{id:'spa',width:400,height:550,groups:[{x:30,lines:['La niña leyó un libro.','¡Qué día tan hermoso!','El corazón y la canción.','España: cañón y pingüino.']}]},{id:'eng',width:400,height:550,groups:[{x:30,lines:['The clever reader smiles.','This is an English sentence.','A quiet room, a good book.']}]},{id:'spread',width:800,height:500,groups:[{x:25,lines:['Primera hoja a la izquierda.','El árbol tiene raíces.','Una canción para mamá.','El niño leyó y escribió.']},{x:420,lines:['Second page on the right.','The stars shine at night.','A gentle breeze arrives.','Open the book and read.']}]},{id:'blank',width:400,height:550,groups:[]},{id:'folio',width:400,height:550,groups:[{x:30,lines:['The clever reader smiles.','This is an English sentence.','A quiet room, a good book.']}],folio:true}];
 let worker=null,seq=0,started=0,rawCalls=0,closed=0,forceMissingFolio=false,pendingReject=null,pendingTimer=null;
 function rpc(action,payload){return new Promise((resolve,reject)=>{let id=++seq;const timer=setTimeout(()=>{pendingReject=null;reject(Error('timeout'))},90000);pendingTimer=timer;pendingReject=reject;worker.onmessage=({data})=>{if(data.id!==id)return;clearTimeout(timer);pendingReject=null;data.error?reject(Error(data.error)):resolve(data.result)};worker.postMessage({id,action,payload},payload?.bytes?[payload.bytes.buffer]:[])})}
 const engine=mode==='candidate'?{async init(){worker=new Worker('/raw.worker.js');started++;await rpc('init')},async recognizeRaster(canvas,{mode}){if(mode!=='auto')throw Error('LAB_UNSUPPORTED_FOLIO_MODE');const {width,height}=canvas;if(width>2600||height>2600||width*height>3800000)throw Error('LAB_RASTER_BOUNDS');const rgba=canvas.getContext('2d').getImageData(0,0,width,height).data,bytes=new Uint8Array(width*height);for(let i=0,j=0;i<rgba.length;i+=4,j++)bytes[j]=Math.round(rgba[i]*.299+rgba[i+1]*.587+rgba[i+2]*.114);rawCalls++;const result=await rpc('raw',{kind:'gray8',width,height,bytes});if(forceMissingFolio)result.tsv=result.tsv.split('\n').filter(row=>!row.endsWith('\t17')).join('\n');return result},close(){if(pendingReject){clearTimeout(pendingTimer);const reject=pendingReject;pendingReject=null;reject(Error('LAB_CANCELLED'))}if(worker){worker.terminate();worker=null;closed++}}}:null;
 const rec=createPdfOcrSession({engine});try{
 const output={};const ordered=[fixtures.find(f=>f.id==='blank'),...fixtures.filter(f=>f.id!=='blank'),...(engine?[{...fixtures.at(-1),id:'forced-folio'}]:[])];for(const f of ordered){forceMissingFolio=f.id==='forced-folio';const c=document.createElement('canvas');c.width=f.width*3;c.height=f.height*3;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.scale(3,3);ctx.font='16px Arial';ctx.textBaseline='top';ctx.fillStyle='#111';for(const g of f.groups)g.lines.forEach((x,i)=>ctx.fillText(x,g.x,55+i*35));if(f.folio)ctx.fillText('17',190,525);const rgba=ctx.getImageData(0,0,c.width,c.height).data,rgb=new Uint8Array(c.width*c.height*3);for(let i=0,j=0;i<rgba.length;i+=4){rgb[j++]=rgba[i];rgb[j++]=rgba[i+1];rgb[j++]=rgba[i+2]}const bytes=pdf(rgb,c.width,c.height);c.width=c.height=0;const {task}=await openLocalPdfDocument(bytes);try{const doc=await task.promise;const extracted=await readPage(doc,1,null,rec);const classified=classifySourcePage([extracted],1);output[f.id]={extracted,classified,started,rawCalls}}catch(e){output[f.id]={error:e.message}}finally{await task.destroy()}}
 return {output,started,rawCalls};
 }finally{rec.close()}
 },mode);
 results[mode]={...result,external,errors,requests:[...new Set(requests)]};await context.close();
 }
 fs.writeFileSync(out,JSON.stringify(results,null,2));assert.deepEqual(results.legacy.external,[]);assert.deepEqual(results.candidate.external,[]);assert.deepEqual(results.legacy.errors,[]);assert.deepEqual(results.candidate.errors,[]);
 for(const k of ['spa','eng','spread','blank','folio']){const a=results.legacy.output[k],b=results.candidate.output[k];assert(!a.error&&!b.error,k+' extraction failed');assert.equal(a.classified.sourcePage,1);assert.equal(b.classified.sourcePage,1);assert.equal(a.extracted.ocrRegions,b.extracted.ocrRegions);assert.equal(a.extracted.lines.map(x=>x.text).join(' '),b.extracted.lines.map(x=>x.text).join(' '),k+' text');assert.deepEqual(a.extracted.lines.map(({text,y,size,region})=>({text,y,size,region})),b.extracted.lines.map(({text,y,size,region})=>({text,y,size,region})),k+' geometry');assert.deepEqual(a.classified.blocks,b.classified.blocks,k+' classification');};assert.equal(results.candidate.output.blank.started,0);assert.equal(results.candidate.output['forced-folio'].error,'LAB_UNSUPPORTED_FOLIO_MODE');
 console.log('PASS actual synthetic PDF extraction+classification core; report geometry and folio separately');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
