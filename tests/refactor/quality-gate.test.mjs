import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateQualityGate} from '../../tools/quality-gate.mjs';
const fixture=()=>({schema:1,criterionPoints:5,criteria:Array.from({length:20},(_,i)=>({id:String(i+1).padStart(2,'0'),name:'test',status:'PASS',evidence:['docs/evidence.md']}))});
test('100 only for twenty completed criteria; partial and NOT_RUN have no points',()=>{
 const matrix=fixture();assert.equal(evaluateQualityGate(matrix).score,100);
 matrix.criteria[0].status='PARTIAL';matrix.criteria[1].status='NOT_RUN';matrix.criteria[2].status='BLOCKED';
 assert.equal(evaluateQualityGate(matrix).score,85);assert.equal(evaluateQualityGate(matrix).eligible,false);
});
test('invalid duplicate, missing evidence or inaccessible artifact cannot award PASS',()=>{
 const a=fixture();a.criteria[1].id=a.criteria[0].id;assert.throws(()=>evaluateQualityGate(a),/Invalid/);
 const b=fixture();b.criteria[0].evidence=[];assert.throws(()=>evaluateQualityGate(b),/evidence/);
 assert.throws(()=>evaluateQualityGate(fixture(),()=>false),/evidence/);
});
