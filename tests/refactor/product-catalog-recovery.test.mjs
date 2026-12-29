import test from 'node:test';
import assert from 'node:assert/strict';
import {completeProductRecovery,exactPendingOperation} from '../../prototype/product-catalog-recovery.mjs';
const op='12345678-1234-abcd-1234-123456789abc',status={mode:'ACTIVE',revision:4,pending:1,pendingOperations:[op]};
test('exact pending receipt, explicit complete and confirmed newer native revision',async()=>{
 const calls=[];let changed=false;const port={async call(name,...args){calls.push([name,...args]);if(name==='catalogStatus')return changed?{mode:'ACTIVE',revision:5,pending:0}:status;changed=true;return {};}};assert.equal(exactPendingOperation(status),op);assert.equal((await completeProductRecovery(port,status,'complete')).pending,0);assert.deepEqual(calls,[['catalogStatus'],['catalogRecoverComplete',4,op],['catalogStatus']]);
});
test('stale owner, unsupported action and incomplete state are denied without silent mutation',async()=>{
 let mutations=0;const port={async call(name){if(name==='catalogStatus')return {...status,revision:5};mutations++;}};await assert.rejects(completeProductRecovery(port,status,'abandon'));assert.equal(mutations,0);assert.throws(()=>exactPendingOperation({...status,pending:2}));assert.throws(()=>exactPendingOperation({...status,pendingOperations:['not-uuid']}));await assert.rejects(completeProductRecovery({call:async()=>status},status,'unsupported'));
});
