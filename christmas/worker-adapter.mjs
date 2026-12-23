import {renderChristmasGate,gateHeaders} from './render-gate.mjs';
import {CHRISTMAS_RELEASE} from './clock.mjs';
// Integrate only the original public guard, not the protected app or authentication.
// The original upstream fetch remains authoritative for all access and data.
export function wrapChristmasGuard(upstreamFetch,{sceneUrl,recipientName=()=>'',clock=()=>Date.now(),release=CHRISTMAS_RELEASE}={}){
 if(typeof upstreamFetch!=='function')throw new TypeError('Original Worker fetch required');
 return async function fetch(request,env,ctx){
  const original=await upstreamFetch(request,env,ctx);
  const url=new URL(request.url);
  if(request.method!=='GET'||url.protocol!=='https:'||!['/','/index.html'].includes(url.pathname))return original;
  if(original.status!==200||!(original.headers.get('content-type')||'').includes('text/html'))return original;
  // Clone and inspect the bounded root HTML without modifying the original response.
  // Never replace an authenticated session, a login response or an unknown surface.
  const advertised=Number(original.headers.get('content-length')||0);
  if(advertised>512*1024)return original;
  const reader=original.clone().body?.getReader();if(!reader)return original;
  const decoder=new TextDecoder();let text='',bytes=0;
  try{while(true){let {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>512*1024){reader.cancel().catch(()=>{});return original}text+=decoder.decode(value,{stream:true})}text+=decoder.decode()}catch{return original}
  if(!/<title>Bookhaven\s*[·\u00b7]\s*Navidad<\/title>/i.test(text)||!/<form[^>]*action=["']\/__bookhaven\/login["']/i.test(text)||/id=["']bookhaven-session["']/.test(text))return original;
  const nonce=Array.from(crypto.getRandomValues(new Uint8Array(18)),x=>x.toString(16).padStart(2,'0')).join('');
  const headers=new Headers(original.headers);for(const k of ['content-length','content-encoding','etag','last-modified'])headers.delete(k);
  for(const [key,value] of Object.entries(gateHeaders(nonce)))headers.set(key,value);
  return new Response(renderChristmasGate({now:clock(),release,nonce,sceneUrl,recipientName:recipientName(env)}),{status:200,headers});
 }
}
