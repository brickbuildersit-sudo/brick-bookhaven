const {chromium}=require('playwright'),fs=require('node:fs');
(async()=>{const b=await chromium.launch({executablePath:await require('@sparticuz/chromium').default.executablePath(),headless:true,args:require('@sparticuz/chromium').default.args});try{
const p=await b.newPage({viewport:{width:393,height:852},isMobile:true,hasTouch:true,deviceScaleFactor:1});await p.goto('http://127.0.0.1:4180/prototype/');await p.waitForFunction(()=>window.bookhavenQA?.ready);
const data=await p.evaluate(async()=>{
 const scene=document.querySelector('#scene'),q=scene.captureStream(30),option=MediaRecorder.isTypeSupported('video/webm;codecs=vp8')?{mimeType:'video/webm;codecs=vp8',videoBitsPerSecond:1800000}:{};
 const recorder=new MediaRecorder(q,option),parts=[];recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data);};const done=new Promise(ok=>recorder.onstop=async()=>{const blob=new Blob(parts,{type:'video/webm'});const bytes=new Uint8Array(await blob.arrayBuffer());let s='';for(let i=0;i<bytes.length;i+=32768)s+=String.fromCharCode(...bytes.subarray(i,i+32768));ok(btoa(s));});
 const delay=ms=>new Promise(ok=>setTimeout(ok,ms));recorder.start();await delay(500);bookhavenQA.interact.window();await delay(4000);bookhavenQA.interact.window();await delay(2800);bookhavenQA.interact.window();await delay(2800);bookhavenQA.interact.window();await delay(900);recorder.stop();return done;
});fs.writeFileSync('captures/r22/window-flow.webm',Buffer.from(data,'base64'));console.log('PASS recorded actual canvas');
}finally{await b.close()}})().catch(e=>{console.error(e);process.exit(1)});
