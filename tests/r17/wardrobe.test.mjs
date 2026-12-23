import test from 'node:test';
import assert from 'node:assert/strict';
import {WIZARD_OUTFITS,readOutfit,equipOutfit,OUTFIT_KEY} from '../../prototype/wardrobe.mjs';
import {activePackItems,BASE_PACK_ID} from '../../prototype/pack-catalog.mjs';
import {getRobe,setRobe} from '../../prototype/robe-material.mjs';
const store=()=>{const m=new Map();return {getItem:k=>m.get(k),setItem:(k,v)=>m.set(k,v)};};
test('all wardrobe artwork resides within installed theme',()=>{const s=store();const p=activePackItems(s);assert.equal(p.pack.id,BASE_PACK_ID);assert.equal(p.wardrobe.length,5);assert.equal(p.wardrobe.filter(o=>o.playable).length,5);});
test('persist selection, block unknown outfit, preserve prior state',()=>{const s=store();assert.equal(readOutfit(s),'gryffindor-base');assert.equal(equipOutfit('slytherin',s).ok,true);assert.equal(readOutfit(s),'slytherin');assert.equal(equipOutfit('casual',s).ok,true);assert.equal(readOutfit(s),'casual');s.setItem(OUTFIT_KEY,'bad');assert.equal(readOutfit(s),'gryffindor-base');});
test('storage denied and material fallback',()=>{assert.equal(equipOutfit('ravenclaw',{setItem(){throw Error()}}).ok,false);setRobe('ravenclaw');assert.equal(getRobe(),'ravenclaw');setRobe('casual');assert.equal(getRobe(),'casual');setRobe('invalid');assert.equal(getRobe(),'gryffindor-base');});
