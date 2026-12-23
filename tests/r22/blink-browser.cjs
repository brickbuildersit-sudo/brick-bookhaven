/* Exercise the actual app and its Flow/cel renderer on mobile Chromium. */
const {chromium}=require('playwright'), assert=require('node:assert/strict');
(async()=>{
  const b=await chromium.launch({
    executablePath:await require('@sparticuz/chromium').default.executablePath(),
    headless:true,args:require('@sparticuz/chromium').default.args
  });
  try {
    const p=await b.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    let errors=[];
    p.on('pageerror',err=>errors.push(err.message));
    p.on('requestfailed',r=>errors.push(r.failure()?.errorText+' '+r.url()));
    await p.addInitScript(()=>localStorage.setItem('bookhaven.wardrobe.v1','casual'));
    await p.goto(process.env.BOOKHAVEN_TEST_URL||'http://127.0.0.1:4282/prototype/');
    await p.waitForFunction(()=>window.bookhavenQA?.ready&&bookhavenQA.snapshot().massielMotion?.assetClip==='casual/read');
    await p.waitForFunction(()=>[26,27].includes(bookhavenQA.snapshot().massielMotion?.frame),null,{timeout:15000});
    const blink=await p.evaluate(()=>bookhavenQA.snapshot().massielMotion);
    assert.equal(blink.assetClip,'casual/read');
    assert.equal(blink.blending,false,'closed frame must not be blended');
    const render=await p.evaluate(async()=>{
      const m=await import('./flow-motion.mjs');
      await m.preloadClip('massiel/read');
      const info=m.clipInfo('massiel/read');
      const renderAt=(frameIndex)=>{
        const c=document.createElement('canvas');c.width=info.w;c.height=info.h;
        const ctx=c.getContext('2d',{willReadFrequently:true});
        const result=m.drawFlowClip(ctx,'massiel/read',...info.anchor,0,{displayHeight:info.contentHeight,frameIndex});
        return {pixels:ctx.getImageData(0,0,c.width,c.height).data,result};
      };
      const open=renderAt(0), closed=renderAt(26), end=renderAt(71);
      let changed=0,outside=0,alpha=0,endDiff=0;
      for(let y=0;y<info.h;y++)for(let x=0;x<info.w;x++){
        const i=(y*info.w+x)*4;
        const diff=[0,1,2,3].some(k=>open.pixels[i+k]!==closed.pixels[i+k]);
        const allowed=(x>=164&&x<198&&y>=67&&y<89)||(x>=198&&x<221&&y>=58&&y<79);
        if(diff){changed++;if(!allowed)outside++}
        if(open.pixels[i+3]!==closed.pixels[i+3])alpha++;
        if([0,1,2,3].some(k=>open.pixels[i+k]!==end.pixels[i+k]))endDiff++;
      }
      return {changed,outside,alpha,endDiff,open:open.result,closed:closed.result};
    });
    assert.equal(render.open.assetClip,'casual/read');
    assert.equal(render.closed.frame,26);
    assert.equal(render.closed.blending,false);
    assert.ok(render.changed>40,'visible eyelid change');
    assert.equal(render.outside,0);
    assert.equal(render.alpha,0);
    assert.equal(render.endDiff,0);
    assert.deepEqual(errors,[]);
    console.log(JSON.stringify({status:'PASS',viewport:'393x852',liveBlink:blink.frame,render,errors},null,2));
  } finally {await b.close()}
})().catch(e=>{console.error(e);process.exit(1)});
