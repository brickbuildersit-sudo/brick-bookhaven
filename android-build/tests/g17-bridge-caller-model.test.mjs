// Specification model, NOT a test of AndroidX or the deployed legacy bridge.
// Runtime migration must derive these metadata values from WebView callback/lifecycle,
// never from the untrusted JSON payload.
import test from 'node:test';import assert from 'node:assert/strict';
const canonical='https://appassets.androidplatform.net';
const limits={readPositions:0,connectDrive:0,updateStatus:0,speak:4000,importBook:680};
function admission(native,payload){
 if(!native.featureSupported||!native.active||!native.mainFrame||native.sourceView!==native.ownedView)return false;
 if(native.sourceOrigin!==canonical||native.generation!==native.currentGeneration)return false;
 if(typeof payload!=='string'||new TextEncoder().encode(payload).length>8192)return false;
 let message;try{message=JSON.parse(payload)}catch{return false;}
 if(!message||typeof message!=='object'||Array.isArray(message))return false;
 if(Object.keys(message).some(k=>!['id','operation','argument','generation'].includes(k)))return false;
 if(typeof message.id!=='string'||!/^[A-Za-z0-9_-]{1,32}$/.test(message.id)||!Object.hasOwn(limits,message.operation))return false;
 if(message.generation!==native.generation||typeof message.argument!=='string')return false;
 return new TextEncoder().encode(message.argument).length<=limits[message.operation];
}
const owned={};
const native={featureSupported:true,sourceView:owned,ownedView:owned,sourceOrigin:canonical,mainFrame:true,active:true,generation:3,currentGeneration:3};
const msg=(patch={})=>JSON.stringify({id:'synthetic',operation:'readPositions',argument:'',generation:3,...patch});
test('G17-CALLER-MODEL: strict platform origin/main frame/owned instance/lifecycle generation and fail closed',()=>{
 assert.equal(admission(native,msg()),true);
 for(const patch of [{mainFrame:false},{sourceOrigin:'https://synthetic.invalid'},{sourceOrigin:'null'},{sourceOrigin:canonical+'.invalid'},{sourceOrigin:'http://appassets.androidplatform.net'},{sourceOrigin:'https://user@appassets.androidplatform.net'},{sourceView:{}},{active:false},{featureSupported:false},{currentGeneration:4}])assert.equal(admission({...native,...patch},msg()),false);
 assert.equal(admission({...native,mainFrame:false},msg({isMainFrame:true,sourceOrigin:canonical})),false);
});
test('G17-CALLER-MODEL: only allowlisted operations and bounded typed input; forged payload metadata does not grant access',()=>{
 for(const p of ['{"bad":', '[]', 'null', 'x'.repeat(9000),msg({operation:'__proto__'}),msg({operation:'constructor'}),msg({operation:'unknown'}),msg({generation:2}),msg({id:'invalid space'}),msg({argument:'unexpected'})])assert.equal(admission(native,p),false);
 assert.equal(admission(native,msg({operation:'speak',argument:'synthetic'})),true);
 assert.equal(admission(native,msg({operation:'speak',argument:'é'.repeat(2100)})),false);
});
