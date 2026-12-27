// Browser test of actual staged modules; transport/SQLite mocked ONLY for browser harness.
// Never count as Android runtime. Native APK runner is separate.
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const root=path.resolve(process.argv[2]);let state={mode:'EMPTY',revision:0,digest:null,pending:0,books:[],phase:'prepare'};
const fixtures=new Map();for(const name of ['legacy.txt','legacy.pdf','new.txt','new.pdf']){
 const b=await fs.readFile(path.join(root,'fixtures',name));fixtures.set(name,{name,b,hash:crypto.createHash('sha256').update(b).digest('hex'),kind:name.split('.').pop(),size:b.length});
}
const tokens=new Map(),reads=new Map();
const row=(record,f,page)=>({record,page,hash:f.hash,size:f.size,fixture:f.name});
const snapshot=()=>({...state,books:state.mode==='ACTIVE'?state.books:[]});
const invoke=async({op,args})=>{
 switch(op){
  case 'librarySnapshot':return snapshot();
  case 'libraryFixture':{const f=fixtures.get(args[0]),token=crypto.randomUUID();tokens.set(token,f);return {token,kind:f.kind,hash:f.hash,size:f.size};}
  case 'libraryShadow':state={...state,mode:'SHADOW',revision:1,digest:'a'.repeat(64),books:args[0].map(r=>row(r.record,fixtures.get(r.fixture),r.page))};return {mode:state.mode,digest:state.digest,count:state.books.length};
  case 'libraryActivate':if(args[0]!==state.digest)throw Error('digest');state.mode='ACTIVE';state.revision++;return snapshot();
  case 'libraryImport':{if(args[0]!==state.revision)throw Error('revision');const f=tokens.get(args[2]);if(f.hash!==args[1].contentHash)throw Error('hash');tokens.delete(args[2]);state.books.push(row(args[1],f,args[3]));state.revision+=2;return snapshot();}
  case 'libraryProgress':if(args[0]!==state.revision)throw Error('revision');state.books.find(b=>b.record.entryId===args[1]).page=args[3];state.revision++;return snapshot();
  case 'libraryRead':{const b=state.books.find(r=>r.record.entryId===args[1]),token=crypto.randomUUID();reads.set(token,b);return {token,size:b.size};}
  case 'libraryTestReport':console.log('BROWSER CONTRACT ONLY',args[0]);return null;
  default:throw Error('Unexpected '+op);
 }
};
const server=http.createServer(async(req,res)=>{
 try{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname.startsWith('/__native_book/')){
   const token=u.pathname.split('/').pop(),r=reads.get(token);reads.delete(token);if(!r)throw Error('token');
   const f=fixtures.get(r.fixture);if(req.headers.range!=='bytes=0-'+(r.size-1))throw Error('range');
   res.writeHead(206,{'Content-Type':f.kind==='pdf'?'application/pdf':'text/plain','Content-Length':r.size,'Content-Range':'bytes 0-'+(r.size-1)+'/'+r.size,'Cache-Control':'no-store'});res.end(f.b);return;
  }
  const p=path.resolve(root,'.'+u.pathname);if(!p.startsWith(root+'/'))throw Error('path');
  const b=await fs.readFile(p);res.setHeader('Content-Type',p.endsWith('.mjs')?'application/javascript':p.endsWith('.html')?'text/html':p.endsWith('.pdf')?'application/pdf':p.endsWith('.txt')?'text/plain':'application/octet-stream');res.end(b);
 }catch(e){res.statusCode=404;res.end('not found');}
});await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox'],headless:true});
try{
 const page=await browser.newPage();page.on('console',msg=>{if(msg.type()==='error')console.log('browser=',msg.text())});page.on('pageerror',err=>console.log('pageerror=',err.message));
 await page.exposeBinding('nativeLabInvoke',async(_,request)=>invoke(request));
 await page.addInitScript(()=>{window.BookhavenSecureNative={postMessage(raw){const r=JSON.parse(raw);window.nativeLabInvoke(r).then(value=>this.onmessage?.({data:JSON.stringify({id:r.id,nav:r.nav,ok:true,value})}),error=>this.onmessage?.({data:JSON.stringify({id:r.id,nav:r.nav,ok:false,error:String(error.message)})}));}}});
 const url=()=> 'http://127.0.0.1:'+server.address().port+'/prototype/index.html?nav='+crypto.randomUUID();
 for(const phase of ['prepare','verify']){
   state.phase=phase;await page.goto(url());await page.waitForFunction(()=>/^(PASS|FAIL)/.test(document.querySelector('#status')?.textContent),{timeout:60000});
   const result=await page.locator('#status').innerText();console.log(phase,result);if(!result.startsWith('PASS'))throw Error(result);
 }
 console.log('PASS actual parser, legacy IDB, importer/use-case and PDF canvas; simulated native contract only');
}finally{await browser.close();server.close();}
