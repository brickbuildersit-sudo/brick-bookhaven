import assert from 'node:assert/strict';import {makeTracker,validateSpec} from './timing-oracle.mjs';
const spec={format:'pdf',mode:'transition',expected:'pdf:2',timeoutMs:1000};const before={generation:1,key:'old'};const page={target:'pdf:2',ready:true,generation:2,key:'new'};
let t=makeTracker(spec,before);assert.equal(t.start(100,false),false);assert.equal(t.frame(110,page),null);assert.equal(t.start(200,true),true);assert.equal(t.frame(210,page),null);assert.equal(t.frame(226,page).frame2Ms,226);assert.equal(t.result().actionMs,200);
t=makeTracker(spec,before);t.start(0,true);assert.equal(t.frame(10,{...page,generation:1}),null);assert.equal(t.frame(20,page),null);assert.equal(t.frame(30,null),null);assert.equal(t.frame(40,page),null);assert.equal(t.frame(56,page).frame1Ms,40);
t=makeTracker(spec,before);t.start(0,true);t.frame(20,page);assert.equal(t.frame(30,{...page,key:'different'}),null);assert.equal(t.frame(46,{...page,key:'different'}).frame1Ms,30);
t=makeTracker(spec,before);t.start(0,true);assert.equal(t.frame(1000,null).status,'TIMEOUT');
t=makeTracker(spec,before);assert.equal(t.abort().status,'FAIL');
assert.throws(()=>validateSpec({...spec,timeoutMs:60001}));assert.throws(()=>validateSpec({...spec,expected:'pdf:3'}));assert.throws(()=>validateSpec({...spec,extra:true}));assert.throws(()=>validateSpec({...spec,format:'txt',expected:'anything'}));
console.log('PASS 9 timing semantic guard cases (mock clock only, not Android/WebView runtime)');
