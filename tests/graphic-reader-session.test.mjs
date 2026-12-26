import test from 'node:test';
import assert from 'node:assert/strict';
import {createGraphicReaderSession} from '../prototype/graphic-reader-session.mjs';
function create(options={}){
 const records=[],progress=[];
 const session=createGraphicReaderSession({pdfMode:false,getTotal:()=>5,isPanoramic:i=>i===3,persist:p=>records.push(p),onProgress:(i,n)=>progress.push([i,n]),...options});
 return {session,records,progress};
}
test('graphic navigation respects RTL spread, panorama and bounds',()=>{
 const {session:s}=create({direction:'rtl'});
 s.toggleSpread();assert.deepEqual(s.indicesAt(0),[1,0]);assert.equal(s.targetIndex(1),2);
 s.setIndex(2);assert.deepEqual(s.indicesAt(2),[2]);assert.equal(s.targetIndex(-1),0);
 s.setIndex(4);assert.equal(s.targetIndex(1),4);s.cycleMode();assert.equal(s.view.mode,'vertical');assert.deepEqual(s.indicesAt(0),[0]);
});
test('PDF original overrides graphic defaults and clamps finite initial page',()=>{
 const {session:s,records,progress}=create({pdfMode:true,initialPage:7,record:{mode:'rtl',double:true,brightness:.7,legacy:'kept'}});
 assert.equal(s.view.mode,'ltr');assert.equal(s.view.double,false);s.clampIndex();assert.equal(s.view.index,4);
 s.toggleGraphic();s.cycleMode();s.toggleSpread();s.setPanel(3);s.setZoom(2);
 s.toggleGraphic();assert.equal(s.view.mode,'ltr');assert.equal(s.view.panel,-1);assert.equal(s.view.zoom,1);
 s.save();assert.equal(records[0].legacy,'kept');assert.equal(records[0].index,4);assert.deepEqual(progress,[[4,5]]);
 assert.equal(Object.hasOwn(records[0],'zoom'),false);assert.throws(()=>{s.view.index=99;},TypeError);
});
test('panel and zoom state remains transient, does not change pairing until enabled',()=>{
 const {session:s}=create();s.toggleSpread();assert.deepEqual(s.indicesAt(0),[0,1]);
 s.togglePanel();assert.deepEqual(s.indicesAt(0),[0]);s.togglePanel();assert.deepEqual(s.indicesAt(0),[0,1]);
 s.setZoom(3);assert.equal(s.view.zoom,3);s.cycleMode();assert.equal(s.view.panel,-1);
});
