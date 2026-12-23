import test from 'node:test';
import assert from 'node:assert/strict';
import {WIZARD_BINDING,validateBinding,resolveBinding} from '../../prototype/book-binding.mjs';
test('base theme has four independent local texture references and protected inset',()=>{
 const b=resolveBinding({id:'bookhaven-wizarding-base'});
 assert.deepEqual(b.inset,[5,7.3,5,7.3]);assert.equal(b.spine,'spine.png');
 assert.ok(b.ring.startsWith('polygon(evenodd'));assert.equal(b.aspect,1.5);
});
test('new themes provide data and assets, not a new book renderer',()=>{
 const pack={id:'medieval',bookBinding:{...WIZARD_BINDING,id:'medieval',front:'front.webp',back:'back.webp',spine:'spine.webp',paper:'paper.webp',inset:[6,9,6,9],color:'#482e1f'}};
 const b=resolveBinding(pack);assert.equal(b.id,'medieval');assert.equal(b.back,'back.webp');assert.deepEqual(b.inset,[6,9,6,9]);
});
test('invalid theme, external texture and invalid geometry never become executable asset refs',()=>{
 assert.throws(()=>validateBinding({...WIZARD_BINDING,front:'https://example.org/evil.png'},WIZARD_BINDING.id));
 assert.throws(()=>validateBinding({...WIZARD_BINDING,thickness:2},WIZARD_BINDING.id));
 assert.equal(resolveBinding({id:'bad',bookBinding:{id:'bad',front:'../secret.png'}}).id,WIZARD_BINDING.id);
});
