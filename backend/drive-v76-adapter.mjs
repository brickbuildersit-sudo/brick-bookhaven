// This adapter is called strictly AFTER v76's own available/session/role checks.
// No login/session implementation here; never accept a role from client input.
import {createDriveV2} from './drive-v2.mjs';
const encoder=new TextEncoder(), ROOT='https://www.googleapis.com/drive/v3/files';
const FOLDER='application/vnd.google-apps.folder',SHORTCUT='application/vnd.google-apps.shortcut';
const googleId=/^[A-Za-z0-9_-]{1,128}$/;
const fields='id,name,mimeType,parents,trashed,resourceKey,size,modifiedTime,version';
const valid=(f,id)=>f&&typeof id==='string'&&f.id===id&&f.trashed===false&&f.mimeType!==SHORTCUT&&googleId.test(id);
const canonicalVersion=f=>typeof f.modifiedTime==='string'&&/^[0-9]{1,20}$/.test(String(f.version||''))?f.modifiedTime+'.v'+f.version:null;
export async function serveDriveV2(request,env,now,role,{config,authorize,fetcher=globalThis.fetch}){
 if(!new URL(request.url).pathname.startsWith('/__bookhaven/v2/'))return null;
 const fail=(status)=>new Response(JSON.stringify({error:'UNAVAILABLE'}),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
 if(!['preview','gift'].includes(role))return fail(404);
 if(request.method!=='GET')return fail(405);
 try{
 const account=config(env,role),secret=env.BOOKHAVEN_SESSION_SECRET;
 if(!account||typeof account.folder!=='string'||!googleId.test(account.folder)||typeof secret!=='string'||!secret)return fail(404);
 const token=await authorize(account,fetcher,now,request.signal);
 const fixed={Authorization:'Bearer '+token,Accept:'application/json'};
 const raw=encoder.encode(secret),key=await crypto.subtle.importKey('raw',raw,{name:'HMAC',hash:'SHA-256'},false,['sign']);
 // Existing v1 stable PDF ID algorithm, useful for migration/dedup only.
 const legacy=async id=>Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(JSON.stringify(['bookhaven-book-v2',role,account.folder,id])))).slice(0,20),b=>b.toString(16).padStart(2,'0')).join('');
 // Existing secret only; no new binding or key persisted.
 const material=new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode('bookhaven-v2-handle-material')));
 const expected=role==='preview'?'berna':'massiel';
 const scope={key:role+':'+account.folder,root:account.folder};
 const url=(id,params)=>{if(id&&!googleId.test(id))throw Error('invalid id');let u=new URL(ROOT+(id?'/'+id:''));u.search=new URLSearchParams(params);return u.toString();};
 async function json(endpoint){const r=await fetcher(endpoint,{method:'GET',headers:fixed,cache:'no-store',redirect:'manual',signal:request.signal});if(!r.ok){await r.body?.cancel();throw Error('metadata denied');}const value=await r.json();if(!value||typeof value!=='object'||Array.isArray(value))throw Error('invalid metadata');return value;}
 async function rawStat(id){const f=await json(url(id,{fields,supportsAllDrives:'true'}));if(!valid(f,id))throw Error('invalid file');return f;}
 async function rootOkay(){const root=await rawStat(scope.root);return root.mimeType===FOLDER&&typeof root.name==='string'&&root.name.trim().toLowerCase()===expected;}
 const scopeMatches=s=>s===scope; // no provider scope may be supplied by request
 const provider={
 async within(s,id,{folder}){
  if(!scopeMatches(s)||!googleId.test(id)||!(await rootOkay()))return false;
  if(id===scope.root)return folder===true;
  let current=id,seen=new Set();
  // Never follow shortcuts or multi-parent ambiguous ancestry. Fail closed on cycles/depth.
  for(let depth=0;depth<10;depth++){
   if(seen.has(current))return false;seen.add(current);
   const f=await rawStat(current);
   if((depth===0?(folder===true)!==(f.mimeType===FOLDER):f.mimeType!==FOLDER)||!Array.isArray(f.parents)||f.parents.length!==1||!googleId.test(f.parents[0]))return false;
   if(f.parents[0]===scope.root)return true;
   current=f.parents[0];
  }
  return false;
 },
 async list(s,id,{pageToken,pageSize}){
  if(!scopeMatches(s)||!googleId.test(id)||pageSize!==50)throw Error('bad scope');
  const result=await json(url(null,{q:"'"+id+"' in parents and trashed = false",spaces:'drive',pageSize:String(pageSize),fields:'nextPageToken,incompleteSearch,files('+fields+')',orderBy:'name_natural',supportsAllDrives:'true',includeItemsFromAllDrives:'true',...(pageToken?{pageToken}:{})}));
  if(result.incompleteSearch||!Array.isArray(result.files)||result.files.length>pageSize)throw Error('incomplete list');
  const entries=[];
  for(const f of result.files){if(!valid(f,f?.id)||!Array.isArray(f.parents)||f.parents.length!==1||f.parents[0]!==id)continue;
   entries.push({...f,modifiedTime:canonicalVersion(f),...(f.mimeType==='application/pdf'?{legacyId:await legacy(f.id)}:{})});
  }
  return {entries,nextPageToken:result.nextPageToken};
 },
 async stat(s,id){if(!scopeMatches(s))throw Error('bad scope');const f=await rawStat(id);return {...f,modifiedTime:canonicalVersion(f)};},
 async readRange(s,id,{start,end,version}){
  if(!scopeMatches(s))throw Error('bad scope');
  const f=await rawStat(id);if(canonicalVersion(f)!==version)throw Error('changed generation');
  const headers={...fixed,Accept:'application/octet-stream',Range:'bytes='+start+'-'+end};
  if(typeof f.resourceKey==='string'&&googleId.test(f.resourceKey))headers['X-Goog-Drive-Resource-Keys']=id+'/'+f.resourceKey;
  return fetcher(url(id,{alt:'media',supportsAllDrives:'true'}),{method:'GET',headers,cache:'no-store',redirect:'manual',signal:request.signal});
 }
 };
 const handler=await createDriveV2({authorize:()=>scope,provider,secret:material,clock:()=>now});
 return await handler(request,env);
 }catch{return fail(502);}
}
