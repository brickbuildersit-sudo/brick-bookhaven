import{test}from'node:test';import assert from'node:assert/strict';import{finiteFailure,classifyTargets,wsShape,roomProbe}from'./bootstrap-diagnostics.mjs';
const home='https://appassets.androidplatform.net/prototype/index.html';
test('finite known failure and unexpected text guarded',()=>{
 assert.deepEqual(finiteFailure('HTTP',Error('CDP_UNAVAILABLE')),{phase:'HTTP',failureCode:'CDP_UNAVAILABLE'});
 assert.deepEqual(finiteFailure('WEBSOCKET_CONNECT',new TypeError('protected arbitrary details')),{phase:'WEBSOCKET_CONNECT',failureCode:'UNCLASSIFIED_TYPEERROR'});
 assert.deepEqual(finiteFailure('arbitrary phase',{name:'protected',message:'protected'}),{phase:'UNKNOWN_PHASE',failureCode:'UNCLASSIFIED'});
});
test('target count only, blank and other separated, no URLs leaked',()=>{
 const r=classifyTargets([{type:'page',url:home},{type:'page',url:'about:blank'},{type:'page',url:'https://example.invalid/SECRET'},{type:'service_worker',url:'anything'}]);
 assert.deepEqual(r,{shape:'ARRAY',total:4,pages:3,exact:1,blank:1,other:1});assert(!JSON.stringify(r).includes('SECRET'));
 assert.equal(classifyTargets(Array(65).fill({})).shape,'INVALID');assert.equal(classifyTargets({}).shape,'INVALID');
});
test('websocket locality without actual endpoint data',()=>{
 assert.deepEqual(wsShape(new URL('ws://127.0.0.1:5555/devtools/page/test'),'5555'),{schemeLocalWs:true,hostLocal:true,portMatches:true,pathMatches:true,noAuth:true});
 const r=wsShape(new URL('wss://someone:secret@example.invalid:5556/not-devtools'),'5555');
 assert.deepEqual(r,{schemeLocalWs:false,hostLocal:false,portMatches:false,pathMatches:false,noAuth:false});assert(!JSON.stringify(r).includes('secret'));
});
function mock({ready='complete',qa=true,snapshotThrows=false,hidden=false,library=true,frames=12,loaded=31}={}){
 const scene={width:480,height:570,getBoundingClientRect:()=>({width:480,height:570,bottom:570,top:0})};
 const d={readyState:ready,visibilityState:hidden?'hidden':'visible',hidden,images:[{complete:true,naturalWidth:20},{complete:true,naturalWidth:0},{complete:false,naturalWidth:0}],querySelector:k=>k==='#library'?(library?{}:null):k==='#scene'?scene:k==='#sheet'?{hidden:true}:null};
 return {document:d,innerHeight:800,bookhavenQA:qa?{ready:true,snapshot(){if(snapshotThrows)throw Error('arbitrary text');return{frames,loaded,secret:'DO_NOT_OUTPUT'}}}:null,performance:{getEntriesByType:()=>[{name:'https://appassets.androidplatform.net/assets/backgrounds/room.png',responseStatus:200},{name:'https://appassets.androidplatform.net/assets/foo.png',responseStatus:404},{name:'https://appassets.androidplatform.net/assets/bar.svg'},{name:'https://example.invalid/secret',responseStatus:200}]}};
}
test('actual room observation shape and unchanged original predicate',()=>{
 const r=roomProbe(mock());assert.equal(r.legacyReady,true);assert.equal(r.frameCount,12);assert.equal(r.loadedCount,31);assert.equal(r.qaReady,true);assert.equal(r.sceneDimensionsExact,true);assert.deepEqual(r.resources,{observed:4,roomImages:3,status2xx:1,status4xx5xx:1,statusUnknown:1});assert(!JSON.stringify(r).includes('DO_NOT_OUTPUT'));
});
test('hidden/QA absent/exception do not fabricate frame',()=>{
 const r=roomProbe(mock({hidden:true,qa:false}));assert.equal(r.legacyReady,true);assert.equal(r.visibility,'hidden');assert.equal(r.frameCount,null);assert.equal(r.snapshotState,'ABSENT');
 const e=roomProbe(mock({snapshotThrows:true}));assert.equal(e.snapshotState,'THREW');assert.equal(e.frameCount,null);assert(!JSON.stringify(e).includes('arbitrary'));
});
test('incomplete document or missing control remains old readiness failure',()=>{assert.equal(roomProbe(mock({ready:'interactive'})).legacyReady,false);assert.equal(roomProbe(mock({library:false})).legacyReady,false);assert.equal(roomProbe(mock({frames:-1,loaded:Infinity})).frameCount,null)});
