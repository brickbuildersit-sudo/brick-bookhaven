import test from 'node:test';import assert from 'node:assert/strict';
import {contactApproval,chooseContactHome} from '../../prototype/contact-r47.mjs';
import {collisionAt} from '../../prototype/scene-world.mjs';
const pet={x:338,y:456}, anchor={x:183,y:458};
const f={approvedContact:true,sourceSha256:'a'.repeat(64),anchor:[100,250],secondaryAnchor:[255,248],displayHeight:250,contentHeight:250,loop:false,fps:24,count:72,contactContract:{schema:'bookhaven-contact-r47',review:'approved',catEarToPawScenePx:[88,88],reach:8,touch:24,strokeEnd:45,release:56,bookReturn:65}};
test('safe home is distinct and lateral',()=>assert.deepEqual(chooseContactHome(collisionAt,{},pet),{x:404,y:456}));
test('gate permits only reviewed metadata',()=>{assert.equal(contactApproval(f,anchor,pet,collisionAt,{}),true);assert.equal(contactApproval({...f,approvedContact:false},anchor,pet,collisionAt,{}),false);assert.equal(contactApproval(undefined,anchor,pet,collisionAt,{}),false)});
test('old scale, anchor and timeline are rejected',()=>{for(const v of [{...f,secondaryAnchor:[280,248]},{...f,contactContract:{...f.contactContract,catEarToPawScenePx:[150,150]}},{...f,contactContract:{...f.contactContract,release:20}}])assert.equal(contactApproval(v,anchor,pet,collisionAt,{}),false);});
