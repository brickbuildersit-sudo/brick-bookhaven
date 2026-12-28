// Explicit isolated candidate only. Never substituted for the default production router.
import {createPrivateUpdates} from '../../christmas/private-updates.mjs';
const ROOT='/__bookhaven/updates/v1',MAXTTL=90*86400e3;
const policy={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex,nofollow,noarchive','Vary':'Authorization, Cookie'};
const reply=status=>new Response(null,{status,headers:policy});
const validRole=r=>r==='gift'||r==='preview',hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const tokenPattern=/^Bearer ([A-Za-z0-9_-]{1,512}\.[A-Za-z0-9_-]{43})$/;
async function digest(token){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),x=>x.toString(16).padStart(2,'0')).join('');}
function identityOkay(x){return x&&hex(x.key)&&validRole(x.role)&&Number.isSafeInteger(x.epoch)&&x.epoch>0;}
function permitted(req,url,now,options,env){return url.protocol==='https:'&&!url.search&&now>=options.release&&options.available(env,now)&&(!req.headers.has('Origin')||req.headers.get('Origin')===url.origin);}
function grantOkay(x,now){return x&&typeof x.token==='string'&&tokenPattern.test('Bearer '+x.token)&&Number.isSafeInteger(x.expiresAt)&&x.expiresAt>now&&x.expiresAt<=now+MAXTTL;}
async function guardedSuccess(response,active){
 if(!response.ok)return response;
 if(!await active()){await response.body?.cancel();return reply(401);}
 if(!response.body)return response;
 const reader=response.body.getReader();
 const cancel=async reason=>{try{await reader.cancel(reason);}finally{reader.releaseLock();}};
 const revoke=async controller=>{try{await cancel();}catch{}finally{controller.error(Error('UPDATE_GRANT_REVOKED'));}};
 const body=new ReadableStream({
  async pull(controller){
   try{
    if(!await active()){await revoke(controller);return;}
    const result=await reader.read();
    if(!await active()){await revoke(controller);return;}
    if(result.done){reader.releaseLock();controller.close();}else controller.enqueue(result.value);
   }catch(error){try{await cancel();}catch{}controller.error(error);}
  },cancel(reason){return cancel(reason);}
 },{highWaterMark:0});
 return new Response(body,{status:response.status,statusText:response.statusText,headers:response.headers});
}
export function createRevocableUpdates(options,{sessionIdentity,grants}){
 if(typeof sessionIdentity!=='function'||!grants||!['register','active','revokeToken'].every(k=>typeof grants[k]==='function'))throw Error('Revocation authority required');
 const contexts=new WeakMap(),clock=options.clock||Date.now;
 const core=createPrivateUpdates({...options,session:req=>contexts.get(req)?.role||null});
 async function enroll(req,env,url,now){
  if(req.method!=='POST'||req.headers.get('Origin')!==url.origin||req.headers.has('Authorization'))return reply(404);
  const raw=await sessionIdentity(req,env,url.origin,now);if(!raw)return reply(404);
  const identity=Object.freeze({key:raw.key,role:raw.role,epoch:raw.epoch});if(!identityOkay(identity))return reply(404);
  contexts.set(req,identity);let response;
  try{response=await core(req,env);}finally{contexts.delete(req);}
  if(response.status!==200)return response;
  const body=await response.json(),admittedAt=clock();if(!grantOkay(body,admittedAt))return reply(503);
  const key=await digest(body.token);if(!await grants.register({key,identity,expiresAt:body.expiresAt,now:admittedAt}))return reply(503);
  return new Response(JSON.stringify(body),{status:response.status,headers:response.headers});
 }
 return async(req,env)=>{
  const url=new URL(req.url),now=clock();if(!url.pathname.startsWith(ROOT+'/'))return null;
  try{
   if(!permitted(req,url,now,options,env))return reply(404);
   if(url.pathname===ROOT+'/enroll')return await enroll(req,env,url,now);
   const token=tokenPattern.exec(req.headers.get('Authorization')||'')?.[1];if(!token)return reply(401);
   const key=await digest(token);
   if(url.pathname===ROOT+'/revoke'){
    if(req.method!=='POST')return reply(405);
    // A holder can revoke only its own exact previously registered credential. No client role/session is trusted.
    return reply(await grants.revokeToken(key,now)?204:401);
   }
   if(!await grants.active(key,now))return reply(401);
   // Original HMAC, expiry, role and artifact checks remain authoritative, in addition to the grant lookup.
   return await guardedSuccess(await core(req,env),()=>grants.active(key,clock()));
  }catch{return reply(503);}
 };
}
