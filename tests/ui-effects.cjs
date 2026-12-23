const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = 'http://127.0.0.1:' + (process.env.UI_TEST_PORT || '8782') + '/';
(async()=>{
  const browser=await chromium.launch({
    executablePath:process.env.CHROMIUM_PATH||await require('@sparticuz/chromium').default.executablePath(),
    headless:true,args:['--no-sandbox']
  });
  const errors=[],requests=[];
  const ctx=await browser.newContext({viewport:{width:412,height:915},deviceScaleFactor:1,hasTouch:true,isMobile:true});
  const p=await ctx.newPage();
  p.on('pageerror',e=>errors.push(String(e)));
  p.on('request',r=>requests.push(r.url()));
  await p.goto(base+'prototype/');
  await p.waitForFunction(()=>window.bookhavenQA?.ready && window.bookhavenUIQA?.ready);
  const s=()=>p.evaluate(()=>window.bookhavenUIQA.snapshot());
  const query=(sel,attr)=>p.locator(sel).getAttribute(attr);
  assert.equal((await s()).selectedNav,'room');
  assert.equal(await query('#room','aria-current'),'page');
  assert.equal(await p.locator('#mushu').evaluate(e=>getComputedStyle(e).position),'absolute');
  assert((await s()).allControls);
  await p.locator('#library').dispatchEvent('pointerdown');
  assert.equal(await query('#library','data-bh-pressed'),'true');
  await p.locator('#library').dispatchEvent('pointercancel');
  assert.equal(await query('#library','data-bh-pressed'),null);

  await p.locator('#library').tap();
  await p.waitForFunction(()=>window.bookhavenUIQA.snapshot().selectedNav==='library');
  assert.equal(await query('#room','aria-current'),null);
  assert.equal(await query('#library','aria-current'),'page');
  assert.match(await p.locator('#library').evaluate(e=>getComputedStyle(e,'::before').animationName),/^bh-confirm-[ab]$/);
  assert((await s()).allControls,'all dynamic controls registered');
  await p.screenshot({path:'captures/r6-ui-library-selected.png'});
  await p.locator('#sheetBody button').filter({hasText:'Leer'}).first().tap();
  assert.equal((await s()).selectedNav,'library','reader preserves owner');
  await p.screenshot({path:'captures/r6-ui-reader.png'});
  await p.getByText('Siguiente ›',{exact:true}).tap();
  await p.waitForFunction(()=>document.querySelector('.paper')?.dataset.bhPageTurn==='next');
  await p.waitForFunction(()=>!document.querySelector('.paper')?.dataset.bhPageTurn);
  await p.getByText('‹ Anterior',{exact:true}).tap();
  await p.waitForFunction(()=>document.querySelector('.paper')?.dataset.bhPageTurn==='prev');
  await p.locator('#close').tap();
  await p.waitForFunction(()=>window.bookhavenUIQA.snapshot().selectedNav==='room');

  await p.locator('#decorate').tap();
  assert.equal((await s()).selectedNav,'decorate');
  const toggle=p.getByText('Telescopio · Visible',{exact:true});
  assert.equal(await toggle.getAttribute('aria-pressed'),'true');
  await toggle.tap();
  await p.waitForFunction(()=>Array.from(document.querySelectorAll('.tile')).some(x=>x.textContent.includes('Telescopio · Oculto')&&x.getAttribute('aria-pressed')==='false'));
  assert((await s()).allControls);
  await p.getByText('Cerrar y aplicar',{exact:true}).tap();
  await p.waitForFunction(()=>window.bookhavenUIQA.snapshot().selectedNav==='room');

  // Scene feedback persists during action; it is not a looping CSS animation.
  await p.locator('#tea').tap();
  await p.waitForFunction(()=>document.querySelector('#tea').dataset.bhSelected==='true');
  assert.equal(await query('#tea','aria-busy'),'true');
  await p.waitForFunction(()=>!document.querySelector('#tea').dataset.bhFlash);
  assert.equal(await query('#tea','data-bh-selected'),'true');
  await p.screenshot({path:'captures/r6-ui-quick-selected.png'});
  const idleAnim=await p.locator('#pet').evaluate(e=>getComputedStyle(e,'::before').animationName);
  assert.equal(idleAnim,'none','unselected control does not animate');
  await p.waitForFunction(()=>!document.querySelector('#tea').dataset.bhSelected,{},{timeout:16000});
  assert.equal(await query('#tea','aria-busy'),null);

  // Closing settings restores room navigation.
  await p.locator('#settings').tap();
  assert.equal(await query('#settings','aria-expanded'),'true');
  await p.locator('#close').tap();
  await p.waitForFunction(()=>document.querySelector('#settings').getAttribute('aria-expanded')==='false');
  assert.equal((await s()).selectedNav,'room');
  assert((await s()).allControls);
  assert.equal((await s()).pressed,0);
  await p.waitForFunction(()=>!document.querySelector('[data-bh-flash]'));
  await p.screenshot({path:'captures/r6-ui-room.png'});

  // Reduced motion: same functional behavior but no visual movement.
  const reduced=await browser.newPage({viewport:{width:360,height:800},deviceScaleFactor:1,reducedMotion:'reduce',hasTouch:true,isMobile:true});
  reduced.on('pageerror',e=>errors.push(String(e)));
  reduced.on('request',r=>requests.push(r.url()));
  await reduced.goto(base+'prototype/');
  await reduced.waitForFunction(()=>window.bookhavenQA?.ready && window.bookhavenUIQA?.ready);
  await reduced.locator('#library').tap();
  const quiet=await reduced.evaluate(()=>({
    s:window.bookhavenUIQA.snapshot(),
    buttonAnimation:getComputedStyle(document.querySelector('#library'),'::before').animationName,
    sheetAnimation:getComputedStyle(document.querySelector('#sheet')).animationName,
    overflow:document.documentElement.scrollWidth>window.innerWidth
  }));
  assert.equal(quiet.s.reducedMotion,true);
  assert.equal(quiet.s.selectedNav,'library');
  assert.equal(quiet.s.flashing,0);
  assert.equal(quiet.buttonAnimation,'none');
  assert.equal(quiet.sheetAnimation,'none');
  assert.equal(quiet.overflow,false);
  assert.equal(errors.length,0,errors.join('\n'));
  assert.equal(requests.filter(u=>!u.startsWith(base) && !u.startsWith('data:')).length,0);
  fs.writeFileSync('captures/r6-ui-effects-qa.json',JSON.stringify({
    outcome:'PASS browser UI interaction state; no APK or art quality claim',
    actions:['library navigation','reader owner','page turn next/prev','close returns room','dynamic decoration state','quick action state','settings panel','reduced motion'],
    errors, requests:requests.length, external:0,reduced:quiet
  },null,2));
  console.log('PASS UI: all controls decorated, selected nav, reader page movement, dynamic state, persistent action glow, reduced motion, no external requests');
  await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
