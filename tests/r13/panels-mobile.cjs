const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..'),port=process.env.R13_UI_PORT||'4263';
const base='http://127.0.0.1:'+port+'/';
const server=spawn(process.execPath,[path.join(root,'server.cjs'),'--port',port],{stdio:['ignore','pipe','inherit']});
const captures=path.join(root,'captures/r13'), fixture=path.join(root,'legacy/art/kids/synthetic-demo.pdf');
const illustrated=path.join(root,'tests/fixtures/synthetic-illustrated-covers.pdf');
const previewToken='/__native_drive/'+ 'b'.repeat(32);
const token='/__native_drive/'+ 'a'.repeat(32);
let browser;
(async()=>{
 await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',reject);});
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await require('@sparticuz/chromium').default.executablePath(),args:['--no-sandbox','--enable-unsafe-swiftshader']});
 const p=await browser.newPage({viewport:{width:393,height:852},hasTouch:true,isMobile:true});
 p.setDefaultTimeout(10000);
 const external=[],legacy=[],pageErrors=[],localTransfers=[],previewTransfers=[];
 p.on('pageerror',e=>pageErrors.push(e.message));
 await p.route('**/*',async r=>{
  const url=r.request().url();
  if(url===base.slice(0,-1)+previewToken){previewTransfers.push(url);return r.fulfill({status:200,contentType:'application/pdf',body:fs.readFileSync(illustrated)});}
  if(url===base.slice(0,-1)+token){
    localTransfers.push(url);
    return r.fulfill({status:200,contentType:'application/pdf',body:fs.readFileSync(fixture)});
  }
  if(!url.startsWith(base)&&!/^(data|blob):/.test(url)){external.push(url);return r.abort();}
  if(new URL(url).pathname.startsWith('/legacy/'))legacy.push(url);
  return r.continue();
 });
 const game=async()=>{await p.goto(base+'prototype/');await p.waitForFunction(()=>window.bookhavenQA?.ready);};
 const getSheet=()=>p.locator('#sheet:not([hidden])');
 const settled=()=>p.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#sheet')).opacity)>.99);
 const save=async name=>{await settled();await p.screenshot({path:path.join(captures,name+'.png')});};
 const dock=async()=>{
  if(await getSheet().count())await settled();
  assert.equal(await p.evaluate(()=>{
   const n=document.querySelector('.app>nav'),r=n.getBoundingClientRect(),sh=document.querySelector('#sheet');
   return Math.abs(r.bottom-innerHeight)<1&&getComputedStyle(n).position==='fixed'&&r.left>=0&&r.right<=innerWidth+1
    && (sh.hidden||sh.getBoundingClientRect().bottom+2<r.top)&&document.documentElement.scrollWidth<=innerWidth+1;
  }),true);
 };
 const same=()=>assert.match(p.url(),/\/prototype\/$/);
 await game();await dock();await p.evaluate(()=>scrollTo(0,document.documentElement.scrollHeight));await dock();
 await p.locator('#shop').tap();same();await dock();
 const market=p.locator('#visual-pack-market');
 await market.getByRole('heading',{name:'Harry Potter'}).waitFor();
 await market.locator('img').evaluate(i=>i.decode());
 await market.getByText('Ver temas en preparación',{exact:true}).tap();
 assert.equal(await market.getByRole('button',{name:'No disponible en este prototipo',exact:true}).count(),4);
 await getSheet().evaluate(x=>x.scrollTop=x.scrollHeight);await dock();
 await getSheet().evaluate(x=>x.scrollTop=0);await save('unified-market-393');
 await market.getByRole('button',{name:'Ver en la Sala de la Luna'}).tap();same();
 await p.locator('#character').tap();await p.getByRole('heading',{name:'Atuendo de la Torre del León'}).waitFor();same();await dock();
 await p.locator('#decorate').tap();await p.getByRole('button',{name:'Telescopio · Visible'}).tap();
 await p.getByRole('button',{name:'Telescopio · Oculto'}).waitFor();
 await p.locator('#library').tap();same();
 const drive=p.getByRole('region',{name:'Biblioteca de Drive'});
 await drive.getByText('Disponible en la aplicación Android.').waitFor();
 await getSheet().getByLabel('Seleccionar archivo de libro').setInputFiles(fixture);
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')).books.some(x=>x.format==='pdf'));
 await getSheet().getByRole('heading',{name:'Mis libros'}).waitFor();
 const pdf=await p.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')).books.find(x=>x.format==='pdf'));
 assert.match(pdf.content,/La luna de papel/i);
 const shelf=p.getByRole('region',{name:'Librero local'});
 await shelf.getByRole('button',{name:'Abrir ficha de '+pdf.title,exact:true}).tap();
 await shelf.getByRole('button',{name:'Leer',exact:true}).tap();
 await p.locator('.paper').getByText(/La luna de papel/i).waitFor();
 await save('unified-pdf-reader-393');same();await dock();
 assert.ok(pdf.pdfKey);
 await getSheet().getByRole('button',{name:'Ver PDF original'}).tap();
 const original=getSheet().getByRole('region',{name:'Vista original PDF'});
 await original.getByText('PDF · Página 1 de 2').waitFor();
 assert.equal(await original.locator('canvas').evaluate(c=>{
  const {data}=c.getContext('2d').getImageData(0,0,c.width,c.height);
  return c.dataset.pdfPage==='1'&&c.width>150&&data.some((x,i)=>i%4===3&&x>0);
 }),true);
 await original.getByRole('button',{name:'Página PDF ›'}).tap();
 await original.getByText('PDF · Página 2 de 2').waitFor();await save('unified-pdf-original-393');
 assert.equal(await p.evaluate(key=>new Promise(resolve=>{
  const open=indexedDB.open('bookhaven-library-r12',1);
  open.onsuccess=()=>{const r=open.result.transaction('pdf-sources').objectStore('pdf-sources').get(key);r.onsuccess=()=>resolve(r.result?.size);};
 }),pdf.pdfKey),fs.statSync(fixture).size);
 await p.reload();await p.waitForFunction(()=>window.bookhavenQA?.ready);
 await p.locator('#openbook').tap();await p.locator('.paper').getByText(/La luna de papel/i).waitFor();
 await getSheet().getByRole('button',{name:'Ver PDF original'}).tap();await getSheet().getByText('PDF · Página 2 de 2').waitFor();
 await p.locator('#room').tap();await p.locator('#popup').tap();
 const owl=getSheet().locator('img[src$="owl_folded.png"]');await owl.waitFor();
 await getSheet().getByRole('button',{name:'Desplegar',exact:true}).tap();
 await getSheet().locator('img[src$="owl_open.png"]').waitFor();same();await dock();
 await save('unified-cuento-393');
 assert.equal((await p.request.get(base+'legacy/')).status(),404);
 assert.equal((await p.request.get(base+'legacy/mercado')).status(),404);
 await p.locator('#library').tap();
 await getSheet().getByLabel('Seleccionar archivo de libro').setInputFiles(illustrated);
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')).books.length===3);
 const localShelf=p.getByRole('region',{name:'Librero local'});
 const illustratedTitle=await p.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')).books.at(-1).title);
 assert.equal(illustratedTitle,'synthetic-illustrated-covers','placeholder PDF metadata falls back to filename');
 const illustratedTile=localShelf.getByRole('button',{name:'Abrir ficha de '+illustratedTitle,exact:true});
 await illustratedTile.waitFor();await illustratedTile.locator('img.book-cover-front').evaluate(i=>i.decode());
 const pixel=async loc=>loc.evaluate(i=>{const c=document.createElement('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;const x=c.getContext('2d');x.drawImage(i,0,0);return Array.from(x.getImageData(15,15,1,1).data);});
 const front=await pixel(illustratedTile.locator('img.book-cover-front'));
 await save('library-local-shelf-393');
 await illustratedTile.tap();
 await localShelf.getByRole('button',{name:'Última página',exact:true}).tap();
 const rear=localShelf.locator('.shelf-detail img.book-cover-rear');
 await rear.evaluate(i=>i.decode());
 assert.notDeepEqual(front,await pixel(rear),'first and last actual PDF covers are distinct pixels');
 await save('library-back-cover-393');
 await p.locator('#room').tap();
 await p.locator('#activeBookCover img.book-cover-front').evaluate(i=>i.decode());
 const geometry=async()=>p.locator('#openbook').evaluate(async b=>{
   const i=b.querySelector('img');await i.decode();const c=document.createElement('canvas');c.width=i.naturalWidth;c.height=i.naturalHeight;
   const ctx=c.getContext('2d');ctx.drawImage(i,0,0);const alpha=ctx.getImageData(0,0,c.width,c.height).data;
   let minX=c.width,minY=c.height,maxX=0,maxY=0;
   for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){if(alpha[(y*c.width+x)*4+3]<28)continue;minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x+1);maxY=Math.max(maxY,y+1);}
   const box=i.getBoundingClientRect(),button=b.getBoundingClientRect(),scale=Math.min(box.width/c.width,box.height/c.height);
   return {dx:box.x+box.width/2+(minX+maxX-c.width)*scale/2-(button.x+button.width/2),dy:box.y+box.height/2+(minY+maxY-c.height)*scale/2-(button.y+button.height/2)};
 });
 await p.locator('#openbook').evaluate(b=>b.scrollIntoView({block:'center'}));
 const icon393=await geometry();assert.ok(Math.abs(icon393.dx)<.8&&Math.abs(icon393.dy)<.8);
 await p.screenshot({path:path.join(captures,'current-book-cover-393.png')});
 await p.setViewportSize({width:320,height:568});
 await p.locator('#openbook').evaluate(b=>b.scrollIntoView({block:'center'}));
 const icon320=await geometry();assert.ok(Math.abs(icon320.dx)<.8&&Math.abs(icon320.dy)<.8);
 await p.screenshot({path:path.join(captures,'current-book-cover-320.png')});
 await p.setViewportSize({width:393,height:852});
 await p.addInitScript(({tok,previewTok})=>{
  window.synthetic=[];
  const dispatch=(state,rest={})=>window.dispatchEvent(new CustomEvent('bh-original-library',{detail:{state,...rest}}));
  const books=[{id:'cuento-prueba',title:'PDF sintético de Drive',theme:'Sala de la Luna'},
   {id:'cuento-oculto',title:'Catálogo sin cubierta',theme:'Muestra'},
   {id:'reglas-prueba',title:'Manual del búho',theme:'Muestra'}, {id:'bad/id',title:'No mostrar'}];
  window.BookhavenAndroid={
   connectOriginalLibrary(){synthetic.push('connect');dispatch('connected');dispatch('catalog',{books});},
   previewOriginalPdf(id){synthetic.push(['preview',id]);
    if(id==='cuento-prueba')dispatch('previewReady',{id,url:previewTok});
    else dispatch('previewError',{id,message:'PDF demasiado grande para vista breve'});
   },
   previewOriginalPdfExplicit(id){synthetic.push(['preview-explicit',id]);dispatch('previewReady',{id,url:previewTok});},
   refreshOriginalLibrary(){synthetic.push('refresh');dispatch('catalog',{books});},
   disconnectOriginalLibrary(){synthetic.push('disconnect');dispatch('disconnected');},
   importOriginalPdf(id){synthetic.push(['import',id]);dispatch('importing');dispatch('importReady',{id,url:tok,title:'PDF sintético de Drive'});},
   availableVoices(){return JSON.stringify([{lang:'es-CL',voiceURI:'off',localService:true},{lang:'es-CL',voiceURI:'remote',localService:false}]);},
   speak(text,id,voice){synthetic.push(['speak',text,id,voice]);for(const [type,offset] of [['start',0],['range',9]])window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{id,type,offset}}));},
   cancel(){synthetic.push('cancel');},
   exportPassageWav(text,voice,title){synthetic.push(['wav',text,voice,title]);window.dispatchEvent(new CustomEvent('bh-wav-export',{detail:{state:'saved',message:'Guardado simulado'}}));}
  };
 },{tok:token,previewTok:previewToken});
 await p.reload();await p.waitForFunction(()=>window.bookhavenQA?.ready);
 await p.locator('#library').tap();
 assert.deepEqual(await p.evaluate(()=>synthetic),[],'opening local library must not connect');
 const topCTA=drive.getByRole('button',{name:'Conectar biblioteca de Drive'});
 assert.equal(await topCTA.evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight*.55),true,'Drive action starts in first viewport');
 await save('unified-drive-disconnected-synthetic-393');
 await drive.getByRole('button',{name:'Conectar biblioteca de Drive'}).tap();
 const driveShelf=p.getByRole('region',{name:'Librero de Drive'});
 const driveTile=driveShelf.getByRole('button',{name:'Abrir ficha de PDF sintético de Drive'});
 await driveTile.waitFor();
 await driveTile.locator('img.book-cover-front').evaluate(i=>i.decode());
 await save('library-drive-shelf-393');
 assert.equal(await drive.getByRole('button',{name:'Importar PDF',exact:true}).count(),0,'no repeated actions in catalog');
 assert.equal(await p.evaluate(()=>synthetic.filter(x=>x[0]==='preview-explicit').length),0);
 const explicitTile=driveShelf.getByRole('button',{name:'Abrir ficha de Catálogo sin cubierta'});
 await explicitTile.tap();
 await driveShelf.getByRole('button',{name:'Ver cubiertas',exact:true}).tap();
 const explicitView=driveShelf.locator('.shelf-cover-gallery');
 await explicitView.locator('img.book-cover-front').evaluate(i=>i.decode());
 await explicitView.locator('img.book-cover-rear').evaluate(i=>i.decode());
 await explicitTile.locator('img.book-cover-front').evaluate(i=>i.decode());
 assert.equal(await explicitTile.getAttribute('aria-expanded'),'true','thumbnail updates without losing the selected book');
 await save('library-drive-explicit-covers-393');
 assert.deepEqual(await p.evaluate(()=>synthetic.filter(x=>x[0]==='preview-explicit')),[['preview-explicit','cuento-oculto']]);
 await driveTile.tap();
 assert.equal(await drive.getByText('No mostrar').count(),0);
 await drive.getByRole('button',{name:'Actualizar catálogo'}).tap();
 await drive.getByRole('button',{name:'Importar PDF',exact:true}).tap();
 await drive.getByRole('button',{name:'Leer copia local'}).waitFor();
 assert.equal(localTransfers.length,1);
 assert.deepEqual(await p.evaluate(()=>synthetic.filter(x=>!Array.isArray(x)||!['preview','preview-explicit'].includes(x[0]))),['connect','refresh',['import','cuento-prueba']]);
 await getSheet().evaluate(x=>x.scrollTop=0);await save('unified-drive-connected-synthetic-393');
 await drive.getByRole('button',{name:'Desconectar Drive'}).tap();
 await drive.getByRole('button',{name:'Conectar biblioteca de Drive'}).waitFor();
 await p.getByRole('region',{name:'Librero local'}).getByRole('button',{name:'Abrir ficha de PDF sintético de Drive'}).tap();
 await p.getByRole('region',{name:'Librero local'}).getByRole('button',{name:'Leer',exact:true}).tap();
 await p.locator('.paper').getByText(/La luna de papel/i).waitFor();
 assert.equal(localTransfers.length,1);
 await p.locator('#library').tap();
 await p.getByRole('region',{name:'Librero local'}).getByRole('button',{name:'Abrir ficha de El búho de la luna'}).tap();
 await p.getByRole('region',{name:'Librero local'}).getByRole('button',{name:'Escuchar',exact:true}).tap();
 const audio=p.getByRole('region',{name:'Reproductor local'});
 await audio.getByRole('button',{name:'Reproducir',exact:true}).tap();
 await audio.getByRole('button',{name:'Pausar',exact:true}).tap();
 await audio.getByRole('button',{name:'Continuar',exact:true}).tap();
 let spoken=await p.evaluate(()=>synthetic.filter(x=>x[0]==='speak'));
 assert.equal(spoken.at(-1)[3],'off');assert.equal(spoken.at(-1)[1],spoken.at(-2)[1].slice(9));
 await p.evaluate(()=>{const id=synthetic.filter(x=>x[0]==='speak').at(-1)[2];window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{id,type:'end'}}));});
 await getSheet().getByText('Página 2 / 2',{exact:true}).waitFor();
 await audio.getByRole('button',{name:'Detener',exact:true}).tap();
 await audio.getByRole('button',{name:'Exportar esta página a WAV'}).tap();
 await audio.getByText('Guardado simulado').waitFor();
 assert.match((await p.evaluate(()=>synthetic.find(x=>x[0]==='wav')))[1],/^con los ojos\./);
 await save('unified-player-393');same();await dock();
 await p.setViewportSize({width:320,height:568});await dock();await save('unified-player-320');
 await p.locator('#library').tap();await dock();same();
 assert.equal(await drive.getByRole('button',{name:'Conectar biblioteca de Drive'}).evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight*.62),true);
 await save('unified-drive-disconnected-synthetic-320');
 await getSheet().evaluate(x=>x.scrollTop=x.scrollHeight);await dock();
 assert.equal(await p.locator('a[href*="/legacy"], [src^="/legacy/"]').count(),0);
 await save('library-shelf-320');
 await p.locator('#decorate').tap();await save('decor-320');
 await p.locator('#character').tap();await save('wardrobe-320');
 await p.locator('#settings').tap();await save('settings-320');
 assert.equal(previewTransfers.length,2);
 assert.deepEqual(external,[]);assert.deepEqual(legacy,[]);assert.deepEqual(pageErrors,[]);
 const result={status:'PASS',screens:['393x852','320x568'],checks:['Single application URL for dock, market, wardrobe, library, reader, audio, child popup','No previous room links; previous web routes 404','Pack catalog, wardrobe and décor remain thematic','Real localhost Chromium PDF extraction, actual original-page canvas, original bytes in IndexedDB and PDF page persisted after reload','Drive connect visible as soon as Biblioteca opens at both viewport widths; explicit catalog; malformed catalog fixture excluded; one-shot PDF imported into same library; shelf compact with contextual actions; real front and rear PDF preview pixels; disconnect preserves local copy','Continuous audio, pause/resume offset and current-page WAV UI with simulated native events'],nativeDrive:'SIMULATED; no actual credentials',physicalSpeechAndWav:'NOT_RUN',external,legacy,pageErrors,iconOffsets:{icon393,icon320},localTransferCount:localTransfers.length,previewTransferCount:previewTransfers.length};
 fs.writeFileSync(path.join(captures,'panels-mobile-qa.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(browser)await browser.close();server.kill();});
