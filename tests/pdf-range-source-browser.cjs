const {chromium}=require("playwright"),assert=require("node:assert/strict"),fs=require("node:fs/promises"),path=require("node:path"),os=require("node:os");
async function generate(file){
 const handle=await fs.open(file,'wx'),offsets=[0],P=110,W=512,H=456;let pos=0;
 async function write(data){const b=Buffer.isBuffer(data)?data:Buffer.from(data,'ascii');const result=await handle.write(b,0,b.length,pos);assert.equal(result.bytesWritten,b.length);pos+=b.length;}
 async function object(n,text){offsets[n]=pos;await write(n+' 0 obj\n');await write(text);await write('\nendobj\n');}
 async function stream(n,dict,bytes){offsets[n]=pos;await write(n+' 0 obj\n<< '+dict+' /Length '+bytes.length+' >>\nstream\n');await write(bytes);await write('\nendstream\nendobj\n');}
 try{
  await write('%PDF-1.4\n');await object(1,'<< /Type /Catalog /Pages 2 0 R >>');await object(2,'<< /Type /Pages /Count '+P+' /Kids ['+Array.from({length:P},(_,i)=>(4+i*3)+' 0 R').join(' ')+'] >>');await object(3,'<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  for(let i=0;i<P;i++){
   const n=4+i*3,raw=Buffer.alloc(W*H*3);for(let j=0;j<raw.length;j+=3){raw[j]=(i*17)&255;raw[j+1]=(i*31)&255;raw[j+2]=(i*43)&255;}
   await object(n,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 512 520] /Resources << /Font << /F1 3 0 R >> /XObject << /Im '+(n+1)+' 0 R >> >> /Contents '+(n+2)+' 0 R >>');
   await stream(n+1,'/Type /XObject /Subtype /Image /Width '+W+' /Height '+H+' /ColorSpace /DeviceRGB /BitsPerComponent 8',raw);
   await stream(n+2,'',Buffer.from('q 512 0 0 456 0 0 cm /Im Do Q BT /F1 24 Tf 10 480 Td (Original synthetic page '+(i+1)+') Tj ET'));
  }
  const xref=pos;await write('xref\n0 '+offsets.length+'\n0000000000 65535 f \n'+offsets.slice(1).map(x=>String(x).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 }finally{await handle.close();}
 return pos;
}
(async()=>{
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'bh-pdf-range-')),file=path.join(dir,'original.pdf'),size=await generate(file);assert(size>=64*1024*1024&&size<120*1024*1024);
 const root=path.resolve('.'),vendor=process.env.BOOKHAVEN_TEST_VENDOR||path.join(root,'prototype/vendor'),sp=(await import('@sparticuz/chromium')).default;
 const browser=await chromium.launch({executablePath:process.env.BOOKHAVEN_LAB_CHROME||await sp.executablePath(),args:process.env.BOOKHAVEN_LAB_CHROME?[]:sp.args,headless:true});
 try{
  const ctx=await browser.newContext(),page=await ctx.newPage(),outside=[],errors=[],served=[];const origin='https://bookhaven.test';page.on('pageerror',e=>errors.push(e.stack||e.message));
  await ctx.route('**/*',async route=>{const u=new URL(route.request().url());if(u.origin!==origin){outside.push(u.href);return route.abort();}
   if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Original PDF range QA</title>'});
   if(u.pathname==='/range'){
    const offset=Number(u.searchParams.get('o')),count=Number(u.searchParams.get('n'));assert(Number.isSafeInteger(offset)&&Number.isSafeInteger(count)&&offset>=0&&count>0&&count<=4*1024*1024&&offset+count<=size);
    const data=Buffer.alloc(count),h=await fs.open(file,'r');try{assert.equal((await h.read(data,0,count,offset)).bytesRead,count);}finally{await h.close();}
    served.push([offset,count]);return route.fulfill({contentType:'application/octet-stream',body:data});
   }
   const rel=decodeURIComponent(u.pathname.slice(1)),name=rel.startsWith('prototype/vendor/')?path.join(vendor,rel.slice(17)):path.join(root,rel);
   try{return route.fulfill({contentType:rel.endsWith('.mjs')?'text/javascript':'application/octet-stream',body:await fs.readFile(name)});}catch{return route.fulfill({status:404,body:''});}
  });await page.goto(origin);
  let phase='positive';const known=[];page.removeAllListeners('pageerror');page.on('pageerror',e=>{const stack=e.stack||e.message; if(phase==='late-negative'&&e.message==='Worker was terminated'&&stack.includes('pdf.worker.min.mjs'))known.push(stack);else errors.push(stack);});page.on('console',msg=>{console.log('PDF QA',msg.text());if(msg.text()==='LATE_NEGATIVE_BEGIN')phase='late-negative';if(msg.text()==='LATE_NEGATIVE_END')phase='other-negative';});
  const evaluation=page.evaluate(async ({size,existing})=>{
   const {openPdfRangeSource,openPdfBlob}=await import('/prototype/local-books.mjs'),stats=[],negatives=[];
   const source=(mode='ok')=>{const m={bytes:0,max:0,requests:0,active:0,peak:0};stats.push(m);return {size,async read(o,n,{signal}){
    m.requests++;m.bytes+=n;m.max=Math.max(m.max,n);m.active++;m.peak=Math.max(m.active,m.peak);
    try{
     if(mode==='abort'){await new Promise(r=>setTimeout(r,100));if(signal.aborted)throw Error('Cancelled');}
     const bytes=new Uint8Array(await (await fetch('/range?o='+o+'&n='+n,{signal})).arrayBuffer());
     if(mode==='truncate'||mode==='late-truncate'&&o>0)return bytes.slice(0,-1);
     if(mode==='bad-header'&&o===0)bytes.fill(0,0,1024);
     return bytes;
    }finally{m.active--;}
   }}};
   const open=src=>existing?openPdfBlob({size:src.size,slice:(begin,end)=>({arrayBuffer:async()=>{const b=await src.read(begin,end-begin,{});return b.buffer;}})}):openPdfRangeSource(src,{onMetric:m=>{if(m.phase!=='request')console.log('METRIC',JSON.stringify(m));}});
   console.log('OPEN',existing);const opened=await open(source());console.log('TASK');const doc=await opened.task.promise;console.log('DOC',doc.numPages);
   if(doc.numPages!==110)throw Error('Page count');
   const rendered=[];
   for(const n of [1,2,110]){console.log('PAGE',n);const p=await doc.getPage(n),canvas=document.createElement('canvas'),v=p.getViewport({scale:.5});canvas.width=v.width;canvas.height=v.height;const context=canvas.getContext('2d');await p.render({canvasContext:context,viewport:v}).promise;const text=(await p.getTextContent()).items.map(x=>x.str).join(' ');if(!text.includes('page '+n)||context.getImageData(4,100,1,1).data[3]!==255)throw Error('Wrong page');rendered.push({n,text,pixel:Array.from(context.getImageData(4,100,1,1).data)});p.cleanup();}
   await opened.dispose();const initial={...stats[0]};
   const reopened=await open(source()),doc2=await reopened.task.promise;const last=await doc2.getPage(110);if(!(await last.getTextContent()).items.some(x=>x.str.includes('page 110')))throw Error('Cold page');await reopened.dispose();
   console.log('POSITIVE_COMPLETE');
   async function deny(label,fn){try{await fn();throw Error('Accepted '+label);}catch(e){if(e.message.startsWith('Accepted'))throw e;negatives.push(label);}}
   await deny('truncated',()=>openPdfRangeSource(source('truncate')));
   console.log('LATE_NEGATIVE_BEGIN');await deny('late range truncation',async()=>{const invalid=await openPdfRangeSource(source('late-truncate'));try{await invalid.task.promise;}finally{await invalid.dispose();}});
   await new Promise(r=>setTimeout(r,100));console.log('LATE_NEGATIVE_END');
   await deny('invalid magic',()=>openPdfRangeSource(source('bad-header')));
   const control=new AbortController(),cancelled=openPdfRangeSource(source('abort'),{signal:control.signal});setTimeout(()=>control.abort(),10);await deny('cancelled',()=>cancelled);
   return {size,rendered,initial,reopen:stats[1],negatives,stats};
  },{size,existing:process.argv.includes('--existing')});
  let timer;const report=await Promise.race([evaluation,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('PDF QA timeout; served '+JSON.stringify(served.slice(-8)))),60000);})]).finally(()=>clearTimeout(timer));
  console.log(JSON.stringify({...report,knownWorkerTermination:known}));assert(known.length<=1);assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);assert.equal(report.negatives.length,4);assert(report.initial.bytes<size);assert(report.reopen.bytes<size);if(!process.argv.includes("--existing"))assert(report.stats.every(s=>s.max<=4*1024*1024&&s.peak<=1&&s.active===0));console.log(JSON.stringify({status:'PASS actual PDF.js range rendering synthetic',...report,knownWorkerTermination:known.length,hostRequests:served.length}));
 }finally{await browser.close();await fs.unlink(file);await fs.rmdir(dir);}
})().catch(e=>{console.error(e);process.exitCode=1;});
