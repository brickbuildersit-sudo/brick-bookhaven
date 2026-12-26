// Same real assets and deterministic reduced-motion state, isolated chromium.
const {chromium}=require('playwright'),portable=require('@sparticuz/chromium').default;
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.env.BOOKHAVEN_APK_ASSETS),out=path.resolve(process.env.BOOKHAVEN_EVIDENCE_DIR),origin='https://appassets.androidplatform.net';
const mime={'.html':'text/html','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.json':'application/json','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.ttf':'font/ttf','.woff':'font/woff','.woff2':'font/woff2','.ogg':'audio/ogg','.wasm':'application/wasm'};
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||await portable.executablePath(),headless:true,args:[...portable.args,'--mute-audio']});
 try{
  const page=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true,reducedMotion:'reduce'}),errors=[],external=[];
  page.on('pageerror',err=>errors.push(String(err)));
  await page.addInitScript(()=>localStorage.setItem('bookhaven-lab-state',JSON.stringify({motion:false,fire:false,window:false})));
  await page.route('**/*',async r=>{
   const u=new URL(r.request().url());if(u.origin!==origin){if(!['data:','blob:'].includes(u.protocol))external.push(u.href);return r.abort();}
   const relative=decodeURIComponent(u.pathname.slice(1));if(relative.includes('..')||relative.includes('\\'))return r.fulfill({status:403});
   const f=path.join(root,relative);if(!fs.existsSync(f)||!fs.statSync(f).isFile())return r.fulfill({status:404});
   return r.fulfill({body:fs.readFileSync(f),headers:{'content-type':mime[path.extname(f)]||'application/octet-stream'}});
  });
  await page.goto(origin+'/prototype/index.html');await page.waitForFunction(()=>window.bookhavenQA?.ready===true&&window.bookhavenQA.snapshot().frames>2,null,{timeout:90000});
  const snapshot=await page.evaluate(()=>window.bookhavenQA.snapshot());assert.equal(snapshot.mode,'read');assert.equal(snapshot.cat.state,'rest');assert.equal(snapshot.config.motion,false);
  const capture=async name=>{await page.screenshot({path:path.join(out,name+'.png'),animations:'disabled'});};
  await capture('room');
  await page.locator('#library').tap();await page.waitForFunction(()=>document.querySelector('.physical-shelf')?.dataset.phase==='ready');
  const stage=page.locator('.physical-shelf-stage'),box=await stage.boundingBox();await capture('shelf');
  await page.locator('#close').tap();await page.locator('#character').tap();await capture('wardrobe');await page.locator('#close').tap();
  await page.locator('#settings').tap();await page.getByRole('button',{name:'Acerca de BookHaven'}).waitFor();await capture('settings');
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
  console.log(JSON.stringify({status:'PASS',assetRuntime:root===undefined?'unknown':'real resources',roomLayers:snapshot.layers,shelf:box,errors,external}));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
