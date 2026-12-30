// Actual reader modules, synthetic documents and synthetic native speech callbacks.
// Browser AX tree and real keyboard/touch; NOT Android or spoken TalkBack proof.
const {chromium}=require('playwright');
const portable=require('@sparticuz/chromium').default;
const {readFileSync,writeFileSync,mkdirSync}=require('node:fs'),{resolve}=require('node:path'),{execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto'),assert=require('node:assert/strict');
const BASE='ec22822d068ec23dd6d4c836edbecc379b384910',PRIOR='7d28457e17d849a4f5a35079f126320a21738e89';
const origin='https://appassets.androidplatform.net',label='Mantener controles de lectura visibles';
const hash=buf=>createHash('sha256').update(buf).digest('hex');
const baseline=process.argv.includes('--baseline'),evidence=process.env.BH_G13_EVIDENCE;
if(evidence)mkdirSync(evidence,{recursive:true});
const snapshot=async(page,tag)=>{const png=await page.screenshot();if(evidence)writeFileSync(resolve(evidence,tag+'.png'),png);return png;};
const report={baseline:baseline?BASE:'NOT_RUN',scope:'actual Chromium DOM/AX and keyboard/touch only',profiles:[]};
(async()=>{
 const browser=await chromium.launch({executablePath:await portable.executablePath(),args:portable.args});
 try{
  async function setup(viewport,arm='candidate'){
   const context=await browser.newContext({viewport,hasTouch:true,reducedMotion:'reduce'});
   const page=await context.newPage(),errors=[],external=[],revision=arm==='baseline'?BASE:arm==='prior'?PRIOR:null;
   page.g13FixtureArm=arm;
   page.on('pageerror',e=>errors.push(String(e)));
   await page.route('**/*',async r=>{
    const u=new URL(r.request().url());if(u.origin!==origin){external.push(u.origin);return r.abort();}
    if(u.pathname==='/prototype/index.html'){
     const index=revision?execFileSync('git',['show',revision+':prototype/index.html'],{encoding:'utf8'}):readFileSync('prototype/index.html','utf8');
     return r.fulfill({contentType:'text/html',body:index.replace('<script type="module" src="game.mjs"></script>','')});
    }
    if(u.pathname.startsWith('/assets/')||u.pathname.endsWith('.ttf'))return r.fulfill({status:404});
    if(!/^\/prototype\/(?:[a-z0-9-]+\/)*[a-z0-9-]+\.(?:css|mjs)$/.test(u.pathname))return r.abort();
    const file=u.pathname.slice(1),body=revision?execFileSync('git',['show',revision+':'+file]):readFileSync(resolve(file));
    return r.fulfill({contentType:file.endsWith('.css')?'text/css':'text/javascript',body});
   });
   await page.goto(origin+'/prototype/index.html?updateNav=12345678-1234-abcd-1234-123456789abc');await page.waitForFunction(()=>window.bookhavenUIQA?.ready);
   return {context,page,errors,external};
  }
  async function textFixture(page,size=19,english=false){
   await page.evaluate(async ({size,english,typed})=>{
    localStorage.setItem('bookhaven.reader.options.v2',JSON.stringify({size,motion:false,audioEnchanted:false}));
    const {mountReaderV2}=await import('/prototype/reader-v2.mjs'),{documentFromBlocks,documentFromText}=await import('/prototype/reader-document.mjs');
    const doc=english?documentFromText('G12 synthetic reading fixture\n\n'+'The original synthetic book has three short paragraphs. The library keeps the pages in order and the reader can change the display. This test passage contains only ordinary invented English text.\n\n'.repeat(5)):documentFromBlocks(Array.from({length:30},(_,i)=>({kind:i===0?'heading':'paragraph',text:'Párrafo '+i+'. El bosque guarda silencio. Una luz ilumina el camino.'})));
    doc.language=english?'en':'es';window.jobs=[];window.stops=0;
    if(typed){
     // Use the same strict synthetic typed reader-channel contract as the
     // actual R2 reader-session witness. No legacy bridge on the candidate.
     const nav='12345678-1234-abcd-1234-123456789abc';let sequence=0;const admitted=new Map();
     const decode=s=>new TextDecoder().decode(Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0)));
     const status={ready:true,voices:[{name:'qa-es',voiceURI:'qa-es',lang:'es-CL',localService:true}]};
     const channel={postMessage(raw){const r=JSON.parse(raw);if(r.nav!==nav||!Number.isSafeInteger(r.id)||!['status','speak','silence','cancel','mediaState','endMedia'].includes(r.op))throw Error('Unexpected typed fixture request');
      queueMicrotask(()=>{channel.onmessage({data:JSON.stringify({nav,id:r.id,ok:true,value:r.op==='status'?status:null})});
       if(r.op==='speak'){jobs.push({text:decode(r.args[1]),id:r.id,voice:decode(r.args[2]),owner:r.args[0]});admitted.set(r.id,r.args[0]);emit('start',r.id);}
       if(r.op==='silence'){admitted.set(r.id,r.args[0]);emit('end',r.id);}
       if(r.op==='cancel')window.stops++;
      });}};
     function emit(type,id){channel.onmessage({data:JSON.stringify({nav,sequence:++sequence,owner:admitted.get(id),utterance:id,type,offset:0})});}
     window.BookhavenSecureReaderSpeech=channel;Object.defineProperty(window,'BookhavenAndroid',{get(){throw Error('legacy global accessed');}});
    }else{
     // Historical A/B arms only: their frozen pre-R2 reader used legacy mock.
     window.BookhavenAndroid={availableVoices:()=>JSON.stringify([{name:'QA local',voiceURI:'qa-es',lang:'es-CL',localService:true}]),speechReady:()=>true,
      speak(text,id){jobs.push({text,id});queueMicrotask(()=>dispatchEvent(new CustomEvent('bh-native-tts',{detail:{type:'start',id}})));},
      cancel(){window.stops++},silence(ms,id){queueMicrotask(()=>dispatchEvent(new CustomEvent('bh-native-tts',{detail:{type:'end',id}})));},mediaState(){},endMedia(){}};
    }
    const book={entryId:'a07d4fa7-0f9f-4fea-9236-b64178e1cabc',title:'QA lectura accesible',format:'txt'};
    const sheet=document.querySelector('#sheet');sheet.dataset.panel='reader-v2';document.querySelector('#sheetTitle').textContent='Audiolibro';sheet.hidden=false;document.querySelector('.room-scroll').inert=true;sheet.focus({preventScroll:true});
    window.mountText=()=>mountReaderV2(document.querySelector('#sheetBody'),book,doc,{audio:true,initialChrome:false});
    window.reader=window.mountText();
   },{size,english,typed:page.g13FixtureArm==='candidate'});
   await page.locator('.rv2-block').first().waitFor();if(!english)await page.waitForFunction(()=>reader.snapshot().next!==null);
   await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  }
  async function graphicFixture(page){
   await page.evaluate(async()=>{
    const {mountComicReader}=await import('/prototype/comic-reader.mjs'),{storeComicPages}=await import('/prototype/comic-library.mjs');
    const pages=[];for(let i=0;i<3;i++){const canvas=document.createElement('canvas');canvas.width=320;canvas.height=480;
     const ctx=canvas.getContext('2d');ctx.fillStyle=['#163566','#325a37','#784236'][i];ctx.fillRect(0,0,320,480);ctx.fillStyle='white';ctx.fillText('QA '+i,25,50);
     const blob=await new Promise(r=>canvas.toBlob(r,'image/png'));pages.push({name:'p'+i+'.png',blob,width:320,height:480});}
    const comicKey=await storeComicPages(pages),book={title:'QA comic',format:'cbz',entryId:'34a6231e-78c1-4fa6-8af3-e3bbbf654be3',comicKey};
    const sheet=document.querySelector('#sheet');sheet.dataset.panel='reader-v2';document.querySelector('#sheetTitle').textContent='PDF original';sheet.hidden=false;document.querySelector('.room-scroll').inert=true;sheet.focus({preventScroll:true});
    window.reader=mountComicReader(document.querySelector('#sheetBody'),book);
   });
   await page.waitForFunction(()=>document.querySelector('.cr2')?.dataset.rendering==='false');
  }
  async function exactAX(page,name,role='button'){
   const cdp=await page.context().newCDPSession(page);
   try{const {nodes}=await cdp.send('Accessibility.getFullAXTree');return nodes.filter(n=>!n.ignored&&(role===null||n.role?.value===role)&&n.name?.value===name);}
   finally{await cdp.detach();}
  }
  async function checkedAX(page,expected){
   const name=label+': '+(expected?'activado':'desactivado'),opposite=label+': '+(expected?'desactivado':'activado');
   const nodes=await exactAX(page,name,'checkbox');
   assert.equal(nodes.length,1,'Unique genuine checkbox AX role required');
   const named=await exactAX(page,name,null);assert.equal(named.length,1,'Duplicate visible named AX node roles: '+named.map(n=>n.role?.value).join(','));
   assert.equal((await exactAX(page,name,'button')).length,0,'Duplicate button role');
   assert.equal((await exactAX(page,opposite,null)).length,0,'Stale opposite state name');
   assert.equal((await exactAX(page,label,null)).length,0,'State-free accessible name');
   const props=nodes[0].properties||[],checked=props.find(p=>p.name==='checked')?.value?.value;
   assert.equal(String(checked),String(expected),'Native HTML checked state not reflected in Chromium AX');
   assert.equal(props.some(p=>p.name==='pressed'),false,'aria-pressed substitute forbidden');
   const mode=page.getByRole('checkbox',{name,exact:true});
   assert.equal(await mode.isChecked(),expected);
   assert.ok(await mode.evaluate(b=>b.type==='checkbox'&&b.labels?.length===1&&!b.hasAttribute('aria-checked')&&!b.hasAttribute('aria-pressed')&&b.labels[0].htmlFor===b.id&&document.getElementById(b.getAttribute('aria-labelledby'))?.hidden===true),'Expected explicit native label/checked semantics');
   return {role:'checkbox',name,checked:expected,namedNodes:named.length,nativeHTML:true,explicitLabel:true,hiddenReferencedCaption:true};
  }
  async function semanticEnglish(page){
   const cdp=await page.context().newCDPSession(page);
   try{
    const {nodes}=await cdp.send('Accessibility.getFullAXTree'),map=new Map(nodes.map(n=>[n.nodeId,n]));
    const roots=nodes.filter(n=>!n.ignored&&n.role?.value==='region'&&n.name?.value==='Texto del libro');
    assert.equal(roots.length,1,'Missing or duplicate actual text region');
    const descendants=[];function visit(id){const n=map.get(id);if(!n)return;if(!n.ignored&&n.role?.value==='StaticText')descendants.push(n.name?.value||'');for(const child of n.childIds||[])visit(child);}
    visit(roots[0].nodeId);
    const norm=t=>t.replace(/\s+/g,' ').trim(),actual=norm(descendants.join(' ')),dom=norm(await page.locator('.rv2-text .rv2-block').evaluateAll(blocks=>blocks.map(n=>n.textContent).join(' ')));
    assert.ok(actual.includes('The original synthetic book'),'Original fixture text missing from browser AX subtree');
    assert.equal(actual,dom,'Duplicated/omitted semantic reader text');
    return {region:1,staticTextNodes:descendants.length,sha:hash(Buffer.from(actual)),matchesDom:true};
   }finally{await cdp.detach();}
  }
  async function geometry(page,root,mode){
   const m=await page.locator(root).evaluate((r,mode)=>{
    const body=r.querySelector('.rv2-page,.cr2-body');
    const area=body.getBoundingClientRect();if(mode&&area.height<48)throw Error('Reader body below minimum usable height '+area.height);
    const rows=[...r.querySelectorAll('button,input[type=range],input.reader-accessible-toggle')].filter(x=>!x.hidden&&getComputedStyle(x).visibility!=='hidden'&&x.getClientRects().length&&(!x.closest('.reader-accessible-controls')||mode));
    return rows.map(b=>{const q=b.getBoundingClientRect(),cx=q.left+q.width/2,cy=q.top+q.height/2,hit=document.elementFromPoint(cx,cy);
     return {name:b.getAttribute('aria-label')||b.title||b.labels?.[0]?.textContent||b.textContent,width:q.width,height:q.height,inside:q.left>=0&&q.top>=0&&q.right<=innerWidth&&q.bottom<=innerHeight,
      intersectsBody:Math.min(q.right,area.right)>Math.max(q.left,area.left)&&Math.min(q.bottom,area.bottom)>Math.max(q.top,area.top),hit:hit===b||b.contains(hit),disabled:b.disabled};});
   },mode);
   for(const r of m){assert.ok(r.width>=48&&r.height>=48,JSON.stringify(r));assert.ok(r.inside,JSON.stringify(r));if(!r.disabled)assert.ok(r.hit,JSON.stringify(r));if(mode)assert.ok(!r.intersectsBody,JSON.stringify(r));}
   return m;
  }
  for(const profile of [{width:393,height:852,size:19},{width:320,height:568,size:30},{width:196,height:426,size:30}]){
   const viewport={width:profile.width,height:profile.height},p={...profile};report.profiles.push(p);
   const {context,page,errors,external}=await setup(viewport);
   try{
    await textFixture(page,profile.size);
    const host=page.locator('.rv2'),mode=host.locator('input.reader-accessible-toggle');
    assert.equal(await mode.count(),1);p.initial=await checkedAX(page,false);
    assert.equal(await host.getAttribute('data-chrome'),'false');
    assert.equal(await host.getAttribute('data-accessible-controls'),'false');
    assert.equal(await host.getByRole('button',{name:'Página siguiente',exact:true}).count(),0);
    const hidden=await mode.evaluate(b=>{const r=b.getBoundingClientRect();return {width:r.width,height:r.height,pointer:getComputedStyle(b).pointerEvents,ownsHit:b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),color:getComputedStyle(b).color};});
    assert.ok(hidden.width>=48&&hidden.height>=48&&!hidden.ownsHit&&hidden.pointer==='none'&&hidden.color==='rgba(0, 0, 0, 0)',JSON.stringify(hidden));p.hidden=hidden;
    const image=await snapshot(page,profile.width+'-text-candidate');p.ordinaryTextSha=hash(image);
    if(baseline){const old=await setup(viewport,'baseline');try{await textFixture(old.page,profile.size);assert.equal((await exactAX(old.page,label)).length,0);assert.equal((await exactAX(old.page,label,'checkbox')).length,0);const oldImage=await snapshot(old.page,profile.width+'-text-baseline');p.baselineTextSha=hash(oldImage);p.ordinaryTextIdentical=image.equals(oldImage);assert.ok(p.ordinaryTextIdentical,'Normal hidden text pixels changed');}finally{await old.context.close();}}
    // Actual keyboard focus and activation; no focusable invisible touch trap.
    await page.bringToFront();
    assert.equal(await host.locator('.rv2-text').evaluate(b=>b===document.activeElement),true);
    p.focusTrail=[];
    for(let i=0;i<4;i++){
     await page.keyboard.press('Shift+Tab');
     const focus=await page.evaluate(()=>({reader:!!document.activeElement.closest('.rv2'),name:document.activeElement.getAttribute('aria-label')||document.activeElement.labels?.[0]?.textContent||document.activeElement.tagName}));p.focusTrail.push(focus);
     assert.ok(focus.reader,'Focus escaped reader before reveal');
     if(await mode.evaluate(b=>b===document.activeElement))break;
    }
    assert.equal(await mode.evaluate(b=>b===document.activeElement),true);
    await page.keyboard.press('Space');assert.equal(await host.getAttribute('data-accessible-controls'),'true');
    assert.equal(await host.getAttribute('data-chrome'),'true');p.enabled=await checkedAX(page,true);
    assert.equal(await mode.evaluate(b=>b===document.activeElement),true);
    p.textGeometry=await geometry(page,'.rv2',true);
    const next=host.getByRole('button',{name:'Página siguiente',exact:true}),prev=host.getByRole('button',{name:'Página anterior',exact:true});
    assert.equal((await exactAX(page,'Página siguiente')).length,1);assert.equal(await prev.isDisabled(),true);
    const initial=await page.evaluate(()=>reader.snapshot().pos);
    await next.focus();await page.keyboard.press('Enter');
    await page.waitForFunction(a=>JSON.stringify(reader.snapshot().pos)!==JSON.stringify(a),initial);
    await prev.focus();await page.keyboard.press('Enter');
    await page.waitForFunction(a=>JSON.stringify(reader.snapshot().pos)===JSON.stringify(a),initial);
    assert.equal(await prev.isDisabled(),true);
    await host.getByRole('button',{name:'Reproducir narración'}).focus();await page.keyboard.press('Enter');
    await page.waitForFunction(()=>jobs.length>0);
    const typedJob=await page.evaluate(()=>jobs[0]);
    assert.equal(typedJob.voice,'qa-es');assert.ok(Number.isSafeInteger(typedJob.owner)&&typedJob.owner>0);
    assert.equal(await host.getAttribute('data-chrome'),'true');
    const pause=host.getByRole('button',{name:'Pausar narración'});
    assert.equal(await pause.count(),1);assert.equal((await exactAX(page,'Pausar narración')).length,1);
    assert.equal(await pause.evaluate(b=>b===document.activeElement),true);
    const beforePause=await page.evaluate(()=>stops);
    await page.keyboard.press('Enter');await host.getByRole('button',{name:'Reproducir narración'}).waitFor();
    await page.waitForFunction(before=>stops>before,beforePause);p.typedSpeechPause='PASS_SYNTHETIC_TYPED_OWNER';
    await page.evaluate(()=>{reader.destroy();window.reader=mountText();});
    await page.locator('.rv2-block').first().waitFor();assert.equal(await host.getAttribute('data-accessible-controls'),'true');assert.equal(await host.getAttribute('data-chrome'),'true');p.remounted=await checkedAX(page,true);
    // Exit explicit mode, regular touch center still toggles ordinary chrome.
    await mode.focus();await page.keyboard.press('Space');p.disabled=await checkedAX(page,false);
    const text=host.locator('.rv2-text'),b=await text.boundingBox();
    await page.touchscreen.tap(b.x+b.width*.5,b.y+b.height*.5);
    assert.equal(await host.getAttribute('data-chrome'),'false');
    await page.evaluate(()=>reader.destroy());
    await graphicFixture(page);
    const gr=page.locator('.cr2'),gm=gr.locator('input.reader-accessible-toggle');
    assert.equal(await gr.getAttribute('data-accessible-controls'),'false');p.graphicInitial=await checkedAX(page,false);
    p.graphicNormalGeometry=await geometry(page,'.cr2',false);
    const visibleGraphic=await snapshot(page,profile.width+'-graphic-visible-candidate');p.graphicVisibleSha=hash(visibleGraphic);
    let baselineHidden;
    const visibleVisual=async pg=>pg.locator('.cr2').evaluate(root=>[...root.querySelectorAll('.cr2-top svg,.cr2-bar svg')].map(svg=>({name:svg.closest('button').getAttribute('aria-label'),rect:[svg.getBoundingClientRect().width,svg.getBoundingClientRect().height]})));
    p.graphicGlyphs=await visibleVisual(page);
    if(baseline){const old=await setup(viewport,'baseline');try{await graphicFixture(old.page);
     const oldVisible=await snapshot(old.page,profile.width+'-graphic-visible-baseline');p.baselineGraphicVisibleSha=hash(oldVisible);p.graphicVisibleIdentical=visibleGraphic.equals(oldVisible);
     assert.deepEqual(p.graphicGlyphs,await visibleVisual(old.page),'Graphic glyph sizes changed');
     const oldBounds=await old.page.locator('.cr2-body').boundingBox();await old.page.touchscreen.tap(oldBounds.x+oldBounds.width/2,oldBounds.y+oldBounds.height/2);
     assert.equal(await old.page.locator('.cr2').getAttribute('data-chrome'),'false');baselineHidden=await snapshot(old.page,profile.width+'-graphic-hidden-baseline');
    }finally{await old.context.close();}}
    const body=gr.locator('.cr2-body'),g=await body.boundingBox();
    await page.touchscreen.tap(g.x+g.width/2,g.y+g.height/2);assert.equal(await gr.getAttribute('data-chrome'),'false');
    await checkedAX(page,false);
    const hiddenGraphic=await snapshot(page,profile.width+'-graphic-hidden-candidate');p.graphicHiddenSha=hash(hiddenGraphic);
    if(baseline){p.baselineGraphicHiddenSha=hash(baselineHidden);p.graphicHiddenIdentical=hiddenGraphic.equals(baselineHidden);assert.ok(p.graphicHiddenIdentical,'Normal hidden graphic pixels changed');}
    await gm.focus();await page.keyboard.press('Space');assert.equal(await gr.getAttribute('data-chrome'),'true');p.graphicEnabled=await checkedAX(page,true);
    p.graphicAccessGeometry=await geometry(page,'.cr2',true);
    assert.equal((await exactAX(page,'Página siguiente')).length,1);
    await gr.getByRole('button',{name:'Página siguiente',exact:true}).focus();await page.keyboard.press('Enter');
    await page.waitForFunction(()=>document.querySelector('.cr2-status')?.textContent==='Página 2 / 3'&&document.querySelector('.cr2')?.dataset.rendering==='false');
    await gr.getByRole('button',{name:'Página anterior',exact:true}).focus();await page.keyboard.press('Enter');
    await page.waitForFunction(()=>document.querySelector('.cr2-status')?.textContent==='Página 1 / 3'&&document.querySelector('.cr2')?.dataset.rendering==='false');
    const modeRect=await gm.boundingBox();await page.touchscreen.tap(modeRect.x+modeRect.width/2,modeRect.y+modeRect.height/2);
    assert.equal(await gr.getAttribute('data-accessible-controls'),'false');p.graphicDisabled=await checkedAX(page,false);
    await page.evaluate(()=>reader.destroy());assert.deepEqual(errors,[]);assert.deepEqual(external,[]);p.pass=true;
   }finally{await context.close();}
  }
  if(baseline){const previous=await setup({width:393,height:852},'prior');try{
   await textFixture(previous.page,19);const pressed=await exactAX(previous.page,label,'button');
   assert.equal(pressed.length,1);assert.equal((await exactAX(previous.page,label,'checkbox')).length,0);
   const props=pressed[0].properties||[];assert.equal(props.some(x=>x.name==='pressed'),true);assert.equal(props.some(x=>x.name==='checked'),false);
   report.priorPressedOnly={revision:PRIOR,role:'button',pressedPropertyPresent:true,checkedPropertyPresent:false};
  }finally{await previous.context.close();}}
  // Android WebView may prune a named focusable text region with only
  // nonfocusable descendants. Real blocks can receive programmatic/click
  // focus, without becoming sequential Tab stops or duplicating prose.
  const focused=await setup({width:393,height:852});
  try{
   await textFixture(focused.page,19);
   const pg=focused.page,host=pg.locator('.rv2'),text=host.locator('.rv2-text');
   const block=text.locator('p.rv2-block').first();
   assert.ok(await text.evaluate(b=>[...b.children].every(n=>n.tabIndex===-1)),'No extra sequential Tab stops');
   await block.click();assert.equal(await host.getAttribute('data-chrome'),'true');
   await pg.keyboard.press('Enter');assert.equal(await host.getAttribute('data-chrome'),'false','Enter after actual paragraph click');
   await pg.keyboard.press('Space');assert.equal(await host.getAttribute('data-chrome'),'true','Space after actual paragraph click');
   await block.click();assert.equal(await host.getAttribute('data-chrome'),'false');
   const before=await pg.evaluate(()=>reader.snapshot().pos);
   assert.ok(await block.evaluate(b=>b===document.activeElement),'Actual paragraph focus required');
   for(const key of ['Shift+ArrowRight','Control+ArrowLeft','Alt+ArrowRight','Meta+ArrowLeft']){
    await pg.keyboard.press(key);
    assert.deepEqual(await pg.evaluate(()=>reader.snapshot().pos),before,'Modified arrow must not turn page: '+key);
   }
   await block.evaluate(b=>{const text=b.querySelector('span').firstChild,r=document.createRange();r.setStart(text,0);r.setEnd(text,Math.min(8,text.length));getSelection().removeAllRanges();getSelection().addRange(r);});
   assert.ok(await pg.evaluate(()=>getSelection().toString().length>0),'Real DOM text range required');
   await pg.keyboard.press('ArrowRight');
   assert.deepEqual(await pg.evaluate(()=>reader.snapshot().pos),before,'Plain arrow while text selected must not turn page');
   await pg.evaluate(()=>getSelection().removeAllRanges());
   await pg.keyboard.press('ArrowRight');
   await pg.waitForFunction(a=>JSON.stringify(reader.snapshot().pos)!==JSON.stringify(a),before);
   assert.ok(await text.evaluate(b=>b===document.activeElement),'Reader focus restored after real page replacement');
   await pg.keyboard.press('ArrowLeft');
   await pg.waitForFunction(a=>JSON.stringify(reader.snapshot().pos)===JSON.stringify(a),before);
   assert.ok(await text.evaluate(b=>b===document.activeElement),'Reader focus preserved on return');
   await pg.keyboard.press('Shift+Tab');
   assert.ok(await host.locator('input.reader-accessible-toggle').evaluate(b=>b===document.activeElement),'No paragraph Tab stop');
   await text.focus();await pg.keyboard.press('Shift+Enter');assert.equal(await host.getAttribute('data-chrome'),'false','Modifier must not toggle');
   assert.deepEqual(focused.errors,[]);assert.deepEqual(focused.external,[]);
   report.focusedParagraphKeys='PASS';
  }finally{await focused.context.close();}
  report.syntheticEnglish={};
  for(const arm of baseline?['baseline','candidate']:['candidate']){
   const lab=await setup({width:393,height:852},arm);try{await textFixture(lab.page,19,true);report.syntheticEnglish[arm]=await semanticEnglish(lab.page);assert.deepEqual(lab.errors,[]);}finally{await lab.context.close();}
  }
  if(baseline)assert.deepEqual(report.syntheticEnglish.baseline,report.syntheticEnglish.candidate,'Exact G12 fixture semantic text different between source arms');
  console.log(JSON.stringify(report,null,2));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);console.log(JSON.stringify(report,null,2));process.exitCode=1;});
