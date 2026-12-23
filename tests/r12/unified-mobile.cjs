const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const fs=require('node:fs');
const path=require('node:path');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../..'),port=process.env.R12_UI_PORT||'4255';
const base='http://127.0.0.1:'+port+'/';
const server=spawn(process.execPath,[path.join(root,'server.cjs'),'--port',port],{stdio:['ignore','pipe','inherit']});
const captures=path.join(root,'captures/r12'), fixture=path.join(root,'legacy/art/kids/synthetic-demo.pdf');
const token='/__native_drive/'+ 'a'.repeat(32);
let browser;
(async()=>{
 await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',reject);});
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await require('@sparticuz/chromium').default.executablePath(),args:['--no-sandbox','--enable-unsafe-swiftshader']});
 const p=await browser.newPage({viewport:{width:393,height:852},hasTouch:true,isMobile:true});
 p.setDefaultTimeout(10000);
 const external=[],legacy=[],pageErrors=[],localTransfers=[];
 p.on('pageerror',e=>pageErrors.push(e.message));
 await p.route('**/*',async r=>{
  const url=r.request().url();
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
 await drive.getByText(/se conecta desde la aplicación Android/).waitFor();
 await getSheet().getByLabel('Seleccionar archivo de libro').setInputFiles(fixture);
 await p.waitForFunction(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')).books.some(x=>x.format==='pdf'));
 await getSheet().getByRole('heading',{name:'Mis libros'}).waitFor();
 const pdf=await p.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')).books.find(x=>x.format==='pdf'));
 assert.match(pdf.content,/La luna de papel/i);
 await getSheet().locator('article').filter({hasText:pdf.title}).getByRole('button',{name:'Leer',exact:true}).tap();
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
 await getSheet().getByRole('button',{name:'Desplegar / plegar'}).tap();
 await getSheet().locator('img[src$="owl_open.png"]').waitFor();same();await dock();
 await save('unified-cuento-393');
 assert.equal((await p.request.get(base+'legacy/')).status(),404);
 assert.equal((await p.request.get(base+'legacy/mercado')).status(),404);
 await p.addInitScript(tok=>{
  window.synthetic=[];
  const dispatch=(state,rest={})=>window.dispatchEvent(new CustomEvent('bh-original-library',{detail:{state,...rest}}));
  const books=[{id:'cuento-prueba',title:'PDF sintético de Drive',theme:'Sala de la Luna'},{id:'bad/id',title:'No mostrar'}];
  window.BookhavenAndroid={
   connectOriginalLibrary(){synthetic.push('connect');dispatch('connected');dispatch('catalog',{books});},
   refreshOriginalLibrary(){synthetic.push('refresh');dispatch('catalog',{books});},
   disconnectOriginalLibrary(){synthetic.push('disconnect');dispatch('disconnected');},
   importOriginalPdf(id){synthetic.push(['import',id]);dispatch('importing');dispatch('importReady',{id,url:tok,title:'PDF sintético de Drive'});},
   availableVoices(){return JSON.stringify([{lang:'es-CL',voiceURI:'off',localService:true},{lang:'es-CL',voiceURI:'remote',localService:false}]);},
   speak(text,id,voice){synthetic.push(['speak',text,id,voice]);for(const [type,offset] of [['start',0],['range',9]])window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{id,type,offset}}));},
   cancel(){synthetic.push('cancel');},
   exportPassageWav(text,voice,title){synthetic.push(['wav',text,voice,title]);window.dispatchEvent(new CustomEvent('bh-wav-export',{detail:{state:'saved',message:'Guardado simulado'}}));}
  };
 },token);
 await p.reload();await p.waitForFunction(()=>window.bookhavenQA?.ready);
 await p.locator('#library').tap();
 assert.deepEqual(await p.evaluate(()=>synthetic),[],'opening local library must not connect');
 const topCTA=drive.getByRole('button',{name:'Conectar biblioteca de Drive'});
 assert.equal(await topCTA.evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight*.55),true,'Drive action starts in first viewport');
 await save('unified-drive-disconnected-synthetic-393');
 await drive.getByRole('button',{name:'Conectar biblioteca de Drive'}).tap();
 await drive.getByText('PDF sintético de Drive',{exact:true}).waitFor();
 assert.equal(await drive.getByText('No mostrar').count(),0);
 await drive.getByRole('button',{name:'Actualizar catálogo'}).tap();
 await drive.getByRole('button',{name:'Importar PDF',exact:true}).tap();
 await drive.getByRole('button',{name:'Leer copia local'}).waitFor();
 assert.equal(localTransfers.length,1);
 assert.deepEqual(await p.evaluate(()=>synthetic),['connect','refresh',['import','cuento-prueba']]);
 await getSheet().evaluate(x=>x.scrollTop=0);await save('unified-drive-connected-synthetic-393');
 await drive.getByRole('button',{name:'Desconectar Drive'}).tap();
 await drive.getByRole('button',{name:'Conectar biblioteca de Drive'}).waitFor();
 const localDrive=getSheet().locator('article').filter({hasText:'PDF sintético de Drive'});
 await localDrive.getByRole('button',{name:'Leer',exact:true}).tap();
 await p.locator('.paper').getByText(/La luna de papel/i).waitFor();
 assert.equal(localTransfers.length,1);
 await p.locator('#library').tap();
 await getSheet().locator('article').filter({hasText:'El búho de la luna'}).getByRole('button',{name:'Escuchar',exact:true}).tap();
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
 assert.deepEqual(external,[]);assert.deepEqual(legacy,[]);assert.deepEqual(pageErrors,[]);
 const result={status:'PASS',screens:['393x852','320x568'],checks:['Single application URL for dock, market, wardrobe, library, reader, audio, child popup','No previous room links; previous web routes 404','Pack catalog, wardrobe and décor remain thematic','Real localhost Chromium PDF extraction, actual original-page canvas, original bytes in IndexedDB and PDF page persisted after reload','Drive connect visible as soon as Biblioteca opens at both viewport widths; explicit catalog; malformed catalog fixture excluded; one-shot PDF imported into same library; disconnect preserves local copy','Continuous audio, pause/resume offset and current-page WAV UI with simulated native events'],nativeDrive:'SIMULATED; no actual credentials',physicalSpeechAndWav:'NOT_RUN',external,legacy,pageErrors,localTransferCount:localTransfers.length};
 fs.writeFileSync(path.join(captures,'unified-mobile-qa.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify(result));
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(browser)await browser.close();server.kill();});
