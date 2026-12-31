// Canonical actual game entry point with original geometric SVG fixtures only.
// No private art, audio, documents, credentials or external browser requests.
const {chromium}=require('playwright'),portable=require('@sparticuz/chromium').default;
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const origin='https://bookhaven-g13.invalid';
function asset(url){
 const scenery=url.includes('backgrounds/')||url.includes('room-clean-candidate'),cabinet=url.includes('/cabinet/');
 const w=scenery?1448:cabinet?900:200,h=scenery?1086:cabinet?1300:240;
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#784a38"/></svg>`;
}
(async()=>{const browser=await chromium.launch({headless:true,executablePath:process.env.BOOKHAVEN_LAB_CHROME||await portable.executablePath(),args:process.env.BOOKHAVEN_LAB_CHROME?[]:portable.args});try{
 const errors=[],external=[];
 const ctx=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'}),page=await ctx.newPage();
 page.on('pageerror',e=>errors.push(String(e)));
 await ctx.addInitScript(()=>localStorage.setItem('bookhaven-lab-state',JSON.stringify({motion:false,fire:false,window:false,chair:true,telescope:true})));
 await ctx.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin!==origin){if(!['data:','blob:'].includes(u.protocol))external.push(u.origin);return r.abort();}
  if(u.pathname==='/motion-assets/flow-manifest.json')return r.fulfill({contentType:'application/json',body:'{"schema":1,"clips":{}}'});
  if(u.pathname.startsWith('/assets/')&&/\.(png|webp|svg)$/.test(u.pathname))return r.fulfill({contentType:'image/svg+xml',body:asset(u.pathname)});
  if(!/^\/prototype\/(?:[a-z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(mjs|js|json|html|css)$/.test(u.pathname))return r.fulfill({status:404});
  const f=path.resolve('.'+u.pathname);if(!fs.existsSync(f))return r.fulfill({status:404});
  return r.fulfill({contentType:({'.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.html':'text/html','.css':'text/css'})[path.extname(f)],body:fs.readFileSync(f)});
 });
 await page.goto(origin+'/prototype/index.html');await page.waitForFunction(()=>window.bookhavenQA?.ready&&window.bookhavenQA.snapshot().frames>1,null,{timeout:25000});
 assert.equal(await page.locator('.room-scroll button img:not([alt]), nav button img:not([alt])').count(),0);
 await page.locator('#scene').focus();await page.keyboard.press('Enter');await page.locator('#sceneContextMenu:not([hidden])').waitFor();await page.keyboard.press('Escape');
 assert.equal(await page.evaluate(()=>document.activeElement.id),'scene');
 await page.locator('#settings').focus();await page.keyboard.press('Enter');await page.getByText('Acerca de BookHaven',{exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>document.activeElement.id),'sheet');
 assert.equal(await page.locator('#settings').getAttribute('aria-expanded'),'true');
 await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.id),'close');
 await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>!!document.activeElement.closest('#sheet')),true);
 await page.keyboard.press('Escape');await page.waitForFunction(()=>document.querySelector('#sheet').hidden&&document.activeElement.id==='settings');
 await page.locator('#openbook').focus();await page.keyboard.press('Enter');await page.waitForFunction(()=>!document.querySelector('#sheet').hidden&&['reader','reader-v2'].includes(document.querySelector('#sheet').dataset.panel));
 assert.equal(await page.locator('.app > nav').evaluate(el=>el.inert),true);
 const readerTitle=await page.locator('#sheetTitle').textContent();await page.evaluate(()=>{for(const id of ['library','decorate','character','shop','room'])document.getElementById(id).click();});
 assert.equal(await page.locator('#sheetTitle').textContent(),readerTitle);assert.equal(await page.locator('#sheet').evaluate(el=>el.hidden),false);
 await page.locator('#sheet').focus();await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>!!document.activeElement.closest('#sheet')),true);
 await page.keyboard.press('Escape');await page.waitForFunction(()=>document.querySelector('#sheet').hidden&&!document.querySelector('.app > nav').inert);
 await page.setViewportSize({width:320,height:568});
 const cdp=await ctx.newCDPSession(page);await cdp.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
 await page.evaluate(()=>{window.qaTouch=false;document.addEventListener('pointerup',e=>{if(e.pointerType==='touch')window.qaTouch=true;},{capture:true});});
 async function tap(id){const b=await page.locator(id).boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
 await tap('#settings');await page.getByText('Acerca de BookHaven',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>window.qaTouch),true);
 await tap('#close');await page.waitForFunction(()=>document.querySelector('#sheet').hidden);await cdp.detach();
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 console.log('PASS actual game keyboard panel focus and restoration, labelled icons, canvas actions, and compact real touch open/close; synthetic visual assets.');
 }finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
