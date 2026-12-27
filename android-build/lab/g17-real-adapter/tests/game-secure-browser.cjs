/* Actual latest game entry, synthetic native transport and original SVG geometry only. */
const {chromium}=require('playwright'),portable=require('@sparticuz/chromium').default;
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=process.env.GAME_STAGE;
if(!root)throw Error('GAME_STAGE must contain staged assets');
const origin='https://appassets.androidplatform.net',nav='12345678-1234-4234-8234-123456789abc';
function svgAsset(url){
 const scenery=url.includes('backgrounds/')||url.includes('room-clean-candidate'),cabinet=url.includes('/cabinet/');
 const w=scenery?1448:cabinet?900:200,h=scenery?1086:cabinet?1300:240;
 return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect width="100%" height="100%" fill="#784a38"/><circle cx="'+w/2+'" cy="'+h/2+'" r="'+Math.min(w,h)/5+'" fill="#b88375"/></svg>';
}
async function route(context,external){
 await context.route('**/*',r=>{
  const u=new URL(r.request().url());if(u.origin!==origin){if(!['blob:','data:'].includes(u.protocol))external.push(u.origin);return r.abort();}
  if(u.pathname.startsWith('/assets/')&&/\.(png|webp|svg)$/.test(u.pathname))return r.fulfill({contentType:'image/svg+xml',body:svgAsset(u.pathname)});
  const f=path.resolve(root,'assets','.'+u.pathname);
  if(!f.startsWith(path.resolve(root,'assets')+path.sep)||!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404});
  return r.fulfill({contentType:({'.mjs':'text/javascript','.json':'application/json','.html':'text/html','.css':'text/css'})[path.extname(f)]||'application/octet-stream',
    headers:{'content-security-policy':"default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'"},
    body:fs.readFileSync(f)});
 });
}
function mockNative({nav}){
 if(window.top!==window)return;
 // Synthetic voice metadata + state, no actual speech/audio or remote account.
 const voice={name:'synthetic-es',voiceURI:'synthetic-es',lang:'es-CL',localService:true};
 let eventId=0,last=0,active=null,music={track:'herbs',native:true,target:0,phase:'idle',paused:true};
 const status={state:'unlinked',linked:false,installedVersion:'Synthetic',installedCode:1,message:'Acceso privado no vinculado'};
 const requests=[];
 let channel={onmessage:null,postMessage(raw){
  const q=JSON.parse(raw);if(q.nav!==nav||q.id<=last)return;last=q.id;requests.push({op:q.op,args:q.args});
  let value=null,error=null;
  if(q.op==='snapshot')value={readingPositions:'{}',voices:JSON.stringify([voice]),availableVoices:JSON.stringify([voice]),speechReady:true,roomMusicState:JSON.stringify(music),updateStatus:JSON.stringify(status),downloadNetworkState:'wifi',availableDownloadBytes:1000000};
  else if(q.op==='downloadNetworkState')value='wifi';
  else if(q.op==='availableDownloadBytes')value=1000000;
  else if(q.op==='setRoomMusic'){music={track:q.args[0],native:true,target:q.args[1],phase:q.args[2]?'playing':'paused',paused:!q.args[2]};}
  else if(q.op==='updateCheck')setTimeout(()=>emit('bh-private-update',status),1);
  else if(q.op==='speak'){active=q.args[1];const id=active;setTimeout(()=>{if(active===id)emit('bh-native-tts',{type:'start',id});},10);}
  else if(q.op==='silence'){active=q.args[1];const id=active;setTimeout(()=>{if(active===id)emit('bh-native-tts',{type:'end',id});},10);}
  else if(q.op==='cancel'||q.op==='localStop'){active=null;}
  else if(q.op==='endMedia'||q.op==='updateCancel'){}
  else error='LAB_CAPABILITY_DISABLED';
  setTimeout(()=>channel.onmessage?.({data:JSON.stringify({nav,id:q.id,ok:error===null,...(error?{error}:{value})})}),0);
 }};
 function emit(event,detail,token=nav,sequence=++eventId){channel.onmessage?.({data:JSON.stringify({nav:token,event,sequence,detail})});}
 window.BookhavenSecureNative=channel;
 window.__g17Mock={requests,emit};
 if(!localStorage.getItem('test-seeded')){
  localStorage.setItem('test-seeded','1');
  localStorage.setItem('bookhaven-lab-state',JSON.stringify({books:[],motion:false,fire:false,window:true,chair:true,telescope:true,bookIndex:0,page:0}));
 }
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await portable.executablePath(),args:portable.args});
 try{
  const external=[],exceptions=[],context=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'});
  await route(context,external);await context.addInitScript(mockNative,{nav});const page=await context.newPage();
  page.on('pageerror',e=>{exceptions.push(e.message);console.error('PAGE',e.message);});page.setDefaultTimeout(15000);
  await page.goto(origin+'/prototype/index.html?nav='+nav);
  await page.waitForFunction(()=>document.documentElement.dataset.secureGame==='ready'&&window.bookhavenQA?.ready&&window.bookhavenQA.snapshot().frames>1);
  const boot=await page.evaluate(()=>({ops:__g17Mock.requests.slice(0,3).map(r=>r.op),lab:BookhavenSecureGameLab,drive:typeof BookhavenAndroid.connectOriginalLibraryV2,port:typeof BookhavenAndroid.postMessage}));
  assert.deepEqual(boot,{ops:['snapshot','downloadNetworkState','availableDownloadBytes'],lab:true,drive:'undefined',port:'undefined'});
  await page.waitForFunction(()=>__g17Mock.requests.some(r=>r.op==='setRoomMusic')&&__g17Mock.requests.some(r=>r.op==='updateCheck'));
  await page.locator('#settings').click();await page.getByRole('button',{name:'Actualizaciones',exact:true}).click();
  await page.getByText('Acceso privado no vinculado',{exact:true}).waitFor();
  // Denied native action must render a real user-facing error, not fake success.
  await page.getByRole('button',{name:'Vincular',exact:true}).click();
  await page.getByText('Operación no disponible en el laboratorio seguro.',{exact:true}).waitFor();
  // Stale and unknown event cannot overwrite status.
  await page.evaluate(()=>{__g17Mock.emit('bh-private-update',{state:'available',message:'FAKE_STALE'},'wrong-nav');__g17Mock.emit('unknown',{state:'available',message:'FAKE_UNKNOWN'});});
  assert.equal(await page.getByText('FAKE_STALE',{exact:true}).count(),0);
  await page.locator('#room').click();
  await page.locator('#library').click();await page.getByRole('heading',{name:'Biblioteca',exact:true}).waitFor();
  await page.locator('#local-book-input').setInputFiles({name:'G17 Sintetico.txt',mimeType:'text/plain',buffer:Buffer.from('Capítulo sintético\n\nEn la noche, una niña observó el jardín desde la ventana de su casa. Cuando el viento pasó entre las hojas de los árboles, ella recordó que las estrellas también iluminan el camino. La luz de la luna cayó sobre un banco del patio y los pájaros descansaron en las ramas. Esta historia es un texto sintético para la prueba del lector, con palabras en español y sin datos privados.')});
  await page.waitForFunction(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')).books?.some(b=>b.title.includes('G17 Sintetico')));
  await page.getByRole('button',{name:'Buscar en la biblioteca',exact:true}).click();
  await page.getByRole('searchbox',{name:'Buscar un libro',exact:true}).fill('G17 Sintetico');
  const handles=page.getByRole('button',{name:'Abrir librero por los tiradores',exact:true});
  if(await handles.isVisible())await handles.click();
  await page.getByRole('button',{name:'Abrir ficha de G17 Sintetico',exact:true}).click();
  await page.getByRole('button',{name:'Leer',exact:true}).click();
  await page.locator('.rv2').waitFor();
  assert.equal(await page.locator('.rv2').getAttribute('aria-label'),'Lector de G17 Sintetico');
  if(await page.locator('.rv2').getAttribute('data-chrome')==='false')await page.locator('.rv2-text').click({position:{x:150,y:150}});
  await page.locator('.rv2').getByRole('button',{name:'Audiolibro',exact:true}).click();
  await page.getByRole('button',{name:'Reproducir narración',exact:true}).click();
  await page.waitForFunction(()=>__g17Mock.requests.some(r=>r.op==='speak'));
  await page.waitForFunction(()=>document.querySelector('.rv2 button[aria-label="Pausar narración"]')!==null);
  await page.locator('.rv2-text').click({position:{x:150,y:150}});
  await page.getByRole('button',{name:'Pausar narración',exact:true}).click();
  await page.waitForFunction(()=>__g17Mock.requests.filter(r=>r.op==='cancel').length>1);
  assert.deepEqual(exceptions,[]);assert.deepEqual(external,[]);
  await context.close();
  // Missing native channel: actual game modules never imported, UI locked.
  const blocked=await browser.newContext();await route(blocked,external);const denied=await blocked.newPage();
  await denied.goto(origin+'/prototype/index.html?nav='+nav);await denied.waitForFunction(()=>document.documentElement.dataset.secureGame==='blocked');
  assert.equal(await denied.evaluate(()=>!!window.bookhavenQA),false);assert.equal(await denied.locator('main.app').evaluate(n=>n.inert),true);await blocked.close();
  console.log('PASS actual full game entry (mock secure transport), room/music handshake, unlinked update and rejected action, synthetic TXT import, reader TTS start/pause, stale event and missing feature failclosed; no network or audio.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
