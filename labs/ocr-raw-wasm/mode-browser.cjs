const {chromium}=require('playwright');
const sp=require('@sparticuz/chromium').default;
const {readFileSync,writeFileSync}=require('node:fs'),{resolve}=require('node:path'),assert=require('node:assert/strict');
const [root,models,out]=process.argv.slice(2),app=resolve('prototype/pdf-ocr.mjs'),origin='https://ocr-lab.invalid';
(async()=>{const browser=await chromium.launch({executablePath:await sp.executablePath(),args:[...sp.args,'--disable-background-networking']});
 try{
 const context=await browser.newContext({serviceWorkers:'block'}),page=await context.newPage(),external=[],requests=[],errors=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await context.route('**/*',route=>{
  const u=new URL(route.request().url());if(u.origin!==origin){external.push(u.origin);return route.abort();}
  requests.push(u.pathname);let body,contentType;
  if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<!doctype html><html><body>Synthetic QA</body></html>'});
  if(u.pathname==='/prototype/pdf-ocr.mjs'){body=readFileSync(app);contentType='text/javascript';}
  else if(u.pathname==='/raw.worker.js'){body=readFileSync(resolve(__dirname,'raw.mode.worker.js'));contentType='text/javascript';}
  else if(/^\/bookhaven-raw-plain\.(?:js|wasm)$/.test(u.pathname)){body=readFileSync(resolve(root,u.pathname.slice(1)));contentType=u.pathname.endsWith('.js')?'text/javascript':'application/wasm';}
  else if(/^\/models\/(?:spa|eng)\.traineddata\.gz$/.test(u.pathname)){body=readFileSync(resolve(models,u.pathname.split('/').at(-1)));contentType='application/octet-stream';}
  else return route.abort();
  return route.fulfill({contentType,body});
 });
 await page.goto(origin);
 const result=await page.evaluate(async()=>{
  const {rasterDimensions,gutterFraction,linesFromTsv}=await import('/prototype/pdf-ocr.mjs');
  const fixtures=[
   {id:'spa',width:400,height:550,groups:[{x:30,lines:['La niña leyó un libro.','¡Qué día tan hermoso!','El corazón y la canción.','España: cañón y pingüino.']}]},
   {id:'eng',width:400,height:550,groups:[{x:30,lines:['The clever reader smiles.','This is an English sentence.','A quiet room, a good book.']}]},
   {id:'spread',width:800,height:500,groups:[{x:25,lines:['Primera hoja a la izquierda.','El árbol tiene raíces.','Una canción para mamá.','El niño leyó y escribió.']},{x:420,lines:['Second page on the right.','The stars shine at night.','A gentle breeze arrives.','Open the book and read.']}]},
   {id:'color',width:400,height:550,groups:[{x:30,lines:['La poesía es azul.','Red roses and violet skies.','Palabras con tinta de color.'],colors:['#113f73','#7a1823','#47215d'],alpha:[1,1,.8]}]},
   {id:'blank',width:400,height:550,groups:[]}
  ];
  const canvasOf=(w,h)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
  function paint(canvas,f,scale){
   const c=canvas.getContext('2d',{willReadFrequently:true});c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);
   c.save();c.scale(scale,scale);c.font='16px Arial';c.fillStyle='#111';c.textBaseline='top';
   for(const g of f.groups)for(let i=0;i<g.lines.length;i++){c.fillStyle=g.colors?.[i]||'#111';c.globalAlpha=g.alpha?.[i]??1;c.fillText(g.lines[i],g.x,55+i*35);}c.restore();
  }
  function analyze(canvas){const s=canvasOf(128,Math.max(32,Math.round(128*canvas.height/canvas.width))),ctx=s.getContext('2d',{willReadFrequently:true});ctx.drawImage(canvas,0,0,s.width,s.height);
   const pixels=ctx.getImageData(0,0,s.width,s.height).data;let min=255,max=0;
   for(let i=0;i<pixels.length;i+=4){const v=pixels[i]*.299+pixels[i+1]*.587+pixels[i+2]*.114;min=Math.min(min,v);max=Math.max(max,v);}
   const blank=max-min<18,gutter=blank?null:gutterFraction(s.width,s.height,pixels);s.width=s.height=0;return {blank,gutter};}
  function rpc(w){let id=0;return(action,payload)=>new Promise((resolve,reject)=>{const token=++id,timer=setTimeout(()=>{w.terminate();reject(Error('timeout'));},90000);const cb=({data})=>{if(data.id!==token)return;w.removeEventListener('message',cb);clearTimeout(timer);data.error?reject(Error(data.error)):resolve(data.result);};w.addEventListener('message',cb);w.postMessage({id:token,action,payload},payload?.bytes?[payload.bytes.buffer]:[]);});}
  function words(s){return s.normalize('NFC').trim().replace(/\s+/g,' ');}
  const worker=new Worker('/raw.worker.js'),call=rpc(worker),output={};let init;
  try {
   init=await call('init');
   const rejected=[];for(const p of [{kind:'gray8',mode:'auto',width:2601,height:1,bytes:new Uint8Array(2601)},{kind:'gray8',mode:'auto',width:10,height:2,bytes:new Uint8Array(1)},{kind:'gray8',mode:'auto',width:2600,height:2600,bytes:new Uint8Array(1)},{kind:'gray8',mode:'auto',width:1.5,height:1,bytes:new Uint8Array(1)},...['png','jpeg','tiff','webp','gif','pdf','file','url'].map(kind=>({kind,mode:'auto',width:1,height:1,bytes:new Uint8Array(1)}))]){try{await call('raw',p);}catch(e){if(e.message.includes('invalid raw raster'))rejected.push(p.kind);}}
   const nativeRejected=await call('nativeGuard');
   const invalidModes=[];for(const mode of [undefined,'8','word',{},3,7]){try{await call('raw',{kind:'gray8',mode,width:1,height:1,bytes:new Uint8Array(1)});}catch(e){if(e.message.includes('invalid raw raster'))invalidModes.push(String(mode));}}
   for(const f of fixtures){
    const size=rasterDimensions(f.width,f.height),raster=canvasOf(size.width,size.height);paint(raster,f,size.scale);const evaluation=analyze(raster),stats={blank:evaluation.blank,regions:0,lines:[],metrics:[]};
    if(!evaluation.blank){const split=evaluation.gutter===null?null:Math.round(raster.width*evaluation.gutter),regions=split?[{x:0,w:split},{x:split,w:raster.width-split}]:[{x:0,w:raster.width}];stats.regions=regions.length;
     for(const [r,area] of regions.entries()){const c=canvasOf(area.w,raster.height);const ctx=c.getContext('2d');ctx.drawImage(raster,area.x,0,area.w,raster.height,0,0,area.w,raster.height);const rgba=ctx.getImageData(0,0,c.width,c.height).data,bytes=new Uint8Array(c.width*c.height);
      for(let i=0,j=0;i<rgba.length;i+=4,j++){if(rgba[i+3]!==255)throw Error('not flattened');bytes[j]=Math.round(rgba[i]*.299+rgba[i+1]*.587+rgba[i+2]*.114);}
      const ans=await call('raw',{kind:'gray8',mode:'auto',width:c.width,height:c.height,bytes});stats.metrics.push({engineMs:ans.elapsedMs,heap:ans.heap,inputBytes:ans.inputBytes,confidence:ans.confidence});
      stats.lines.push(...linesFromTsv(ans.tsv,{rasterHeight:raster.height,pageHeight:f.height,region:r}));c.width=c.height=0;}
    }
    stats.text=words(stats.lines.map(x=>x.text).join(' '));stats.expected=words(f.groups.flatMap(g=>g.lines).join(' '));output[f.id]=stats;raster.width=raster.height=0;
   }
   const folioCanvas=canvasOf(140,100),fc=folioCanvas.getContext('2d');fc.fillStyle='#fff';fc.fillRect(0,0,140,100);fc.fillStyle='#111';fc.font='64px Arial';fc.fillText('17',25,75);
   const folioRgba=fc.getImageData(0,0,140,100).data,folioBytes=new Uint8Array(140*100);for(let i=0,j=0;i<folioRgba.length;i+=4,j++)folioBytes[j]=folioRgba[i];
   const folio=await call('raw',{kind:'gray8',mode:'folio',width:140,height:100,bytes:folioBytes});folioCanvas.width=folioCanvas.height=0;
   const folioText=words(linesFromTsv(folio.tsv,{rasterHeight:100,pageHeight:100}).map(x=>x.text).join(' '));
   // AUTO immediately after PSM8 must restore ordinary multi-line segmentation.
   const again=fixtures.find(f=>f.id==='eng'),sz=rasterDimensions(again.width,again.height),rc=canvasOf(sz.width,sz.height);paint(rc,again,sz.scale);const rgba=rc.getContext('2d').getImageData(0,0,rc.width,rc.height).data,gray=new Uint8Array(rc.width*rc.height);for(let i=0,j=0;i<rgba.length;i+=4,j++)gray[j]=Math.round(rgba[i]*.299+rgba[i+1]*.587+rgba[i+2]*.114);const resumed=await call('raw',{kind:'gray8',mode:'auto',width:rc.width,height:rc.height,bytes:gray});const resumedText=words(linesFromTsv(resumed.tsv,{rasterHeight:rc.height,pageHeight:again.height}).map(x=>x.text).join(' '));rc.width=rc.height=0;
   await call('close');return {init,rejected,nativeRejected,invalidModes,folio:{mode:folio.mode,text:folioText},resumed:{mode:resumed.mode,text:resumedText},output,bounds:rasterDimensions(50000,20000)};
  }finally{worker.terminate();}
 });
 const reference=JSON.parse(readFileSync(resolve(__dirname,'reference.json'))),comparison={};for(const [id,p] of Object.entries(result.output)){const old=reference[id];comparison[id]={exactReference:p.text===old.text,exactExpected:p.text===p.expected,geometryEqual:JSON.stringify(p.lines.map(({text,y,size,region})=>({text,y,size,region})))===JSON.stringify(old.lines.map(({text,y,size,region})=>({text,y,size,region})))};}
 writeFileSync(out,JSON.stringify({...result,comparison,external,errors,requests:[...new Set(requests)].sort()},null,2));
 assert.deepEqual(external,[]);assert.deepEqual(errors,[]);assert.equal(result.rejected.length,12);assert.deepEqual(result.nativeRejected,[-1,-1,-1,-1,-1,-1]);assert.equal(result.invalidModes.length,6);assert.deepEqual(result.folio,{mode:'folio',text:'17'});assert.equal(result.resumed.mode,'auto');assert.equal(result.resumed.text,result.output.eng.text);
 assert.deepEqual(result.init.exports,['_bh_ocr_confidence','_bh_ocr_end','_bh_ocr_init','_bh_ocr_recognize_gray','_bh_ocr_tsv']);assert(result.bounds.width<=2600&&result.bounds.height<=2600&&result.bounds.width*result.bounds.height<=3800000);
 for(const [id,p] of Object.entries(result.output)){assert.equal(p.regions,reference[id].regions);assert.equal(p.blank,reference[id].blank);assert(p.text===reference[id].text||p.text===p.expected,`OCR reference regression ${id}`);assert(p.lines.every((x,i)=>!i||x.region>=p.lines[i-1].region));}
 console.log('PASS synthetic text, region order, gray bounds, encoded format rejection, bridge guards and offline browser; geometry equality reported separately');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
