// Test exact packaged source tree in Chromium with the same virtual HTTPS
// origin, local-only routes and CSP as native WebView. This is not an Android run.
const { chromium }=require('../node_modules/playwright');
const serverChromium=require('@sparticuz/chromium').default;
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const orig='https://appassets.androidplatform.net';
const base=path.resolve(process.argv[2]||path.join(__dirname,'work/assets'));
const csp="default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'";
const child='legacy/art/kids/papercraft/index.html';
const routes=new Set(['/legacy','/legacy/','/legacy/importar','/legacy/mercado']);
const policy=(rel)=>rel==='legacy/index.html'?csp.replace("frame-src 'none'",'frame-src '+orig+'/'+child):rel===child?csp.replace("script-src 'self' 'wasm-unsafe-eval'","script-src 'self' 'wasm-unsafe-eval' 'sha256-o0lldODuOJJDKeexyuTLYJbdYTaidZhOvbcWEbGmq/o=' 'sha256-oSu0d6ybK6mZO6loi7v5Th4KxAtLoGbl0hu2ySHd2vE='"):csp;
const MIME={'.html':'text/html','.mjs':'application/javascript','.js':'application/javascript','.css':'text/css','.json':'application/json','.webp':'image/webp','.png':'image/png','.svg':'image/svg+xml','.jpg':'image/jpeg','.jpeg':'image/jpeg','.ttf':'font/ttf','.woff':'font/woff','.woff2':'font/woff2','.webm':'video/webm','.mp4':'video/mp4','.gif':'image/gif','.ogg':'audio/ogg','.txt':'text/plain','.pdf':'application/pdf','.wasm':'application/wasm','.bcmap':'application/octet-stream','.pfb':'application/octet-stream','.icc':'application/octet-stream'};
(async()=>{
 const binary=process.env.CHROMIUM_PATH||await serverChromium.executablePath();
 const browser=await chromium.launch({executablePath:binary,args:['--no-sandbox'],headless:true});
 const context=await browser.newContext({viewport:{width:393,height:852},deviceScaleFactor:1,isMobile:true,hasTouch:true,serviceWorkers:'block'});
 const messages=[], errors=[], fetched=[], rejected=[];
 await context.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.origin!==orig){if(!['data:','blob:'].includes(u.protocol))rejected.push(u.href);return route.abort();}
   const reqpath=decodeURIComponent(u.pathname);
   const rel=routes.has(reqpath)?'legacy/index.html':reqpath==='/'||reqpath==='/prototype/'?'prototype/index.html':reqpath.slice(1);
   if(!(/^(assets|prototype|motion-assets|flow-assets|flow-animations)\//.test(rel)||/^legacy\/(?:assets\/|art\/|index\.html$|room-skin\.css$)/.test(rel))||rel.includes('..')||rel.includes('\\')){fetched.push({path:rel,status:403});return route.fulfill({status:403,body:'Forbidden'});}
   const p=path.join(base,rel),mime=MIME[path.extname(p)]||'application/octet-stream';
   try{const body=await fs.readFile(p);fetched.push({path:rel,status:200});return route.fulfill({status:200,body,headers:{'content-type':mime,'content-security-policy':policy(rel),'x-content-type-options':'nosniff','cache-control':'no-store','access-control-allow-origin':rel.startsWith('legacy/art/kids/papercraft/')&&rel.endsWith('.mjs')?'*':orig}});}
   catch{fetched.push({path:rel,status:404});return route.fulfill({status:404,body:'Not Found'});}
 });
 const page=await context.newPage();
 page.on('pageerror',e=>errors.push(String(e)));
 page.on('console',m=>{if(m.type()==='error')messages.push(m.text());});
 try{
   // Explicitly a synthetic bridge contract fixture: JS exercises API calls and transport
   // events; no Android MediaSession, SQLite or actual synthesizer is emulated as proof.
   await page.addInitScript(()=>{
      const rows=JSON.parse(localStorage.getItem('r10.synthetic.native.positions')||'{}');
      window.__nativeQA=[];
      let current=null;
      window.BookhavenAndroid={
         availableVoices:()=>JSON.stringify([{voiceURI:'qa-local-es',name:'QA Local',lang:'es-CL',localService:true}]),
         speak:(text,id,voice,rate)=>{current={text,id,voice,rate};window.__nativeQA.push({kind:'speak',...current});window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{id,type:'start'}}));},
         silence:(ms,id)=>{window.__nativeQA.push({kind:'silence',id,ms});setTimeout(()=>window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{id,type:'end'}})),0);},
         mediaState:(...args)=>window.__nativeQA.push({kind:'mediaState',args}),
         saveReadingPosition:(book,page,block,narrating,updatedAt,structureVersion)=>{rows[book]={page,block,narrating,updatedAt,structureVersion};localStorage.setItem('r10.synthetic.native.positions',JSON.stringify(rows));window.__nativeQA.push({kind:'position',book,...rows[book]});return true;},
         readingPositions:()=>JSON.stringify(rows),
         forgetReadingPosition:book=>{delete rows[book];localStorage.setItem('r10.synthetic.native.positions',JSON.stringify(rows));},
         cancel:()=>window.__nativeQA.push({kind:'cancel'}),
         endMedia:()=>window.__nativeQA.push({kind:'endMedia'})
      };
      window.__emitTransport=command=>window.dispatchEvent(new CustomEvent('bh-media-control',{detail:command}));
      window.__endUtterance=()=>current&&window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{id:current.id,type:'end'}}));
   });
   await page.goto(orig+'/legacy/?vista=audio');
   const play=page.getByRole('button',{name:'Escuchar',exact:true}).first();
   await play.waitFor();
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('button[aria-label="Escuchar"]')).some(b=>!b.disabled));
   await play.click();
   await page.waitForFunction(()=>window.__nativeQA.some(c=>c.kind==='speak')&&window.__nativeQA.some(c=>c.kind==='mediaState'&&c.args[6]===true));
   const first=await page.evaluate(()=>window.__nativeQA.find(c=>c.kind==='speak'));
   assert.equal(first.voice,'qa-local-es');assert.match(first.id,/^bh-\d+$/);
   const startCount=await page.evaluate(()=>window.__nativeQA.filter(c=>c.kind==='speak').length);
   await page.evaluate(()=>window.__emitTransport('pause'));
   await page.waitForFunction(()=>window.__nativeQA.some(c=>c.kind==='mediaState'&&c.args[6]===false)&&window.__nativeQA.some(c=>c.kind==='cancel'));
   await page.evaluate(()=>window.__emitTransport('play'));
   await page.waitForFunction(n=>window.__nativeQA.filter(c=>c.kind==='speak').length>n,startCount);
   const resumed=await page.evaluate(()=>window.__nativeQA.filter(c=>c.kind==='speak').at(-1));
   assert.equal(resumed.text,first.text,'Resume starts at current paragraph');
   await page.evaluate(()=>window.__emitTransport('next'));
   await page.waitForFunction(n=>window.__nativeQA.filter(c=>c.kind==='speak').length>n,startCount+1);
   const advanced=await page.evaluate(()=>window.__nativeQA.filter(c=>c.kind==='speak').at(-1));
   assert.notEqual(advanced.text,first.text,'Next paragraph');
   await page.evaluate(()=>window.__emitTransport('stop'));
   await page.waitForFunction(()=>window.__nativeQA.some(c=>c.kind==='endMedia')&&Object.keys(JSON.parse(localStorage.getItem('r10.synthetic.native.positions')||'{}')).length>0);
   const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('r10.synthetic.native.positions')||'{}'));
   assert.ok(Object.values(saved).some(r=>r.block>0||r.page>0),'Advanced position persisted');
   await page.reload();
   await page.waitForFunction(()=>window.BookhavenAndroid&&Object.keys(JSON.parse(window.BookhavenAndroid.readingPositions())).length>0);
   assert.deepEqual(await page.evaluate(()=>JSON.parse(window.BookhavenAndroid.readingPositions())),saved);
   assert.equal(errors.length,0,errors.join('\n'));assert.equal(messages.length,0,messages.join('\n'));assert.equal(rejected.length,0,rejected.join('\n'));
   console.log(JSON.stringify({status:'PASS_SYNTHETIC_NATIVE_PLAYER_CONTRACT',native_android:'NOT_RUN',controls:['play','pause','resume same paragraph','next paragraph','stop'],sqlite:'synthetic persisted bridge fixture only; native implementation compiled but runtime not exercised',requests:fetched.length,externalRequests:rejected,errors,consoleErrors:messages},null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
