import test from 'node:test';
import assert from 'node:assert/strict';
import {createTextReaderSession} from '../prototype/reader-session.mjs';
const blocks=[{id:'one',text:'first'},{id:'two',text:'second'}];
const anchor={block:'one',offset:0},next={block:'two',offset:0};
function create(record={},initialAnchor=null){
 const writes=[],anchors=[];
 const session=createTextReaderSession({blocks,record,initialAnchor,persist:r=>writes.push(structuredClone(r)),onAnchor:a=>anchors.push(a),now:()=>123});
 return {session,writes,anchors};
}
test('session selects valid source anchor and previews never write progress',()=>{
 const {session:s,writes}=create({anchor:{block:'bad',offset:9}});
 assert.deepEqual(s.position(),anchor);
 s.setNext(next);
 const snapshot=s.preview(next,()=>{assert.deepEqual(s.position(),next);s.setNext(null);return 'frame';});
 assert.equal(snapshot,'frame');assert.deepEqual(s.position(),anchor);assert.deepEqual(s.next(),next);assert.equal(writes.length,0);
 assert.throws(()=>s.preview(next,()=>{throw Error('render error');}),/render error/);assert.deepEqual(s.position(),anchor);
});
test('session tracks forward/back history and enchanted reveal independently',()=>{
 const {session:s,writes,anchors}=create();
 s.setNext(next);assert.deepEqual(s.candidate(1),next);
 const result=s.position();result.block='bad';assert.deepEqual(s.position(),anchor);
 assert.equal(s.reveal(1,3),true);assert.equal(s.magicIndex(),1);assert.equal(s.reveal(3,3),false);
 s.commitDirection(1);s.jump(next);assert.deepEqual(s.candidate(-1),anchor);
 s.commitDirection(-1);s.jump(anchor,false);assert.equal(s.magicIndex(),0);assert.deepEqual(anchors,[next,anchor]);
 assert.equal(writes.at(-1).anchor.block,'one');
});
test('bookmark/note and narration range records use existing persisted schema',()=>{
 const {session:s,writes}=create({},next);
 s.addMark();s.addMark();assert.equal(s.readModel.marks.length,1);
 const mark=s.readModel.marks[0];mark.block='wrong';assert.equal(s.readModel.marks[0].block,'two');
 s.addNote({block:'two',start:0,end:3},'Original note');assert.equal(s.readModel.notes[0].created,123);
 s.setAudioAnchor({block:'two',offset:2},{persist:true,replaceAnchor:true});assert.deepEqual(writes.at(-1).anchor,{block:'two',offset:2});
 assert.deepEqual(s.position(),next); // speech resume is not a visual page turn
 s.setLanguage('es-419');assert.equal(writes.at(-1).languageOverride,'es-419');
});

test('browser annotation success and denial remain synchronous; prior annotations retained',()=>{
 let accepted=true;const original={marks:[anchor],notes:[]};
 const s=createTextReaderSession({blocks,record:original,initialAnchor:next,persist:()=>accepted,now:()=>123});
 assert.equal(s.addMark(),true);assert.deepEqual(s.readModel.marks,[anchor,next]);
 accepted=false;assert.equal(s.addNote({block:'two',start:0,end:2},'draft'),false);assert.deepEqual(s.readModel.notes,[]);assert.deepEqual(s.readModel.marks,[anchor,next]);
 assert.deepEqual(original,{marks:[anchor],notes:[]});
});
