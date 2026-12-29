// Pure finite diagnostic witnesses; no product state mutation, URLs/text or logs retained.
const PHASES=new Set(['SCOPE','ADB_DEVICES','AVD_IDENTITY','DEVICE_IDENTITY','RADIO','FOREGROUND','PID','FORWARD','HTTP','TARGETS','WEBSOCKET_IDENTITY','WEBSOCKET_CONNECT','ROOM_EVAL','RECEIPT','PAGE_EVAL','GEOMETRY','TOUCH','NAVIGATION','IMPORT_SETTLED']);
const CODES=new Set(['EXACT_CI_SCOPE','EXACT_ACTION','ONE_AVD','AVD_SCOPE','DEVICE_SCOPE','RADIO_SCOPE','FOREGROUND','PID_SCOPE','FORWARD_FAILED','CDP_UNAVAILABLE','EXACT_PAGE','EXACT_WS','WS_TIMEOUT','WS_FAILED','CDP_TIMEOUT','CDP_PROTOCOL','EVAL_FAILED','STORED_RECEIPT','ROOM_UNREADY','PAGE_NOT_RENDERED','AMBIGUOUS_CONTROL','VISIBLE_CONTROL_ABSENT','FOREGROUND_CHANGED','NAVIGATION_NOT_SETTLED','NAVIGATION_GUARD','IMPORT_NOT_SETTLED']);
const TYPES=new Set(['AbortError','TimeoutError','SyntaxError','TypeError','RangeError','Error']);
export function finiteFailure(phase,error){
 const safePhase=PHASES.has(phase)?phase:'UNKNOWN_PHASE';
 const code=CODES.has(error?.message)?error.message:TYPES.has(error?.name)?'UNCLASSIFIED_'+error.name.toUpperCase():'UNCLASSIFIED';
 return {phase:safePhase,failureCode:code};
}
export function classifyTargets(raw){
 if(!Array.isArray(raw)||raw.length>64)return {shape:'INVALID',total:0,pages:0,exact:0,blank:0,other:0};
 const p=raw.filter(t=>t?.type==='page'),exact=p.filter(t=>t.url==='https://appassets.androidplatform.net/prototype/index.html').length,blank=p.filter(t=>t.url==='about:blank'||t.url==='').length;
 return {shape:'ARRAY',total:raw.length,pages:p.length,exact,blank,other:p.length-exact-blank};
}
export function wsShape(url,port){
 return {schemeLocalWs:url.protocol==='ws:',hostLocal:['localhost','127.0.0.1'].includes(url.hostname),portMatches:url.port===port,pathMatches:url.pathname.startsWith('/devtools/page/'),noAuth:!url.username&&!url.password};
}
// This function runs read-only in the actual exact appassets page through CDP.
// Its legacyReady value equals the original smoke predicate; room diagnostics
// are observations, not shortcuts or weakened/readiness/time modifications.
export function roomProbe(win=window){
 const d=win.document,lib=d.querySelector('#library'),scene=d.querySelector('#scene'),sheet=d.querySelector('#sheet');
 const count=n=>Number.isSafeInteger(n)&&n>=0&&n<=10000000?n:null;
 const ready=['loading','interactive','complete'].includes(d.readyState)?d.readyState:'unknown';
 const visibility=['visible','hidden','prerender'].includes(d.visibilityState)?d.visibilityState:'unknown';
 const qa=win.bookhavenQA,qaReady=qa?.ready===true;let frameCount=null,loadedCount=null,snapshotState='ABSENT';
 if(qaReady&&typeof qa.snapshot==='function'){try{const q=qa.snapshot();frameCount=count(q?.frames);loadedCount=count(q?.loaded);snapshotState='READ';}catch{snapshotState='THREW';}}
 let resources={observed:0,roomImages:0,status2xx:0,status4xx5xx:0,statusUnknown:0};
 try{const rows=win.performance.getEntriesByType('resource');if(rows.length<=10000){resources.observed=rows.length;for(const e of rows){let u;try{u=new URL(e.name)}catch{continue}if(u.origin!=='https://appassets.androidplatform.net'||!u.pathname.startsWith('/assets/')||!/\.(png|webp|svg)$/i.test(u.pathname))continue;resources.roomImages++;const status=e.responseStatus;if(Number.isInteger(status)&&status>=200&&status<300)resources.status2xx++;else if(Number.isInteger(status)&&status>=400&&status<600)resources.status4xx5xx++;else resources.statusUnknown++;}}}catch{}
 const g=scene?.getBoundingClientRect();const geometry=!!(g&&g.width>0&&g.height>0&&g.bottom>0&&g.top<win.innerHeight);
 let htmlImageCount=0,htmlImagesDecoded=0,htmlImagesFailed=0;
 try{for(const i of [...d.images].slice(0,1000)){htmlImageCount++;if(i.complete&&i.naturalWidth>0)htmlImagesDecoded++;else if(i.complete)htmlImagesFailed++;}}catch{}
 return {legacyReady:ready==='complete'&&!!lib,readyState:ready,visibility,hidden:d.hidden===true,libraryPresent:!!lib,roomSheetHidden:sheet?.hidden===true,sceneVisible:geometry,sceneDimensionsExact:scene?.width===480&&scene?.height===570,qaReady,frameCount,loadedCount,snapshotState,htmlImageCount,htmlImagesDecoded,htmlImagesFailed,resources};
}
