import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createLocalSelection} from '../../prototype/library-local-selection.mjs';
import {progressPresentation} from '../../prototype/library-progress-model.mjs';
test('one picker flight, visible selecting, empty then retry',async()=>{
 let chooseCount=0,resolve;const starts=[],renders=[];
 const picker=createLocalSelection({choose:()=>{chooseCount++;return new Promise(r=>{resolve=r;});},isBusy:()=>false,isActive:()=>true,render:()=>renders.push(picker.selecting()),start:files=>starts.push(files),notify:assert.fail});
 const first=picker.run();assert.equal(picker.selecting(),true);
 const status=progressPresentation({source:'local',busy:true,phase:'selecting',total:0,done:0},0);
 assert.equal(status.hidden,false);assert.equal(status.label,'Seleccionando archivo…');assert.deepEqual(status.controls,[]);
 assert.equal(await picker.run(),false);assert.equal(chooseCount,1);
 resolve([]);assert.equal(await first,false);assert.equal(picker.selecting(),false);assert.equal(picker.outcome().message,"Selección cancelada.");
 const second=picker.run();assert.equal(picker.outcome(),null);resolve([{name:'qa.cbr'}]);assert.equal(await second,true);
 assert.deepEqual(renders,[true,false,true,false]);assert.deepEqual(starts,[[{name:'qa.cbr'}]]);
});
test('render failure, denied/timeout, and dead screen cannot strand guard',async()=>{
 let renderFail=true,active=true,chooses=0;const notes=[],starts=[];
 const picker=createLocalSelection({choose:async()=>{chooses++;if(chooses===1)throw Error('CATALOG_TIMEOUT');active=false;return [{name:'qa.cbr'}];},isBusy:()=>false,isActive:()=>active,render:()=>{if(renderFail)throw Error('/private/path');},start:files=>starts.push(files),notify:message=>notes.push(message)});
 assert.equal(await picker.run(),false);assert.equal(picker.selecting(),false);assert.equal(chooses,0);assert(notes.every(n=>!n.includes('/private')));
 renderFail=false;assert.equal(await picker.run(),false);assert.equal(picker.selecting(),false);assert(notes.includes('CATALOG_TIMEOUT'));assert.equal(picker.outcome().lastError,'CATALOG_TIMEOUT');
 const terminal=progressPresentation({source:'local',busy:false,total:0,done:0,...picker.outcome()},0);assert.equal(terminal.hidden,false);assert.equal(terminal.detail,'CATALOG_TIMEOUT');picker.clearOutcome();assert.equal(picker.outcome(),null);
 assert.equal(await picker.run(),false);assert.equal(picker.selecting(),false);assert.deepEqual(starts,[]);
});

test('native Activity hooks suspend before WebView and release only after resume',()=>{
 const activity=readFileSync(new URL('../../android-build/src/org/brick/bookhaven/r13/MainActivity.java',import.meta.url),'utf8');
 const pause=activity.match(/protected void onPause\(\)\{([^\n]+)\}/)[1],resume=activity.match(/protected void onResume\(\)\{([^\n]+)\}/)[1];
 assert(pause.includes('catalogPicker.pause()'));assert(pause.indexOf('catalogPicker.pause()')<pause.indexOf('view.onPause()'));
 assert(resume.includes('catalogPicker.resume()'));assert(resume.indexOf('view.onResume()')<resume.indexOf('catalogPicker.resume()'));
});
