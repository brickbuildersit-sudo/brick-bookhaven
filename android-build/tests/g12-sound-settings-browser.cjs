/** G12 real sound settings controls and native gain commands; no audio or voice assets. */
const {chromium}=require('playwright'),fs=require('node:fs/promises'),path=require('node:path'),assert=require('node:assert/strict');
const [baseline,candidate]=process.argv.slice(2).map(x=>path.resolve(x)),origin='https://bookhaven-audio-ui.invalid';
async function run(browser,root){
 const ctx=await browser.newContext({viewport:{width:393,height:852},reducedMotion:'reduce'}),page=await ctx.newPage(),errors=[],external=[];
 try{
  page.on('pageerror',e=>errors.push(e.message));
  await ctx.addInitScript(()=>{window.musicCommands=[];window.BookhavenAndroid={setRoomMusic:(track,gain,active)=>musicCommands.push({track,gain,active})};});
  await ctx.route('**/*',async route=>{
   const u=new URL(route.request().url());if(u.origin!==origin){external.push(u.origin);return route.abort();}
   if(u.pathname==='/')return route.fulfill({contentType:'text/html',body:'<link rel="stylesheet" href="/prototype/style.css"><div class="app"><main id="settings"></main></div><script type="module">import{addSoundSettings}from "/prototype/sound-runtime.mjs";addSoundSettings(document.querySelector("#settings"))</script>'});
   if(!/^\/prototype\/[a-zA-Z0-9_-]+\.(mjs|css)$/.test(u.pathname))return route.fulfill({status:404});
   return route.fulfill({contentType:u.pathname.endsWith('.css')?'text/css':'text/javascript',body:await fs.readFile(path.join(root,u.pathname.slice(1)))});
  });
  const slider=name=>page.getByRole('slider',{name,exact:true});
  const track=page.getByRole('combobox',{name:'Tema musical',exact:true}),enabled=page.getByRole('checkbox',{name:'Música de fondo',exact:true});
  const mute=page.locator('.setting-row').filter({hasText:'Silencio de la sala'}).locator('input[type=checkbox]');
  const snapshot=()=>page.evaluate(()=>{const s=window.bookhavenAudioLab.snapshot();return {settings:s.settings,state:{scene:s.state.scene,narrating:s.state.narrating,hidden:s.state.hidden},targets:s.targets,last:musicCommands.at(-1)};});
  const rows={};
  const check=async(name,trackId,gain,active,music)=>{const s=await snapshot();assert.equal(s.last.track,trackId);assert(Math.abs(s.last.gain-gain)<1e-10,name+' gain');assert.equal(s.last.active,active);assert(Math.abs(s.targets.music-music)<1e-10,name+' target');rows[name]=s;};
  const phase=(topic,detail)=>page.evaluate(({topic,detail})=>window.dispatchEvent(new CustomEvent(topic,{detail})),{topic,detail});
  await page.goto(origin);await track.waitFor();await check('default','herbs',.85*.33,true,.33);
  await track.selectOption('snow');await slider('Volumen general').fill('80');await slider('Volumen de música').fill('50');await check('changed','snow',.4,true,.5);
  await phase('bh-r41-scene',{scene:'reader'});await check('reader','snow',.24,true,.3);
  await phase('bh-r41-narration',{phase:'playing'});await check('narrating','snow',.052,true,.065);
  assert.equal(rows.narrating.targets.effects,0);assert.equal(rows.narrating.targets.ambience,0);
  assert.equal(rows.narrating.settings.voice,1);
  await phase('bh-r41-narration',{phase:'paused'});await check('paused','snow',.24,true,.3);
  await phase('bh-r41-scene',{scene:'room'});await check('room','snow',.4,true,.5);
  await enabled.uncheck();await check('disabled','snow',0,false,0);
  await page.reload();await track.waitFor();assert.equal(await enabled.isChecked(),false);assert.equal(await track.inputValue(),'snow');assert.equal(await slider('Volumen de música').inputValue(),'50');await check('reload','snow',0,false,0);
  await enabled.check();await check('enabled','snow',.4,true,.5);
  await mute.check();await check('muted','snow',0,false,0);assert.equal(rows.muted.settings.voice,1);
  await mute.uncheck();await check('unmuted','snow',.4,true,.5);
  await phase('pagehide',{});await check('hidden','snow',0,false,0);
  assert.deepEqual(errors,[]);assert.deepEqual(external,[]);return rows;
 }finally{await ctx.close();}
}
(async()=>{
 const chrome=process.env.BOOKHAVEN_LAB_CHROME,portable=chrome?null:require('@sparticuz/chromium').default;
 const browser=await chromium.launch({headless:true,executablePath:chrome||await portable.executablePath(),args:chrome?[]:portable.args});
 try{const candidateOnly=process.argv.includes('--candidate-only'),result=candidateOnly?{candidate:await run(browser,candidate)}:{baseline:await run(browser,baseline),candidate:await run(browser,candidate)};if(!candidateOnly)assert.deepEqual(result.baseline,result.candidate);console.log('PASS sound settings/narration command projection '+Object.keys(result.candidate).join(', '));}
 finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
