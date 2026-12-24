// Synthetic archive fixtures; browser runtime only (not physical Android).
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const origin='https://appassets.androidplatform.net',base=path.resolve(process.argv[2]||'.'),fixtures=path.resolve(process.argv[3]);
const mime={'.html':'text/html','.css':'text/css','.mjs':'application/javascript','.js':'application/javascript','.png':'image/png','.jpg':'image/jpeg','.webp':'image/webp','.json':'application/json','.ttf':'font/ttf','.mp4':'video/mp4','.webm':'video/webm','.wasm':'application/wasm','.svg':'image/svg+xml','.otf':'font/otf','.ogg':'audio/ogg'};
(async()=>{
 const sp=(await import('@sparticuz/chromium')).default,browser=await chromium.launch({executablePath:await sp.executablePath(),args:sp.args,headless:true});
 try{
  const ctx=await browser.newContext({viewport:{width:393,height:852},isMobile:true,hasTouch:true,reducedMotion:'reduce'}),external=[],errors=[];
  await ctx.route('**/*',async r=>{
   const u=new URL(r.request().url());if(u.origin!==origin){if(!['blob:','data:'].includes(u.protocol))external.push(u.origin);return r.abort();}
   let file;const rel=decodeURIComponent(u.pathname.slice(1));if(rel.includes('..'))return r.fulfill({status:404,body:''});
   if(rel==='qa-r49')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>R49 test</title>'});
   if(rel.startsWith('fixture/'))file=path.join(fixtures,path.basename(rel));
   else if(/^(prototype|assets|motion-assets)\//.test(rel))file=path.join(base,rel);
   else return r.fulfill({status:404,body:''});
   try{return r.fulfill({body:await fs.readFile(file),headers:{'Content-Type':mime[path.extname(rel)]||'application/octet-stream','Content-Security-Policy':"default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; worker-src 'self' blob:"}})}catch{return r.fulfill({status:404,body:''})}
  });
  const p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto(origin+'/qa-r49');
  const result=await p.evaluate(async()=>{
    const {importComic,getComic,forgetComic}=await import('/prototype/comic-library.mjs');
    const {readLocalBook}=await import('/prototype/local-books.mjs');
    const {readRarEntries}=await import('/prototype/rar-reader-r49.mjs');
    const version=await new Promise((ok,no)=>{const w=new Worker('/prototype/rar-worker-r49.js');w.onmessage=e=>{w.terminate();if(e.data.error)no(Error(e.data.error));else ok(e.data.lines.join(' '))};w.onerror=no;w.postMessage({mode:'version'});});
    const rar5={};for(const kind of ['compressed','multiple_files_solid','symlink','encrypted_filenames','unicode']){
     const name='test_read_format_rar5_'+kind+'.rar';const raw=new Uint8Array(await (await fetch('/fixture/'+name)).arrayBuffer());
     try{rar5[kind]=[...await readRarEntries(raw,{select:()=>true})].map(([name,b])=>({name,size:b.length}))}catch(e){rar5[kind]={rejected:true,message:e.message}}
    }
    const fixture=async(name,type)=>new File([await (await fetch('/fixture/'+name)).arrayBuffer()],name,{type});
    const book=await importComic(await fixture('synthetic-issue-001.cbz','application/vnd.comicbook+zip'));
    const pages=await getComic(book.comicKey);const names=pages.map(x=>x.name);await forgetComic(book.comicKey);
    let traversalRejected=false;try{await importComic(await fixture('unsafe-path.cbz','application/vnd.comicbook+zip'))}catch{traversalRejected=true}
    const rarBook=await importComic(await fixture('synthetic-nested.cbr','application/vnd.comicbook-rar'));const rarPages=await getComic(rarBook.comicKey);await forgetComic(rarBook.comicKey);
    let spoofRejected=false;try{const raw=await fixture('synthetic-nested.cbr','application/vnd.comicbook+zip');await importComic(new File([raw],'spoof.cbz',{type:raw.type}))}catch{spoofRejected=true}
    const epub=await readLocalBook(await fixture('synthetic.epub','application/epub+zip'));
    const txt=await readLocalBook(await fixture('synthetic.txt','text/plain'));
    return {comic:{format:book.format,title:book.title,series:book.metadata.series,pages:names,cover:book.embeddedCover.size>0},epub:{format:epub.format,content:epub.content},txt:{format:txt.format,content:txt.content},traversalRejected,spoofRejected,version,rar5,rar:{format:rarBook.format,names:rarPages.map(x=>x.name)}};
  });
  assert.deepEqual(result.comic,{format:'cbz',title:'QA issue 1',series:'QA Universe',pages:['pages/1.png','pages/2.png','pages/10.png'],cover:true});
  assert.equal(result.epub.format,'epub');assert.match(result.epub.content,/Texto sintético/);
  assert.equal(result.txt.format,'txt');assert.match(result.txt.content,/Solo texto sintético/);assert.equal(result.traversalRejected,true);
  assert.match(result.version,/libarchive 3\.8\.12/);
  assert.deepEqual(result.rar5.compressed,[{name:'test.bin',size:1200}]);
  assert.deepEqual(result.rar5.multiple_files_solid,Array.from({length:4},(_,i)=>({name:'test'+(i+1)+'.bin',size:4096})));
  for(const k of ['symlink','encrypted_filenames','unicode'])assert.equal(result.rar5[k].rejected,true);
  assert.deepEqual(result.rar,{format:'cbr',names:['pages/page 1.png','pages/page 2.png','pages/page 10.png']});assert.equal(result.spoofRejected,true);assert.deepEqual(external,[]);assert.deepEqual(errors,[]);console.log(JSON.stringify(result));
  await ctx.close();
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
