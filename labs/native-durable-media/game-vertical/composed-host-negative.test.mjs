import test from 'node:test';
import assert from 'node:assert/strict';
import {rawCases} from './composed-host-negative.mjs';
test('raw negatives use non-mutating operation and valid nonce only for malformed/replay',()=>{
 const nav='synthetic-generation',c=rawCases(nav);assert.equal(c.length,6);
 assert.throws(()=>JSON.parse(c[0]));
 assert.match(c[1],/"id":0,"id":1/);
 assert.deepEqual(JSON.parse(c[2]).args,{});
 assert.equal(JSON.parse(c[3]).id,0);
 assert.notEqual(JSON.parse(c[4]).nav,nav);
 assert.equal(c[5].length,32769);
});
