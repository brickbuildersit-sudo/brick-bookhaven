/** Same synthetic room assets/actual app entry, baseline vs candidate browser accessibility. */
const {chromium}=require('playwright'),fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const origin='https://bookhaven-g13.invalid';
const [baseline,candidate,out]=process.argv.slice(2).map(x=>path.resolve(x));
const chrome=process.env.BOOKHAVEN_LAB_CHROME;assert(baseline!==candidate&&out,'Explicit inputs required');
const asset=url=>{const scenery=url.includes('backgrounds/')||url.includes('room-clean-candidate'),cabinet=url.includes('/cabinet/');
 const w=scenery?1448:cabinet?900:200,h=scenery?1086:cabinet?1300:240;return '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'"><rect width="'+w+'" height="'+h+'" fill="#784a38"/></svg>';};
const sha=x=>crypto.createHash('sha256').update(x).digest('hex');
async function routeGame(ctx,root,external){
 await ctx.route('**/*',async r=>{const u=new URL(r.request().url());if(u.origin!==origin){if(!['data:','blob:'].includes(u.protocol))external.push(u.origin);return r.abort();}
  if(u.pathname==='/motion-assets/flow-manifest.json')return r.fulfill({contentType:'application/json',body:'{"schema":1,"clips":{}}'});
  if(u.pathname==='/assets/r24/asset-manifest.json')return r.fulfill({contentType:'application/json',body:JSON.stringify({schema:1,cabinet:{width:904,height:1482,carcass:'assets/cabinet/synthetic-carcass.png',doorLeft:{file:'assets/cabinet/synthetic-left.png',closedRect:[60,180,392,960],pivotInDoorNormalized:[0,.5],swingDeg:-105},doorRight:{file:'assets/cabinet/synthetic-right.png',closedRect:[452,180,392,960],pivotInDoorNormalized:[0,.5],swingDeg:105},shelfOpenings:[200,520,840].map(y=>({x:80,y,width:744,height:300}))}})});
  if(u.pathname.startsWith('/assets/')&&/\.(png|webp|svg)$/.test(u.pathname))return r.fulfill({contentType:'image/svg+xml',body:asset(u.pathname)});
  if(!/^\/prototype\/(?:[a-z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(mjs|js|json|html|css)$/.test(u.pathname))return r.fulfill({status:404});
  const f=path.resolve(root,'.'+u.pathname);try{return r.fulfill({contentType:({'.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.html':'text/html','.css':'text/css'})[path.extname(f)],body:await fs.readFile(f)});}catch{return r.fulfill({status:404});}
 });
}
async function shot(page,name){const bytes=await page.screenshot({path:path.join(out,name+'.png'),animations:'disabled'});return sha(bytes);}
async function geometry(page,selector){return page.evaluate(selector=>{
 const vp={width:innerWidth,height:innerHeight},buttons=[...document.querySelectorAll(selector)].filter(n=>!n.disabled&&n.getClientRects().length);
 const rows=buttons.map(n=>{const r=n.getBoundingClientRect(),name=n.getAttribute('aria-label')||n.textContent.trim(),x=r.x+r.width/2,y=r.y+r.height/2,inside=r.left>=-1&&r.top>=-1&&r.right<=vp.width+1&&r.bottom<=vp.height+1,hit=inside&&n.contains(document.elementFromPoint(x,y));return {id:n.id||name.slice(0,80),name:!!name,x:+r.x.toFixed(1),y:+r.y.toFixed(1),width:+r.width.toFixed(1),height:+r.height.toFixed(1),inside,hit};});
 return {viewport:vp,documentWidth:document.documentElement.scrollWidth,appWidth:document.querySelector('.app').clientWidth,appScrollWidth:document.querySelector('.app').scrollWidth,rows};
 },selector);}
async function keyboardSettings(page){
 await page.locator('#settings').focus();await page.keyboard.press('Enter');await page.locator('#sheet:not([hidden])').waitFor({timeout:10000});
 const openedFocus=await page.evaluate(()=>document.activeElement.id||document.activeElement.tagName),tabs=[];
 for(let i=0;i<12;i++){await page.keyboard.press('Tab');tabs.push(await page.evaluate(()=>({inside:!!document.activeElement.closest('#sheet'),id:document.activeElement.id||document.activeElement.tagName})));}
 await page.keyboard.press('Escape');await page.waitForTimeout(200);
 const closed=await page.locator('#sheet').isHidden(),restored=await page.evaluate(()=>document.activeElement.id==='settings');
 if(!closed)await page.locator('#close').click({timeout:5000});
 return {openedFocus,tabs,closed,restored};
}
async function tabTo(page,target,direction='Tab'){
 for(let i=0;i<20;i++){
  if(await target.evaluate(n=>n===document.activeElement))return i;
  assert(await page.evaluate(()=>!!document.activeElement.closest('.rv2')),'Unexpected focus escape during actual reader keyboard traversal');
  await page.keyboard.press(direction);
 }
 throw Error('Keyboard cannot reach reader control');
}
async function reader(page,name){
 const b=page.locator('#openbook');await b.focus();await page.keyboard.press('Enter');await page.locator('.rv2').waitFor({timeout:12000});await page.locator('.rv2-text').waitFor();await page.locator('.rv2-text .rv2-block').first().waitFor({state:'visible',timeout:10000});
 const font=()=>page.locator('.rv2-text').evaluate(n=>({font:parseFloat(getComputedStyle(n).fontSize),width:n.clientWidth,scrollWidth:n.scrollWidth,height:n.clientHeight,visibleBlocks:[...n.querySelectorAll('.rv2-block')].filter(x=>x.getClientRects().length&&x.getBoundingClientRect().height>0).length}));
 const before=await font(),beforeShot=await shot(page,name+'-reader-default');
 const keyboardTrail=[];let keyboardReveal=false;
 for(let i=0;i<7;i++){
  const active=await page.evaluate(()=>({text:document.activeElement.classList.contains('rv2-text'),inside:!!document.activeElement.closest('.rv2'),role:document.activeElement.getAttribute('aria-label')||document.activeElement.id||document.activeElement.tagName}));
  keyboardTrail.push(active);
  if(active.text){await page.keyboard.press('Enter');keyboardReveal=(await page.locator('.rv2').getAttribute('data-chrome'))==='true';break;}
  await page.keyboard.press('Tab');
 }
 const textBox=await page.locator('.rv2-text').boundingBox();
 if(await page.locator('.rv2').getAttribute('data-chrome')==='false')await page.mouse.click(textBox.x+textBox.width/2,textBox.y+textBox.height*.85);
 const settings=page.getByRole('button',{name:'Ajustes de lectura',exact:true});await settings.waitFor({state:'visible',timeout:5000});
 const keyboardSteps={};if(keyboardReveal)keyboardSteps.settings=await tabTo(page,settings);else await settings.focus({timeout:5000});await page.keyboard.press('Enter');
 const range=page.getByRole('slider',{name:'Tamaño de letra',exact:true});await range.waitFor({timeout:8000});
 if(keyboardReveal)keyboardSteps.font=await tabTo(page,range);else await range.focus();await page.keyboard.press('End');await page.waitForTimeout(300);
 const rangeAssociation=await range.evaluate(n=>({explicit:n.labels?.length===1&&n.labels[0].htmlFor===n.id&&!!n.id,duplicateAria:n.hasAttribute('aria-label')}));
 const max=Number(await range.inputValue()),paneFocus=await range.evaluate(n=>document.activeElement===n);
 if(keyboardReveal)keyboardSteps.returnToSettings=await tabTo(page,settings,'Shift+Tab');else await settings.focus({timeout:5000});await page.keyboard.press('Enter');await page.waitForTimeout(300);
 const after=await font(),afterShot=await shot(page,name+'-reader-large');
 const chrome=await geometry(page,'.rv2-top button,.rv2-bottom button');
 let arrowRoundTrip=null;
 if(keyboardReveal){
  const body=page.locator('.rv2-text');keyboardSteps.text=await tabTo(page,body);
  const previous=await body.textContent();await page.keyboard.press('ArrowRight');
  await page.waitForFunction(old=>document.querySelector('.rv2-text').textContent!==old,previous,{timeout:10000});
  await page.keyboard.press('ArrowLeft');await page.waitForFunction(old=>document.querySelector('.rv2-text').textContent===old,previous,{timeout:10000});
  arrowRoundTrip=true;
 }
 const close=page.getByRole('button',{name:'Cerrar libro',exact:true});if(keyboardReveal)keyboardSteps.close=await tabTo(page,close,'Shift+Tab');else await close.focus();await page.keyboard.press('Enter');
 const closed=await page.locator('.rv2').isHidden(),closeRestored=await page.evaluate(()=>document.activeElement.id==='openbook');
 return {before,after,max,paneFocus,rangeAssociation,closed,beforeShot,afterShot,chrome,keyboardReveal,keyboardTrail,keyboardSteps,arrowRoundTrip,closeRestored};
}
async function profile(browser,root,arm,width,height,kind){
 const name=arm+'-'+kind,external=[],errors=[];
 const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'reduce',serviceWorkers:'block'}),page=await ctx.newPage();
 try{
  page.on('pageerror',e=>errors.push(e.message));await ctx.addInitScript(()=>localStorage.setItem('bookhaven-lab-state',JSON.stringify({motion:false,fire:false,window:false,chair:true,telescope:true})));
  await routeGame(ctx,root,external);await page.goto(origin+'/prototype/index.html');await page.waitForFunction(()=>window.bookhavenQA?.ready&&window.bookhavenQA.snapshot().frames>1,null,{timeout:25000});
  const roomShot=await shot(page,name+'-room'),room=await geometry(page,'#settings,nav button');
  const settings=await keyboardSettings(page).catch(e=>({failure:e.message.slice(0,300)}));const readerResult=await reader(page,name).catch(e=>({failure:e.message.slice(0,300)}));
  return {arm,kind,width,height,roomShot,room,settings,reader:readerResult,errors,external};
 }catch(error){return {arm,kind,width,height,failure:error.message.slice(0,300),errors,external};}
 finally{await ctx.close();}
}
(async()=>{await fs.mkdir(out,{recursive:false});const portable=chrome?null:require('@sparticuz/chromium').default;const browser=await chromium.launch({headless:true,executablePath:chrome||await portable.executablePath(),args:chrome?[]:portable.args});const results=[];
 try{for(const [arm,root] of (process.argv.includes('--candidate-only')?[['candidate',candidate]]:[['baseline',baseline],['candidate',candidate]]))for(const [kind,w,h] of [['portrait',393,852],['landscape',852,393],['compact',320,568],['reflow200',196,426]]){
  const row=await profile(browser,root,arm,w,h,kind);results.push(row);console.log(JSON.stringify(row));}
 }finally{await browser.close();}
 await fs.writeFile(path.join(out,'report.json'),JSON.stringify(results,null,2));
 for(const row of results.filter(r=>r.arm==='candidate')){
  assert(!row.failure&&!row.settings?.failure&&!row.reader?.failure,'Responsive reader failed: '+row.kind);
  assert.deepEqual(row.errors,[]);assert.deepEqual(row.external,[]);
  assert(row.room.rows.every(r=>r.name&&r.inside&&r.hit),'Room control accessibility: '+row.kind);
  assert(row.settings.openedFocus==='sheet'&&row.settings.tabs.every(t=>t.inside)&&row.settings.closed&&row.settings.restored,'Settings focus: '+row.kind);
  assert(row.reader.keyboardReveal&&row.reader.arrowRoundTrip&&row.reader.closeRestored&&row.reader.closed&&row.reader.paneFocus,'Reader keyboard: '+row.kind);
  assert(row.reader.after.font===30&&row.reader.after.width===row.reader.after.scrollWidth&&row.reader.after.visibleBlocks>0,'Reader font: '+row.kind);
  assert(row.reader.chrome.rows.every(r=>r.name&&r.inside&&r.hit&&r.width>=48&&r.height>=48),'Reader control geometry: '+row.kind);
  assert(row.room.rows.filter(r=>r.id==='settings').every(r=>r.width>=48&&r.height>=48),'Room settings touch size: '+row.kind);
  assert(row.reader.rangeAssociation.explicit&&!row.reader.rangeAssociation.duplicateAria,'Explicit accessible slider label: '+row.kind);
  for(const rows of [row.room.rows,row.reader.chrome.rows])for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){const a=rows[i],b=rows[j];assert(!(Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x)>0.2&&Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y)>0.2),'Overlapping controls: '+row.kind+' '+a.id+' / '+b.id);}
 }
 console.log('Recorded actual browser outcomes; reflow200 is half-size CSS viewport proxy, not Android font scale, no gate claim');
})().catch(e=>{console.error(e);process.exitCode=1});