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
   await page.addInitScript(()=>{
     window.calls=[];
     window.BookhavenAndroid={
       availableVoices(){return JSON.stringify([{lang:'es-CL',voiceURI:'fixture-remote',localService:false},{lang:'es-CL',voiceURI:'fixture-local',localService:true}]);},
       speak(text,id,voice,rate){
         calls.push(['speak',text,id,voice,rate]);
         for(const [type,offset] of [['start',0],['range',9]])window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{id,type,offset}}));
       },
       cancel(){calls.push(['cancel']);},
       exportPassageWav(text,voice,title){
         calls.push(['export',text,voice,title]);
         window.dispatchEvent(new CustomEvent('bh-wav-export',{detail:{state:'synthesizing',message:'Synthetic bridge only'}}));
         setTimeout(()=>window.dispatchEvent(new CustomEvent('bh-wav-export',{detail:{state:'saved',message:'Synthetic bridge acceptance; no generated file'}})),100);
       }
     };
   });
   await page.goto(orig+'/prototype/index.html');
   await page.waitForFunction(()=>window.bookhavenQA?.ready);
   await page.locator('#listen').click();
   const player=page.getByRole('region',{name:'Reproductor local'});
   await player.getByRole('button',{name:'Reproducir',exact:true}).click();
   await player.getByText('Narrando esta página…').waitFor();
   await player.getByRole('button',{name:'Pausar',exact:true}).click();
   await player.getByRole('button',{name:'Continuar',exact:true}).click();
   const spoken=await page.evaluate(()=>calls.filter(c=>c[0]==='speak'));
   assert.equal(spoken.length,2);assert.equal(spoken[0][3],'fixture-local');assert.equal(spoken[1][1],spoken[0][1].slice(9));
   await player.getByRole('button',{name:'Detener',exact:true}).click();
   await player.getByText('Reproducción detenida.').waitFor();
   await player.getByRole('button',{name:'Exportar esta página a WAV'}).click();
   await player.getByText('Synthetic bridge acceptance; no generated file').waitFor();
   const exported=await page.evaluate(()=>calls.find(c=>c[0]==='export'));
   assert.deepEqual(exported,['export',spoken[0][1],'fixture-local','El búho de la luna']);
   await player.getByRole('button',{name:'Reproducir',exact:true}).click();
   const complete=()=>page.evaluate(()=>{const id=calls.filter(c=>c[0]==='speak').at(-1)[2];window.dispatchEvent(new CustomEvent('bh-native-tts',{detail:{id,type:'end'}}));});
   await complete();await page.getByText('Página 2 / 2',{exact:true}).waitFor();
   const next=await page.evaluate(()=>calls.filter(c=>c[0]==='speak').at(-1)[1]);
   assert.notEqual(next,spoken[0][1]);assert.equal(next,await page.locator('#sheetBody .paper').textContent());
   await complete();await player.getByText('Fin del libro.',{exact:true}).waitFor();
   assert.equal(errors.length,0,errors.join('\n'));assert.equal(messages.length,0,messages.join('\n'));assert.equal(rejected.length,0,rejected.join('\n'));
   console.log(JSON.stringify({status:'PASS_SYNTHETIC_PAGE_PLAYER_CONTRACT',native_android:'NOT_RUN',controls:['local-only voice','play','pause','resume offset','stop','current-page export bridge','continuous 2 pages','book end'],wav:'synthetic bridge acceptance only; real Android WAV synthesis and save NOT_RUN',requests:fetched.length,externalRequests:rejected,errors,consoleErrors:messages},null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exit(1)});
