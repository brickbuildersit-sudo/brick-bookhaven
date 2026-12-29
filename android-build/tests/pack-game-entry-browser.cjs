// Full game entry point fixture. Only the release-owned module is substituted.
const {chromium}=require('playwright'),portable=require('@sparticuz/chromium').default;
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const origin='https://appassets.androidplatform.net',nav='12345678-1234-abcd-1234-123456789abc',id='original-observatory-game';
function svgAsset(url){
 const scenery=url.includes('backgrounds/')||url.includes('room-clean-candidate');
 const cabinet=url.includes('/cabinet/');
 const w=scenery?1448:cabinet?900:200,h=scenery?1086:cabinet?1300:240;
 const color=url.includes('exterior')?'#442e5c':'#784a38';
 return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect x="0" y="0" width="${w}" height="${h}" fill="${color}"/><circle cx="${w/2}" cy="${h/2}" r="${Math.min(w,h)/5}" fill="#b88375"/></svg>`;
}
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||await portable.executablePath(),args:portable.args});
 try{
  const context=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'}),page=await context.newPage();
  const exceptions=[],external=[];let mode='valid';page.on('pageerror',e=>{exceptions.push(String(e));console.error('PAGE',e.message);});
  await context.addInitScript(({nav})=>{const channel={postMessage(raw){const req=JSON.parse(raw);if(req.nav!==nav)throw Error('Unexpected catalog navigation');throw Error('Unexpected catalog command');}};window.BookhavenSecureDriveCatalog=channel;Object.defineProperty(window,'BookhavenAndroid',{get(){throw Error('Legacy bridge accessed');}});window.fixtureDisconnect=()=>channel.onmessage?.({data:JSON.stringify({nav,sequence:1,event:{state:'disconnected',generation:77,message:'Drive desconectado.'}})});if(!localStorage.getItem('test-seeded')){localStorage.setItem('test-seeded','1');localStorage.setItem('bookhaven-lab-state',JSON.stringify({books:[],motion:false,fire:false,window:true,chair:true,telescope:true,bookIndex:0,page:0}));}},{nav});
  await context.route('**/*',route=>{
   const u=new URL(route.request().url());if(u.origin!==origin){if(!['blob:','data:'].includes(u.protocol))external.push(u.origin);return route.abort();}
   if(u.pathname==='/prototype/pack-release.mjs')return route.fulfill({contentType:'text/javascript',body:mode==='retail'?fs.readFileSync('prototype/pack-release.mjs'):'const LAB_MODE='+JSON.stringify(mode)+';\n'+fs.readFileSync('android-build/tests/pack-release-lab.mjs','utf8')});
   if(u.pathname==='/motion-assets/flow-manifest.json')return route.fulfill({contentType:'application/json',body:JSON.stringify({schema:1,clips:{}})});
   if(u.pathname.startsWith('/assets/')&&/\.(png|webp|svg)$/.test(u.pathname))return route.fulfill({contentType:'image/svg+xml',body:svgAsset(u.pathname)});
   if(u.pathname!=='/prototype/vendor/page-flip/page-flip.mjs'&&!/^\/prototype\/[a-z0-9_-]+\.(mjs|json|html|css)$/.test(u.pathname))return route.fulfill({status:404});
   const f=path.resolve('.'+u.pathname);if(!fs.existsSync(f))return route.fulfill({status:404});
   return route.fulfill({contentType:({'.mjs':'text/javascript','.json':'application/json','.html':'text/html','.css':'text/css'})[path.extname(f)],body:fs.readFileSync(f)});
  });
  page.setDefaultTimeout(12000);const ready=()=>page.waitForFunction(()=>window.bookhavenQA?.ready&&window.bookhavenQA.snapshot().frames>1,{},{timeout:12000});
  const snap=()=>page.evaluate(async()=>{const s=window.bookhavenQA.snapshot(),c=document.querySelector('#scene').getContext('2d');const {roomAudio}=await import('/prototype/sound-runtime.mjs');return {layout:s.roomLayout,wardrobe:s.wardrobeId,config:s.config,layers:s.layers,ambient:{fire:roomAudio.snapshot().state.fire,window:roomAudio.snapshot().state.window},pixel:[...c.getImageData(240,15,1,1).data]};});
  async function market(){await page.locator('#shop').click();await page.locator('#visual-pack-market').waitFor();}
  async function select(pack){await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.locator(`[data-pack-id="${pack}"] .pack-action`).click()]);await ready();}
  await page.goto(origin+'/prototype/index.html?updateNav='+nav);await ready();const before=await snap();assert.equal(before.config.chair,true);assert.equal(before.layout.telescope.height,134);await market();await page.evaluate(()=>{const original=Storage.prototype.setItem;window.restorePackStore=()=>{Storage.prototype.setItem=original};Storage.prototype.setItem=function(k,v){if(k==='bookhaven.visual-packs.v1')throw Error('synthetic quota');return original.call(this,k,v);};});await page.locator(`[data-pack-id="${id}"] .pack-action`).click();await page.getByText('No se pudo activar',{exact:true}).waitFor();assert.equal((await snap()).layout.telescope.height,134);await page.evaluate(()=>window.restorePackStore());await select(id);
  const after=await snap();assert.equal(after.config.chair,false);assert.equal(after.layout.telescope.height,118);assert.equal(after.wardrobe,'casual');assert.notDeepEqual(after.pixel,before.pixel);assert.equal(after.ambient.fire,false);assert.equal(after.ambient.window,true);
  assert.equal(await page.locator('[data-scene-object="chair"]').count(),0);
  const stage=page.locator('#scene'),bounds=await stage.boundingBox();await stage.click({position:{x:405/480*bounds.width,y:236/570*bounds.height}});await page.waitForTimeout(350);await page.locator('[data-context-action="observe"]').click();await page.getByText('Vista del paisaje desde la sala.',{exact:false}).waitFor();assert.match(await page.locator('#sheet img').last().getAttribute('src'),/^blob:/);await page.locator('#room').click();
  await page.locator('#decorate').click();assert.deepEqual(await page.locator('[data-decor-item]').evaluateAll(nodes=>nodes.map(n=>n.dataset.decorItem)),['telescope','wand']);await page.locator('#room').click();
  await page.locator('#character').click();assert.equal(await page.locator('.wardrobe-choice').count(),1);assert.match(await page.locator('.wardrobe-choice img').getAttribute('src'),/^blob:/);await page.locator('#room').click();
  await page.locator('#settings').click();await page.locator('label.setting-row').filter({hasText:'Chimenea'}).locator('input[type=checkbox]').check();await page.waitForFunction(()=>window.bookhavenQA.snapshot().config.fire===true);await page.waitForFunction(()=>JSON.parse(localStorage.getItem('bookhaven-lab-state')).packSettings?.['original-observatory-game']?.fire===true);await page.locator('#room').click();
  await page.reload();await ready();const restored=await snap();assert.equal(restored.config.fire,true);assert.equal(restored.layout.telescope.height,118);assert.equal(restored.wardrobe,'casual');assert.deepEqual(restored.pixel,after.pixel);
  for(const fault of ['corrupt','missing']){mode=fault;await page.reload();await ready();const fallback=await snap();assert.equal(fallback.layout.telescope.height,134);assert.equal(fallback.config.chair,true);assert.equal(fallback.config.fire,false);assert.deepEqual(fallback.pixel,before.pixel);await market();assert.equal(await page.locator(`[data-pack-id="${id}"]`).count(),0);}
  mode='valid';await page.reload();await ready();assert.equal((await snap()).layout.telescope.height,118);await market();await select('bookhaven-wizarding-base');const returned=await snap();assert.equal(returned.layout.telescope.height,134);assert.equal(returned.config.fire,false);assert.deepEqual(returned.pixel,before.pixel);
  mode='retail';await page.reload();await ready();await market();assert.equal(await page.locator(`[data-pack-id="${id}"]`).count(),0);
  // Actual game binding: a confirmed native disconnect clears remote-only caches and keeps exact shelf bytes.
  const disconnected=await page.evaluate(()=>{const shelf=localStorage.getItem('bookhaven-lab-state');localStorage.setItem('bookhaven-library-catalog-r49','[{"id":"synthetic-a","title":"Remote A"}]');localStorage.setItem('bookhaven-library-download-pending-r49','["synthetic-a"]');window.dispatchEvent(new CustomEvent('bh-original-library',{detail:{state:'disconnected',generation:77}}));const legacyIgnored=localStorage.getItem('bookhaven-library-catalog-r49')!==null&&localStorage.getItem('bookhaven-library-download-pending-r49')!==null;window.fixtureDisconnect();return {legacyIgnored,catalog:localStorage.getItem('bookhaven-library-catalog-r49'),pending:localStorage.getItem('bookhaven-library-download-pending-r49'),sameShelf:localStorage.getItem('bookhaven-lab-state')===shelf};});assert.deepEqual(disconnected,{legacyIgnored:true,catalog:null,pending:null,sameShelf:true});console.log('PASS actual game disconnect remote-only cache purge; exact shelf bytes retained');
  assert.deepEqual(exceptions,[]);assert.deepEqual(external,[]);
  console.log('PASS real game bootstrap, market selection, room/anchor/action, wardrobe/decor assets, ambient configuration, isolated settings and quota rollback, cold restore, corrupt/missing fallback, return to default and retail exclusion. Synthetic geometry; audible playback not measured.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
