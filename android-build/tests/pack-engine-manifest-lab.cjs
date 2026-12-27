// Isolated synthetic fixture. Runs actual room engine modules, not game.mjs.
// No real assets, market registrations, user data, network, or production changes.
const assert=require('node:assert/strict');
const {readFileSync,mkdirSync,writeFileSync,mkdtempSync}=require('node:fs');
const {resolve,join}=require('node:path');
const {tmpdir}=require('node:os');
const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');
const origin='https://bookhaven-engine-pack.invalid';
const out=process.env.PACK_LAB_OUTPUT||mkdtempSync(join(tmpdir(),'bookhaven-pack-engine-lab-'));
(async()=>{
 mkdirSync(out,{recursive:true});
 const portable=process.env.CHROMIUM_PATH?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||await portable.executablePath(),args:portable?.args||['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:500,height:650}}),errors=[],unexpected=[];
 page.on('pageerror',e=>errors.push(String(e)));
 await page.route('**/*',route=>{
  const u=new URL(route.request().url());
  if(u.origin!==origin){unexpected.push(u.origin);return route.abort();}
  if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<main><h1>Engine pack lab · synthetic only</h1><canvas id="stage" width="480" height="570"></canvas></main>'});
  if(!/^\/prototype\/[a-z0-9_-]+\.(mjs|json)$/.test(u.pathname)){unexpected.push(u.pathname);return route.abort();}
  return route.fulfill({contentType:u.pathname.endsWith('.json')?'application/json':'text/javascript',body:readFileSync(resolve('.'+u.pathname))});
 });
 await page.goto(origin);
 const result=await page.evaluate(async()=>{
  const {verifyPackManifest}=await import('/prototype/pack-manifest.mjs');
  const {BASE_PACK_ID,PACK_STATE_KEY,PARTS,PACK_CATALOG,activatePack,readPackState,activePackItems,checkPack}=await import('/prototype/pack-catalog.mjs');
  const {DECOR_ASSETS}=await import('/prototype/decor-catalog.mjs');
  const {ROOM_LAYOUT}=await import('/prototype/scene-layout.mjs');
  const {roomAssetRefs}=await import('/prototype/room-assets.mjs');
  const {createRoomBootstrap}=await import('/prototype/room-bootstrap.mjs');
  const {createRoomRenderer}=await import('/prototype/room-renderer.mjs');
  const {createRoomActions}=await import('/prototype/room-actions.mjs');
  const {roomObjectAt}=await import('/prototype/room-hit-test.mjs');
  const {createDecorRuntime}=await import('/prototype/decor-runtime.mjs');
  const {createWindowInteraction}=await import('/prototype/window-interaction.mjs');
  const canvas=document.querySelector('#stage'),c=canvas.getContext('2d'),encoder=new TextEncoder(),decoder=new TextDecoder();
  const refs=roomAssetRefs(ROOM_LAYOUT.telescope.asset,DECOR_ASSETS);
  const libraryNames=['room-clean-candidate.png','cabinet-carcass.png','door-left.png','door-right.png','walnut-side-material.png'];
  const requiredPart=ref=>ref.startsWith('massiel/')?'wardrobe':ref==='backgrounds/exterior'||ref.startsWith('effects/')?'ambience':ref.startsWith('backgrounds/')?'room':'decoration';
  const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
  const svg=(w,h,markup)=>'<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'">'+markup+'</svg>';
  async function fixture(id,alt){
   const source=new Map(),parts=Object.fromEntries(PARTS.map(p=>[p,[]]));
   const palette=alt?['#225b66','#3b7d75','#f3be57','#de89be']:['#363c58','#49435c','#8cd8a0','#e4a36c'];
   const add=async(part,name,body,mime='image/svg+xml')=>{
    const path='/assets/packs/'+id+'/'+name,bytes=encoder.encode(body);
    source.set(path,bytes);parts[part].push({path,bytes:bytes.length,sha256:await hash(bytes),mime,license:'CC0-1.0',credit:'Original synthetic QA geometry'});return path;
   };
   const map={};
   for(const [i,ref] of refs.entries()){
    const part=requiredPart(ref),color=palette[PARTS.indexOf(part)];
    let graphic;
    if(ref==='backgrounds/room'||ref==='backgrounds/room-wall-clean'){
     graphic=svg(1448,1086,'<rect width="1448" height="700" fill="'+palette[0]+'"/><rect y="700" width="1448" height="386" fill="'+palette[1]+'"/><path d="M0 700H1448 M100 0V700 M720 0V700 M1260 0V700" fill="none" stroke="#ddd" stroke-width="8"/>');
    }else if(ref==='backgrounds/house-banners'){
     graphic=svg(200,200,'<rect x="10" y="10" width="80" height="80" fill="'+palette[1]+'"/><circle cx="150" cy="50" r="35" fill="'+palette[2]+'"/><rect x="10" y="110" width="80" height="80" fill="'+palette[3]+'"/><circle cx="150" cy="150" r="35" fill="'+palette[1]+'"/>');
    }else if(ref==='backgrounds/exterior'){
     graphic=svg(1448,1086,'<rect width="1448" height="1086" fill="'+palette[3]+'"/><circle cx="880" cy="280" r="90" fill="#e8e5b8"/>');
    }else if(ref==='props/telescope_3q'){
     graphic=svg(160,180,'<path d="M12 30L146 58L143 80L10 52Z M82 65V96L20 174H34L86 115L115 174H130L98 95V65Z" fill="'+color+'" stroke="#172b35" stroke-width="5"/>');
    }else if(ref.startsWith('massiel/')){
     graphic=svg(200,240,'<circle cx="100" cy="45" r="32" fill="#e6c1a2"/><path d="M63 76H137L184 202H16Z" fill="'+color+'" stroke="#172b35" stroke-width="4"/><rect x="67" y="118" width="67" height="46" fill="#faf3ce"/>');
    }else{
     graphic=svg(160,180,'<rect x="26" y="26" width="108" height="130" rx="12" fill="'+color+'"/><circle cx="80" cy="85" r="'+(15+i%21)+'" fill="#d9e7dd"/>');
    }
    map[ref]=await add(part,'r'+i+'.svg',graphic);
   }
   const library={};for(const [i,name] of libraryNames.entries()){
    const body=name.startsWith('room')?svg(1448,1086,'<rect width="1448" height="1086" fill="'+palette[0]+'"/>'):svg(900,1300,'<rect width="900" height="1300" fill="'+palette[2]+'"/><rect x="50" y="50" width="800" height="1200" fill="none" stroke="#344455" stroke-width="30"/>');
    library[name]=await add('room','lib'+i+'.svg',body);
   }
   // The floor/footprint stays compatible; change height rather than relocating collision geometry.
   const layout={...ROOM_LAYOUT,telescope:{...ROOM_LAYOUT.telescope,height:alt?118:134}};
   const config={motion:false,fire:false,window:true,chair:!alt,telescope:true,decorItems:{wand:{anchor:'wand-cabinet-side'}}};
   const scene={schema:1,refs:map,library,layout,config,outfit:alt?'casual':'gryffindor-base'};
   const scenePath=await add('room','scene.json',JSON.stringify(scene),'application/json');
   return {manifest:{schema:1,id,version:1,parts},source,scenePath,bytes:[...source.values()].reduce((n,b)=>n+b.length,0)};
  }
  const baseFixture=await fixture('synthetic-baseline',false),altFixture=await fixture('original-observatory-engine',true);
  async function stage(f){
   const verified=await verifyPackManifest(f.manifest,path=>f.source.get(path));
   const scene=JSON.parse(decoder.decode(f.source.get(f.scenePath)));
   if(scene.schema!==1||Object.keys(scene.refs).length!==refs.length||!refs.every(ref=>verified.parts[requiredPart(ref)].includes(scene.refs[ref]))||
     !libraryNames.every(name=>verified.parts.room.includes(scene.library[name]))||
     scene.layout.telescope.x!==ROOM_LAYOUT.telescope.x||scene.layout.telescope.y!==ROOM_LAYOUT.telescope.y||
     ![118,134].includes(scene.layout.telescope.height)||scene.layout.telescope.asset!==ROOM_LAYOUT.telescope.asset||
     !['casual','gryffindor-base'].includes(scene.outfit))throw Error('Unsupported runtime scene contract');
   const url=path=>'data:image/svg+xml,'+encodeURIComponent(decoder.decode(f.source.get(path)));
   const decodeImage=async path=>{const img=new Image();img.src=url(path);await img.decode();return img;};
   const boot=await createRoomBootstrap(c,{assetUrl:ref=>url(scene.refs[ref]),libraryImageLoader:name=>decodeImage(scene.library[name])});
   const cfg=scene.config,window=createWindowInteraction(),actors={mode:'read',modeStart:0,route:null,action:null,cat:{x:386,y:456,visualY:456,state:'rest',onChair:false,transfer:false,facing:'left',segmentStart:0,phase:0,clip:'mushu/idle'}};
   let stats,t=0;const commandLog=[];
   const d=createDecorRuntime({config:cfg,art:boot.art,save:()=>{},notify:()=>{},event:n=>commandLog.push(n),getTime:()=>t,getActors:()=>({massiel:{x:183,y:458},mushu:actors.cat}),getReading:()=>({}),isReduced:()=>true});
   const renderer=createRoomRenderer({c,W:480,H:570,layout:scene.layout,...boot,hasClip:()=>false,clipInfo:()=>null,clipDuration:(_,v)=>v,isClipReady:()=>false,drawFlowClip:()=>null,drinkApproved:()=>false,missing:()=>{},refreshPins:()=>{}});
   const actions=createRoomActions({layout:scene.layout,getConfig:()=>cfg,getActors:()=>actors,getWindow:()=>window.snapshot(),hasClip:()=>false,pairApproved:()=>false,drinkApproved:()=>false,isActorBusy:()=>false,cupVisible:()=>true,contextCanPage:()=>false,decorSpec:id=>d.spec(id),commands:{observe:()=>commandLog.push('observe'),toggleFire:()=>{cfg.fire=!cfg.fire;commandLog.push('toggleFire');}}});
   return {verified,scene,boot,actions,cfg,commandLog,d,render(){stats=renderer.render({actors,config:cfg,outfitId:scene.outfit,t,windowState:window.snapshot(),decorRuntime:d,preview:null,steamBoostUntil:-1,magicStart:-1e9});return stats;},
    hit(x,y){return roomObjectAt(x,y,{actors,stats,config:cfg,layout:scene.layout,cupVisible:()=>true,spriteHit:boot.spriteHit,hitFlowClip:()=>false,decorHit:d.hit,libraryHit:boot.roomLibrary.hit});}};
  }
  const bases=await stage(baseFixture),alternate=await stage(altFixture);
  const base= {id:BASE_PACK_ID,classification:'base',wardrobe:[{id:'gryffindor-base'}],decoration:[{id:'chair'},{id:'telescope'},{id:'wand'}]};
  const alt={id:alternate.verified.id,classification:'bundled',version:1,assets:alternate.verified.parts,wardrobe:[{id:'casual'}],decoration:[{id:'telescope'},{id:'wand'}]};
  let current=bases;
  const adapter=next=>({apply(){const old=current;current=next;current.render();return ()=>{current=old;current.render();};}});
  const options={catalog:[base,alt],assets:alternate.verified.assets,adapters:{[BASE_PACK_ID]:adapter(bases),[alt.id]:adapter(alternate)}};
  const screenshot=()=>canvas.toDataURL();
  function snapshot(){const stats=current.render(),tel=current.actions.contextSpec('telescope'),chair=current.actions.contextSpec('chair'),ward=activePackItems(localStorage,options);return {image:canvas.toDataURL(),telY:tel.y,chair:!!chair,wardrobe:ward.wardrobe.map(x=>x.id),layers:stats.layers,houseWall:stats.houseWall,windowSource:stats.windowMotion.source,
   telescopeHit:current.hit(405,240),actionIds:tel.actions.map(a=>a.id),loaded:current.boot.loaded};}
  const before=snapshot();
  const switched=activatePack(alt.id,localStorage,options),after=snapshot();
  const observed=alternate.actions.contextSpec('telescope').actions.find(a=>a.id==='observe');observed.run();
  alternate.actions.contextSpec('wand').actions.find(a=>a.id==='lumos').run();
  const commands=[...alternate.commandLog],decor=alternate.d.snapshot();alternate.d.clear('wand');
  const validPersist=localStorage.getItem(PACK_STATE_KEY);
  // Simulated cold restore uses the real persisted pack state and same staged engine adapters.
  current=bases; const restoreId=readPackState(localStorage,options).activeId; options.adapters[restoreId].apply();const restored=snapshot();
  const quota=activatePack(BASE_PACK_ID,{getItem:k=>localStorage.getItem(k),setItem(){throw Error('quota');}},options);
  const rolledBack=snapshot();
  const badSource=new Map(altFixture.source),first=alternate.verified.assets[0];badSource.set(first,new Uint8Array(badSource.get(first).length));
  let corruptFailed=false,missingFailed=false;
  try{await stage({...altFixture,source:badSource});}catch{corruptFailed=true;}
  badSource.delete(first);
  try{await stage({...altFixture,source:badSource});}catch{missingFailed=true;}
  // Fail-closed on cold boot if alternate cannot be registered.
  const fallbackOptions={catalog:[base,alt],assets:[],adapters:{[BASE_PACK_ID]:adapter(bases)}};
  const fallbackId=readPackState(localStorage,fallbackOptions).activeId;options.adapters[fallbackId].apply();
  const fallbackImage=screenshot();
  localStorage.setItem(PACK_STATE_KEY,validPersist);current=alternate;
  const returned=activatePack(BASE_PACK_ID,localStorage,options),final=snapshot();
  return {before,after,restored,rolledBack,switched,quota,returned,final,restoreId,corruptFailed,missingFailed,fallbackId,fallbackImage,commands,decor,fixtureBytes:altFixture.bytes,
   productionUnchanged:checkPack(alt.id).reason==='unknown-pack'&&!PACK_CATALOG.some(p=>p.id===alt.id)};
 });
 const {before,after,restored,rolledBack,final}=result;
 assert(result.switched.ok);assert.notEqual(before.image,after.image);assert.notEqual(before.telY,after.telY);
 assert(before.chair&&!after.chair);assert.deepEqual(before.wardrobe,['gryffindor-base']);assert.deepEqual(after.wardrobe,['casual']);
 assert.equal(after.telescopeHit,'telescope');assert.deepEqual(after.actionIds,['observe','constellations']);
 assert(after.layers.includes('decor-artifacts')&&after.layers.includes('massiel')&&after.layers.includes('mushu-front'));
 assert.notEqual(before.houseWall,after.houseWall);assert.deepEqual(result.commands,['observe','decor:lumos']);assert.equal(result.decor.light,true);
 assert.equal(result.restoreId,'original-observatory-engine');assert.equal(restored.image,after.image);
 assert.equal(result.quota.reason,'storage-unavailable');assert.equal(rolledBack.image,after.image);
 assert(result.corruptFailed&&result.missingFailed);assert.equal(result.fallbackId,'bookhaven-wizarding-base');assert.equal(result.fallbackImage,before.image);
 assert(result.returned.ok);assert.equal(final.image,before.image);assert(result.productionUnchanged);assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
 for(const [name,snapshot] of [['baseline',before],['alternate',after]])writeFileSync(resolve(out,name+'.png'),Buffer.from(snapshot.image.split(',')[1],'base64'));
 for(const s of [before,after,restored,rolledBack,final])delete s.image;delete result.fallbackImage;
 writeFileSync(resolve(out,'result.json'),JSON.stringify(result,null,2));
 console.log('PASS actual Canvas rendering, manifest-verified bootstrap, projected action anchor/hit, synthetic wardrobe and decor, restore/rollback, missing/corrupt fail-closed, no production registration.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
