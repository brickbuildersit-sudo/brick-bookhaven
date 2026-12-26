import {renderChristmasGate,gateHeaders} from './render-gate.mjs';
import {renderChristmasDenied,deniedHeaders} from './render-denied.mjs';
import {CHRISTMAS_RELEASE} from './clock.mjs';
// The upstream remains authoritative for authentication, sessions, dates and data.
async function boundedHTML(response){
 if(!(response.headers.get('content-type')||'').includes('text/html'))return null;
 if(Number(response.headers.get('content-length')||0)>512*1024)return null;
 const reader=response.clone().body?.getReader();if(!reader)return null;
 const decoder=new TextDecoder();let text='',bytes=0;
 try{while(true){let {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>512*1024){reader.cancel().catch(()=>{});return null}text+=decoder.decode(value,{stream:true})}return text+decoder.decode()}catch{return null}
}
const nonce=()=>Array.from(crypto.getRandomValues(new Uint8Array(18)),x=>x.toString(16).padStart(2,'0')).join('');
function replace(original,body,status,safeHeaders){
 const h=new Headers(original.headers);for(const k of ['content-length','content-encoding','etag','last-modified','location'])h.delete(k);
 for(const [key,value] of Object.entries(safeHeaders))h.set(key,value);
 return new Response(body,{status,headers:h});
}
function isLoginCandidate(request,url,original,deniedArt){
 return deniedArt&&request.method==='POST'&&url.pathname==='/__bookhaven/login'&&!original.headers.has('set-cookie')&&!original.headers.has('location')&&[404,200].includes(original.status);
}
function shouldConcealLogin(body,status,clock,release){
 if(!body)return false;
 const rejected=status===404&&/<title>404\s*·\s*Bookhaven<\/title>/i.test(body)&&/EL GRINCH TE VIO/i.test(body);
 const early=status===200&&clock()<release&&/<title>Para ti\s*·\s*Bookhaven<\/title>/i.test(body)&&/Falta poquito\. Tu regalo te espera en Navidad\./.test(body);
 return rejected||early;
}
function isPublicRootCandidate(request,url,original){
 return request.method==='GET'&&['/','/index.html'].includes(url.pathname)&&original.status===200;
}
function isPublicRoot(body){
 return body&&/<title>Bookhaven\s*[·\u00b7]\s*Navidad<\/title>/i.test(body)&&/<form[^>]*action=["']\/__bookhaven\/login["']/i.test(body)&&!/id=["']bookhaven-session["']/.test(body);
}
export function wrapChristmasGuard(upstreamFetch,{sceneUrl,deniedArt,recipientName=()=>'',clock=()=>Date.now(),release=CHRISTMAS_RELEASE}={}){
 if(typeof upstreamFetch!=='function')throw new TypeError('Original Worker fetch required');
 return async function fetch(request,env,ctx){
  const original=await upstreamFetch(request,env,ctx),url=new URL(request.url);
  if(url.protocol!=='https:')return original;
  // Any Set-Cookie/redirect, other failure, API response or unknown markup
  // remains untouched. No entered passwords are read or logged by this layer.
  if(isLoginCandidate(request,url,original,deniedArt)){
   const body=await boundedHTML(original);
   if(shouldConcealLogin(body,original.status,clock,release)){const n=nonce();return replace(original,renderChristmasDenied({nonce:n,...deniedArt}),404,deniedHeaders(n));}
   return original;
  }
  if(!isPublicRootCandidate(request,url,original))return original;
  const body=await boundedHTML(original);
  if(!isPublicRoot(body))return original;
  const n=nonce();
  return replace(original,renderChristmasGate({now:clock(),release,nonce:n,sceneUrl,recipientName:recipientName(env)}),200,gateHeaders(n));
 }
}
