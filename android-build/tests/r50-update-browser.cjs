const {chromium}=require('playwright');const portable=require('@sparticuz/chromium').default;const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
(async()=>{
const root=path.resolve(__dirname,'../../prototype'),origin='https://appassets.androidplatform.net',nav='12345678-1234-4567-8123-123456789abc';let browser;
try{browser=await chromium.launch({executablePath:process.env.BOOKHAVEN_LAB_CHROME||await portable.executablePath(),headless:true,args:process.env.BOOKHAVEN_LAB_CHROME?[]:portable.args});const page=await browser.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true});
const errors=[],external=[];page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',route=>{const u=new URL(route.request().url());if(u.origin!==origin){external.push(u.origin);return route.abort();}const url=u.pathname,f=url==='/fixture.html'?path.join(__dirname,'r50-update-fixture.html'):['/private-updates-ui.mjs','/update-port.mjs','/radial-icons.mjs','/style.css'].includes(url)?path.join(root,url.slice(1)):null;if(!f||!fs.existsSync(f))return route.fulfill({status:404});return route.fulfill({contentType:f.endsWith('.mjs')?'text/javascript':f.endsWith('.css')?'text/css':'text/html',body:fs.readFileSync(f)});});
await page.goto(origin+'/fixture.html?updateNav='+nav);
await page.getByRole('button',{name:'Actualizaciones',exact:true}).click();await page.getByRole('button',{name:'Vincular'}).click();await page.getByRole('button',{name:'Actualización disponible'}).click();assert.match(await page.locator('#panel').innerText(),/0.50.1/);
await page.getByRole('button',{name:'Descargar'}).click();assert.equal(await page.locator('progress').getAttribute('value'),'25');await page.getByRole('button',{name:'Cancelar'}).click();
await page.getByRole('button',{name:'Descargar'}).click();await page.evaluate(()=>window.fixtureReady());await page.getByRole('button',{name:'Instalar'}).click();assert.equal(await page.evaluate(()=>window.calls.install),1);assert.equal(await page.getByRole('button',{name:'Actualización disponible'}).count(),0);
assert.deepEqual(await page.evaluate(()=>wireCalls),[['status'],['check',false],['link'],['download'],['cancel'],['download'],['install']]);assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
console.log('PASS: UI link → badge → notes → progress → cancel/retry → verified-ready → install invocation; typed native bridge simulated');
}finally{await browser?.close();}})().catch(e=>{console.error(e);process.exitCode=1});
