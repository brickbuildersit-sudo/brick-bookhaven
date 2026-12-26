// Browser-only proof with original SVGs. No production assets or registry changes.
const {chromium}=require('playwright');
const portable=require('@sparticuz/chromium').default;
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const assert=require('node:assert/strict');
const origin='https://bookhaven-pack-lab.invalid';
(async()=>{
 const browser=await chromium.launch({executablePath:await portable.executablePath(),args:portable.args});
 try{
  const page=await browser.newPage({viewport:{width:400,height:650}}),errors=[];
  page.on('pageerror',error=>errors.push(String(error)));
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin)return route.abort();
   if(url.pathname==='/')return route.fulfill({contentType:'text/html',body:'<main id="stage"></main>'});
   if(!/^\/prototype\/[a-z0-9-]+\.mjs$/.test(url.pathname))return route.abort();
   return route.fulfill({contentType:'text/javascript',body:readFileSync(resolve('.'+url.pathname))});
  });
  await page.goto(origin);
  const result=await page.evaluate(async()=>{
   const {verifyPackManifest}=await import('/prototype/pack-manifest.mjs');
   const {BASE_PACK_ID,PARTS,activatePack,readPackState}=await import('/prototype/pack-catalog.mjs');
   const stage=document.querySelector('#stage'),id='original-observatory';
   const source=new Map(),encoder=new TextEncoder(),parts={};
   const palette=['#241e3d','#a6cead','#cb9d7d','#746aa0'];
   const svg=(color,i)=>'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="'+color+'"/><circle cx="32" cy="32" r="'+(8+i*5)+'" fill="white"/></svg>';
   for(let i=0;i<PARTS.length;i++){
    const part=PARTS[i],path='/assets/packs/'+id+'/'+part+'.svg',bytes=encoder.encode(svg(palette[i],i));
    source.set(path,bytes);
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
    parts[part]=[{path,bytes:bytes.length,sha256:hash,mime:'image/svg+xml',license:'CC0-1.0',credit:'Original QA geometry'}];
   }
   const manifest={id,version:1,schema:1,parts},verified=await verifyPackManifest(manifest,path=>source.get(path));
   const base={id:BASE_PACK_ID,classification:'base'},pack={id,classification:'bundled',version:1,assets:verified.parts};
   const urls=Object.fromEntries([...source].map(([path,bytes])=>[path,URL.createObjectURL(new Blob([bytes],{type:'image/svg+xml'}))]));
   function adapter(color){
    return {apply(entry){
     const previous=[...stage.children],layers=PARTS.map((part,i)=>{
      const image=document.createElement('img');image.dataset.part=part;
      image.src=entry.id===id?urls[entry.assets[part][0]]:'data:image/svg+xml,'+encodeURIComponent(svg(color,i));
      return image;
     });
     stage.replaceChildren(...layers);
     return ()=>stage.replaceChildren(...previous);
    }};
   }
   const options={catalog:[base,pack],assets:verified.assets,adapters:{[BASE_PACK_ID]:adapter('#626262'),[id]:adapter()}};
   async function renderReady(){await Promise.all([...stage.children].map(image=>image.decode()));return [...stage.children].map(image=>[image.dataset.part,image.src,image.naturalWidth]);}
   options.adapters[BASE_PACK_ID].apply(base);
   const baseline=await renderReady();
   const applied=activatePack(id,localStorage,options),alternate=await renderReady();
   // Recreate stage and restore the real stored manifest ID, as on startup.
   stage.replaceChildren();
   const restored=readPackState(localStorage,options);
   options.adapters[restored.activeId].apply(pack);
   const restoredLayers=await renderReady();
   const failed=activatePack(BASE_PACK_ID,{getItem:k=>localStorage.getItem(k),setItem(){throw Error('quota');}},options);
   const rolledBack=await renderReady();
   let tampered=false;
   try{await verifyPackManifest(manifest,path=>path===verified.assets[0]?new Uint8Array(source.get(path).length):source.get(path));}catch{tampered=true;}
   const returned=activatePack(BASE_PACK_ID,localStorage,options),final=await renderReady();
   return {applied,alternate,baseline,restored,restoredLayers,failed,rolledBack,tampered,returned,final};
  });
  assert.equal(result.applied.ok,true);
  assert.equal(result.alternate.length,4);
  assert.notDeepEqual(result.alternate,result.baseline);
  assert.deepEqual(result.restoredLayers,result.alternate);
  assert.equal(result.restored.activeId,'original-observatory');
  assert.equal(result.failed.reason,'storage-unavailable');
  assert.deepEqual(result.rolledBack,result.alternate);
  assert.equal(result.tampered,true);
  assert.equal(result.returned.ok,true);
  assert.deepEqual(result.final,result.baseline);
  assert.deepEqual(errors,[]);
  console.log('PASS: original lab pack, four manifest-verified decoded image layers, restore, quota rollback, tamper rejection, return to baseline.');
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
