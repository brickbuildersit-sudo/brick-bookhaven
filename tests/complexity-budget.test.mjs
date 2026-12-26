import test from 'node:test';
import assert from 'node:assert/strict';
import {compareDebt} from '../tools/complexity-budget.mjs';
const row=(name,ccn,line=1)=>({file:'synthetic.mjs',function:name,ccn,line});
test('complexity debt budget can only improve, not conceal new or worsened violations',()=>{
 assert.deepEqual(compareDebt([row('first',19),row('second',25)],[row('second',22,30)]),{previous:2,current:1,resolved:1});
 assert.throws(()=>compareDebt([row('first',19)],[row('first',20)]),/increased/);
 assert.throws(()=>compareDebt([row('first',19)],[row('other',19)]),/New/);
 assert.throws(()=>compareDebt([row('first',19)],[row('first',15)]),/Invalid/);
 assert.throws(()=>compareDebt([row('first',19),row('first',19)],[]),/Duplicate/);
});
