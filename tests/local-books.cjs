const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../prototype');
const fixtures=path.resolve(__dirname,'fixtures');
let server,browser;
(async()=>{
 server=http.createServer((req,res)=>{
   const u=new URL(req.url,'http://localhost');
   if(u.pathname==='/'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end('<!doctype html><html><body>Book importer test</body></html>');return;}
   let route=decodeURIComponent(u.pathname);
   if(!route.startsWith('/prototype/')){res.writeHead(404);res.end();return;}
   const file=path.resolve(root,route.slice('/prototype/'.length));
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile()){res.writeHead(404);res.end();return;}
   const mime={'.mjs':'text/javascript','.js':'text/javascript','.wasm':'application/wasm','.ttf':'font/ttf','.otf':'font/otf'};
   res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});fs.createReadStream(file).pipe(res);
 });
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 const base='http://127.0.0.1:'+server.address().port+'/';
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await require('@sparticuz/chromium').default.executablePath(),args:['--no-sandbox']});
 const p=await browser.newPage({viewport:{width:360,height:800},deviceScaleFactor:1,isMobile:true,hasTouch:true});
 const requested=[],errors=[],warnings=[];
 p.on('request',r=>requested.push(r.url()));
 p.on('pageerror',e=>errors.push(String(e)));
 p.on('console',m=>{if(m.type()==='warning'||m.type()==='error')warnings.push(m.text())});
 await p.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
 await p.goto(base);
 const importFile=async(name,type)=>{
  const encoded=fs.readFileSync(path.join(fixtures,name)).toString('base64');
  return p.evaluate(async({name,type,encoded})=>{
    const mod=await import('/prototype/local-books.mjs');
    const byte=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
    try{
      const progress=[];
      const result=await mod.readLocalBook(new File([byte],name,{type}),{onProgress:v=>progress.push(v)});
      return {ok:true,result,progress};
    }catch(e){return {ok:false,code:e.code,error:e.message,cause:e.cause?.message}}
  },{name,type,encoded});
 };
 const txt=await importFile('synthetic.txt','text/plain');assert(txt.ok,JSON.stringify(txt));assert.equal(txt.result.title,'synthetic');assert.match(txt.result.content,/café y ñ/);
 const utf=await importFile('utf16.txt','text/plain');assert(utf.ok,JSON.stringify(utf));assert.match(utf.result.content,/canción, niño/);
 const pdf=await importFile('synthetic.pdf','application/pdf');assert(pdf.ok,JSON.stringify(pdf));assert.equal(pdf.result.title,'Libro PDF de prueba');assert.equal(pdf.result.metadata.author,'Bookhaven laboratorio');assert.match(pdf.result.content,/Café y luna\./);assert.match(pdf.result.content,/Segunda línea/);assert.deepEqual(pdf.progress,[{done:1,total:1}]);
 const epub=await importFile('synthetic.epub','application/epub+zip');assert(epub.ok,JSON.stringify(epub));assert.equal(epub.result.title,'Libro EPUB de prueba');assert.equal(epub.result.metadata.author,'Autor sintético');assert(epub.result.content.indexOf('Capítulo inicial')<epub.result.content.indexOf('Capítulo final'));assert.match(epub.result.content,/café cálido/);assert.doesNotMatch(epub.result.content,/NOT_CONTENT|NO_CSS/);
 const binary=await importFile('binary.txt','text/plain');assert.equal(binary.code,'FORMAT',JSON.stringify(binary));
 const password=await importFile('password.pdf','application/pdf');assert.equal(password.code,'PROTECTED',JSON.stringify(password));
 const restricted=await importFile('copy-restricted.pdf','application/pdf');assert.equal(restricted.code,'PROTECTED',JSON.stringify(restricted));
 const noText=await importFile('no-text.pdf','application/pdf');assert.equal(noText.code,'NO_TEXT',JSON.stringify(noText));
 const protectedRes=await importFile('protected.epub','application/epub+zip');assert.equal(protectedRes.code,'PROTECTED',JSON.stringify(protectedRes));
 const remote=await importFile('remote-href.epub','application/epub+zip');assert.equal(remote.code,'EPUB_INVALID',JSON.stringify(remote));
 const huge=await importFile('huge.epub','application/epub+zip');assert(['EPUB_LIMIT','EPUB_INVALID'].includes(huge.code),JSON.stringify(huge));
 const unsafe=await importFile('unsafe-path.epub','application/epub+zip');assert.equal(unsafe.code,'EPUB_INVALID',JSON.stringify(unsafe));
 const oversized=await p.evaluate(async()=>{
  const {readLocalBook}=await import('/prototype/local-books.mjs');
  try {await readLocalBook(new File([new Uint8Array(1_000_001)],'large.txt',{type:'text/plain'}));return null;}
  catch(e){return e.code}
 });
 assert.equal(oversized,'SIZE_LIMIT');
 const cancelled=await p.evaluate(async()=>{
   const {readLocalBook}=await import('/prototype/local-books.mjs');
   const cancel=new AbortController();cancel.abort();
   try {await readLocalBook(new File(['prueba'],'cancel.txt'),{signal:cancel.signal});return null;}catch(e){return e.code;}
 });
 assert.equal(cancelled,'CANCELLED');
 const external=requested.filter(u=>!u.startsWith(base)&&!u.startsWith('data:')&&!u.startsWith('blob:'));
 assert.equal(external.length,0,JSON.stringify(external));
 assert.equal(errors.length,0,errors.join('\n'));
 fs.writeFileSync(path.resolve(__dirname,'../captures/r6-local-books-qa.json'),JSON.stringify({outcome:'PASS local textual books in mobile Chromium; no OCR, no DRM bypass, no visual PDF rendering, no Android install verification',txt,pdf,epub,utf,negatives:{binary,password,restricted,noText,protectedRes,remote,huge,unsafe,oversized,cancelled},requests:requested,external,errors,warnings},null,2));
 console.log('PASS: local TXT UTF-8/16, PDF text+metadata+progress, EPUB spine order+metadata+entities, blocked DRM/remote/path/huge/binary, size limit, cancel, no external requests; '+requested.length+' local requests.');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{if(browser)await browser.close();if(server)server.close();});
