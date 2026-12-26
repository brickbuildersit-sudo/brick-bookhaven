// BookHaven private update protocol v1. No credentials or private file IDs in Git.
import {serveUpdateApk} from './secure-update-apk.mjs';
const ROOT='/__bookhaven/updates/v1', APK=ROOT+'/apk/', PACKAGE='org.brick.bookhaven';
const CERT='40cc0c167ed2cad09fc87b4b1ee5b81edefc0704e2d6950fbf74daf96e84ca39';
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Robots-Tag':'noindex,nofollow,noarchive','Vary':'Authorization, Cookie'};
const reply=(data,status=200)=>new Response(data==null?null:JSON.stringify(data),{status,headers});
const enc=new TextEncoder(),dec=new TextDecoder();
const b64=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+','-').replaceAll('/','_').replaceAll('=','');
const un64=s=>Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/').padEnd(Math.ceil(s.length/4)*4,'=')),c=>c.charCodeAt(0));
const validRole=role=>role==='gift'||role==='preview';
const tokenTTL=90*24*3600*1000;
async function signingKey(secret){
 if(typeof secret!=='string'||secret.length<32)return null;
 return crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
}
async function mint(key,role,now){
 const payload=b64(enc.encode(JSON.stringify({aud:'bookhaven-update-v1',role,exp:now+tokenTTL,jti:b64(crypto.getRandomValues(new Uint8Array(18)))})));
 return payload+'.'+b64(await crypto.subtle.sign('HMAC',key,enc.encode(payload)));
}
async function authenticate(key,r,now){
 const match=/^Bearer ([A-Za-z0-9_-]{1,512})\.([A-Za-z0-9_-]{43})$/.exec(r.headers.get('Authorization')||'');
 if(!match)return null;
 try{
  const [,p,s]=match;if(!await crypto.subtle.verify('HMAC',key,un64(s),enc.encode(p)))return null;
  const v=JSON.parse(dec.decode(un64(p)));
  return v.aud==='bookhaven-update-v1'&&validRole(v.role)&&Number.isSafeInteger(v.exp)&&v.exp>now&&v.exp<=now+tokenTTL&&/^[A-Za-z0-9_-]{24}$/.test(v.jti)?v.role:null;
 }catch{return null;}
}
function integerInRange(value,min,max){
 return Number.isSafeInteger(value)&&value>=min&&value<=max;
}
function validReleaseIdentity(m){
 return m.packageName===PACKAGE&&m.certificateSha256===CERT&&integerInRange(m.versionCode,4960,2147483647)&&/^[0-9]+\.[0-9]+\.[0-9]+$/.test(m.versionName)&&integerInRange(m.minSdk,26,100);
}
function validReleaseArtifact(m){
 return integerInRange(m.bytes,1,150*1024*1024)&&/^[a-f0-9]{64}$/.test(m.sha256);
}
function validReleaseNotes(notes){
 return Array.isArray(notes)&&notes.length>=1&&notes.length<=12&&!notes.some(n=>typeof n!=='string'||!n.trim()||n.length>280);
}
export function parseRelease(raw){
 try{
  if(typeof raw!=='string'||raw.length>8192)return null;
  const m=JSON.parse(raw);
  if(!validReleaseIdentity(m)||!validReleaseArtifact(m)||!validReleaseNotes(m.notes))return null;
  return Object.freeze({packageName:PACKAGE,certificateSha256:CERT,versionCode:m.versionCode,versionName:m.versionName,bytes:m.bytes,sha256:m.sha256,notes:m.notes,minSdk:m.minSdk,downloadPath:APK+m.versionCode});
 }catch{return null;}
}
function permittedRole(role,previewOnly){
 return validRole(role)&&(!previewOnly||role==='preview');
}
function eligibleRequest(url,now,release,available,env){
 return url.protocol==='https:'&&!url.search&&!(now<release)&&available(env,now);
}
async function enroll(req,env,{url,now,key,session,previewOnly}){
 if(req.method!=='POST'||req.headers.get('Origin')!==url.origin||req.headers.get('Authorization'))return reply(null,404);
 let role;try{role=await session(req,env,url.origin,now);}catch{return reply(null,503);}
 if(!permittedRole(role,previewOnly))return reply(null,404);
 return reply({token:await mint(key,role,now),expiresAt:now+tokenTTL});
}
// Call before generic routes. Session callback is authoritative; never trust client role or device name.
export function createPrivateUpdates({available,session,config,authorize,clock=Date.now,release,fetcher=globalThis.fetch,previewOnly=true,serve=serveUpdateApk}){
 return async (req,env)=>{
  const url=new URL(req.url),p=url.pathname,now=clock();
  if(!p.startsWith(ROOT+'/'))return null;
  if(!eligibleRequest(url,now,release,available,env))return reply(null,404);
  const key=await signingKey(env.BOOKHAVEN_UPDATE_TOKEN_SECRET);if(!key)return reply(null,503);
  if(p===ROOT+'/enroll')return enroll(req,env,{url,now,key,session,previewOnly});
  const role=await authenticate(key,req,now);if(!permittedRole(role,previewOnly))return reply(null,401);
  const m=parseRelease(env.BOOKHAVEN_UPDATE_RELEASE_JSON);if(!m)return reply(null,503);
  if(p===ROOT+'/latest')return req.method==='GET'?reply(m):reply(null,405);
  if(p!==m.downloadPath)return reply(null,404);
  if(!['GET','HEAD'].includes(req.method))return reply(null,405);
  // Only server-selected, versioned file in the gift root. No arbitrary Drive ID, URL, or path.
  return serve(req,{role,now,release,env,config,authorize,fetcher,previewOnly},{path:m.downloadPath,name:'BookHaven-'+m.versionCode+'.apk',size:m.bytes,sha256:m.sha256});
 };
}
