const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const root=path.resolve(__dirname,'..'),fixtures=path.resolve(__dirname,'fixtures');
let server,browser;
(async()=>{
 // Standalone local server mirrors the APK asset origin's file MIME handling.
 const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.png':'image/png','.webp':'image/webp','.ttf':'font/ttf','.woff2':'font/woff2','.wasm':'application/wasm','.json':'application/json','.mp4':'video/mp4','.gif':'image/gif'};
 server=http.createServer((req,res)=>{
   const route=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
   const pathname=route==='/'||route==='/prototype/'?'/prototype/index.html':route;
   const allowed=new Set(['prototype','assets','motion-assets']);
   const file=path.resolve(root,'.'+pathname);
   if(!file.startsWith(root+path.sep)||!allowed.has(pathname.split('/')[1])||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
   res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Cache-Control':'no-store'});
   fs.createReadStream(file).pipe(res);
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port+'/';
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await require('@sparticuz/chromium').default.executablePath(),args:['--no-sandbox']});
 const p=await browser.newPage({viewport:{width:412,height:915},deviceScaleFactor:1,hasTouch:true,isMobile:true});
 const urls=[],errors=[],responses=[];
 p.on('request',r=>urls.push(r.url()));
 p.on('pageerror',e=>errors.push(String(e)));
 p.on('response',r=>{if(r.status()>=400)responses.push({status:r.status(),url:r.url()})});
 await p.route('**/*',r=>r.request().url().startsWith(base)||r.request().url().startsWith('data:')||r.request().url().startsWith('blob:')?r.continue():r.abort());
 await p.goto(base+'prototype/');
 await p.waitForFunction(()=>window.bookhavenQA?.ready && window.bookhavenUIQA?.ready);
 const lib=async()=>{await p.locator('#library').tap();await p.getByText('Biblioteca',{exact:true}).first().waitFor({state:'visible'});};
 const input=()=>p.locator('#sheetBody input[type=file]');
 async function upload(name){await input().setInputFiles(path.join(fixtures,name));}
 const article=title=>p.locator('#sheetBody article').filter({has:p.getByRole('heading',{name:title,exact:true})});
 async function read(title,pattern){
   await article(title).getByRole('button',{name:'Leer',exact:true}).tap();
   await p.locator('#sheetBody .paper').waitFor({state:'visible'});
   assert.match(await p.locator('#sheetBody .paper').textContent(),pattern);
   assert.equal(await p.locator('#booktitle').textContent(),title);
   assert.equal(await p.evaluate(()=>window.bookhavenUIQA.snapshot().selectedNav),'library');
   await p.locator('#close').tap();
   await p.waitForFunction(()=>document.querySelector('#sheet').hidden);
 }
 async function importAndRead(file,title,pattern){
   await lib();
   const accept=await input().getAttribute('accept');
   for (const ext of ['.txt','.pdf','.epub'])assert(accept.includes(ext),'input advertises '+ext);
   await upload(file);
   await article(title).waitFor({state:'visible',timeout:30000});
   await read(title,pattern);
 }
 await importAndRead('synthetic.txt','synthetic',/café y ñ/);
 await importAndRead('synthetic.epub','Libro EPUB de prueba',/Capítulo inicial[\s\S]+Capítulo final[\s\S]+café cálido/);
 await importAndRead('synthetic.pdf','Libro PDF de prueba',/Café y luna[\s\S]+Segunda línea/);
 // A rejected protected EPUB must keep the preceding valid state and permit retry.
 await lib();
 const beforeCount=await p.locator('#sheetBody article').count();
 await upload('protected.epub');
 await p.waitForFunction(()=>document.querySelector('#sheetBody')?.textContent.match(/cifrado|DRM|protegido/i));
 assert.equal(await p.locator('#sheetBody article').count(),beforeCount);
 assert.equal(await p.locator('#booktitle').textContent(),'Libro PDF de prueba');
 await p.locator('#close').tap();
 // Full persistence through the game's original localStorage state.
 await p.reload();await p.waitForFunction(()=>window.bookhavenQA?.ready&&window.bookhavenUIQA?.ready);
 assert.equal(await p.locator('#booktitle').textContent(),'Libro PDF de prueba');
 await lib();
 for(const title of ['synthetic','Libro EPUB de prueba','Libro PDF de prueba'])assert.equal(await article(title).count(),1,title+' persisted');
 await read('Libro EPUB de prueba',/Capítulo inicial[\s\S]+Capítulo final/);
 // Audiobook flow reads imported text. Native speech voice actual synthesis
 // cannot be certified by Chromium; just verify controls and correct passage.
 await p.locator('#openbook').tap();
 await p.locator('#sheetBody .paper').waitFor({state:'visible'});
 assert.equal(await p.locator('#sheetTitle').textContent(),'Lectura');
 assert.match(await p.locator('#sheetBody .paper').textContent(),/Capítulo inicial[\s\S]+Capítulo final/);
 assert.equal(await p.getByRole('button',{name:'Escuchar',exact:true}).count(),1);
 assert.equal(await p.getByRole('button',{name:'Detener audio',exact:true}).count(),1);
 await p.waitForFunction(()=>Number(getComputedStyle(document.querySelector('#sheet')).opacity)>=.999);
 await p.screenshot({path:path.join(root,'captures/r6-imported-epub-audiobook.png')});
 await p.locator('#close').tap();
 await p.waitForFunction(()=>document.querySelector('#sheet').hidden);
 const state=await p.evaluate(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')));
 assert.equal(state.books.filter(b=>b.format==='pdf').length,1);
 assert.equal(state.books.filter(b=>b.format==='epub').length,1);
 assert.equal(state.books.filter(b=>b.format==='txt').length,1);
 assert.equal(state.books.find(b=>b.format==='epub').metadata.author,'Autor sintético');
 const external=urls.filter(u=>!u.startsWith(base)&&!u.startsWith('data:')&&!u.startsWith('blob:'));
 assert.equal(external.length,0,external.join('\n'));
 assert.equal(errors.length,0,errors.join('\n'));
 assert.equal(responses.length,0,JSON.stringify(responses));
 const result={outcome:'PASS end-to-end local library TXT/PDF/EPUB import, read, persistent state and audiobook controls; TTS native/physical Android NOT_RUN',titles:state.books.map(b=>b.title),formats:state.books.map(b=>b.format||'demo'),external,errors,responses,requests:urls.length};
 fs.writeFileSync(path.join(root,'captures/r6-local-books-ui-qa.json'),JSON.stringify(result,null,2));
 console.log('PASS UI IMPORT: TXT/PDF/EPUB + persistence + DRM rejection + audiobook text, zero external/errors/failed requests');
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{if(browser)await browser.close();if(server)server.close()});
