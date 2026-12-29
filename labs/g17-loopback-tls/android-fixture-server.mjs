import https from 'node:https';
import {readFileSync} from 'node:fs';
import {createHash,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
const [cert,key,fixture]=process.argv.slice(2),data=readFileSync(fixture);
assert.equal(data.length,10519);const root='/__bookhaven';
let cookie=null,requests=0;const row=(id,title)=>({id,title,format:'txt',modifiedTime:'fixture-v1',size:data.length,importable:true});
const send=(r,status,body,headers={})=>{r.writeHead(status,headers);r.end(body);};
const server=https.createServer({cert:readFileSync(cert),key:readFileSync(key),minVersion:'TLSv1.2'},async(q,r)=>{
 try{
  requests++;assert.equal(q.socket.remoteAddress,'127.0.0.1');assert.equal(q.headers.host,'127.0.0.1:18443');
  assert.equal(q.headers.origin,'https://brick-bookhaven.brick-ai-os.workers.dev');assert.equal(q.headers['accept-encoding'],'identity');
  if(q.method==='POST'&&q.url===root+'/login'){let body='';for await(const c of q){body+=c;if(body.length>4096)throw Error('body cap');}
   if(body!=='password=synthetic-native-drive-only'||q.headers.cookie)return send(r,403);
   cookie='__Host-bookhaven=fixture-'+randomUUID();return send(r,303,null,{Location:'/','Set-Cookie':cookie+'; Path=/; Secure; HttpOnly; SameSite=Strict'});
  }
  if(!cookie||q.headers.cookie!==cookie)return send(r,403);
  if(q.method==='POST'&&q.url===root+'/logout'){cookie=null;return send(r,200);}
  if(q.method!=='GET')return send(r,405);
  const base=root+'/v2/catalog';let result;
  if(q.url===base)result={folders:[{id:'fixture-parent',title:'Archivo QA'}],books:[],nextCursor:'fixture-next'};
  else if(q.url===base+'?cursor=fixture-next')result={folders:[],books:[],nextCursor:null};
  else if(q.url===base+'?folder=fixture-parent')result={folders:[{id:'fixture-child',title:'Lecturas QA'}],books:[],nextCursor:null};
  else if(q.url===base+'?folder=fixture-child')result={folders:[],books:[row('fixture-new-txt','TXT Drive QA'),row('fixture-range-invalid','Rango invalido QA'),row('fixture-cancel','Cancelar QA')],nextCursor:null};
  if(result)return send(r,200,JSON.stringify(result),{'Content-Type':'application/json'});
  const m=/^\/__bookhaven\/v2\/file\/(fixture-new-txt|fixture-range-invalid|fixture-cancel)\?version=fixture-v1$/.exec(q.url);
  if(!m||q.headers.range!==`bytes=0-${data.length-1}`)return send(r,416);
  r.writeHead(206,{'Content-Type':'text/plain','Content-Length':data.length,'Content-Range':`bytes 0-${data.length-1}/${data.length+(m[1]==='fixture-range-invalid'?1:0)}`,'Content-Encoding':'identity'});
  if(m[1]!=='fixture-cancel')return r.end(data);
  let offset=0;const timer=setInterval(()=>{if(r.destroyed||offset>=data.length){clearInterval(timer);if(!r.destroyed)r.end();return;}r.write(data.subarray(offset,offset+256));offset+=256;},150);
  r.on('close',()=>clearInterval(timer));
 }catch(error){console.error('LAB_DENIED',error.name);if(!r.headersSent)send(r,403);else r.destroy();}
});
server.listen(18443,'127.0.0.1',()=>console.log('LOOPBACK_READY '+createHash('sha256').update(data).digest('hex')));
process.on('SIGINT',()=>server.close(()=>{console.log('LOOPBACK_STOP '+requests);process.exit(0)}));
