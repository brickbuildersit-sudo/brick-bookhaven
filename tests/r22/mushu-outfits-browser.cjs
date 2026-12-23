const fs=require('fs'),path=require('path'),assert=require('node:assert/strict'),{spawn}=require('child_process'),{chromium}=require('playwright');
const root=path.resolve(__dirname,'../..'),port=4439,base='http://127.0.0.1:'+port+'/';
const server=spawn(process.execPath,[path.join(root,'server.cjs'),'--port',String(port)],{stdio:['ignore','pipe','inherit']});let browser;
(async()=>{
 await new Promise((r,j)=>{server.stdout.once('data',r);server.once('exit',j)});
 browser=await chromium.launch({headless:true,executablePath:await require('@sparticuz/chromium').default.executablePath(),args:['--no-sandbox']});
 const p=await browser.newPage({viewport:{width:393,height:852},hasTouch:true,isMobile:true});
 const errors=[],external=[];p.on('pageerror',e=>errors.push(e.message));await p.route('**/*',r=>{if(r.request().url().startsWith(base)||/^(data|blob):/.test(r.request().url()))return r.continue();external.push(r.request().url());return r.abort()});
 await p.goto(base+'prototype/');await p.waitForFunction(()=>window.bookhavenQA?.snapshot().mushuMotion?.ready);
 const findings=[];
 for(const outfit of ['gryffindor-base','ravenclaw','hufflepuff','slytherin','casual']){
  await p.evaluate(id=>localStorage.setItem('bookhaven.wardrobe.v1',id),outfit);await p.reload();
  await p.waitForFunction(id=>window.bookhavenQA?.snapshot().wardrobeId===id&&window.bookhavenQA.snapshot().mushuMotion?.ready&&window.bookhavenQA.snapshot().massielMotion?.ready,outfit);
  const first=await p.evaluate(()=>bookhavenQA.snapshot());const rect=await p.locator('#scene').boundingBox(),point=first.petPoint;
  await p.touchscreen.tap(rect.x+point.x*rect.width/480,rect.y+(point.y-45)*rect.height/570);await p.locator('[data-context-action=pet]').tap();
  await p.waitForFunction(()=>bookhavenQA.snapshot().mushuMotion?.clip==='mushu/pet',{}, {timeout:20000});
  const s=await p.evaluate(()=>bookhavenQA.snapshot());
  assert.equal(s.action?.paired,false);assert.equal(s.mushuMotion.groundAnchor[1],250);assert.equal(s.cat.x,point.x);assert.equal(s.cat.y,point.y);
  assert.equal(s.massielMotion.assetClip,outfit==='casual'?'casual/read':'massiel/read');
  assert(s.missingClips['pair/pet']);assert(s.missingClips['massiel/pet']);
  findings.push({outfit,cat:s.mushuMotion.assetClip,massiel:s.massielMotion.assetClip,paired:s.action.paired,contact:s.mushuMotion.groundAnchor,point});
  await p.screenshot({path:path.join(root,'captures/r22/mushu-pet-'+outfit+'.png')});
 }
 assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
 const result={status:'PASS',findings,errors,external,androidPhysical:'NOT_RUN',hand:'GATED_ALL_FIVE'};
 fs.writeFileSync(path.join(root,'captures/r22/mushu-outfits-browser.json'),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
})().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await browser?.close();server.kill()});
