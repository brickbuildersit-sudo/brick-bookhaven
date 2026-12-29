import {test} from 'node:test';import assert from 'node:assert/strict';import{routeDecision,navigationProbe,importSettledProbe,importSettled}from './route-state.mjs';
const base={surface:'LIBRARY',shelves:1,moons:1,phase:'ready',doors:'open',moonExpanded:true,moonVisible:1,selectedFixture:0,inspectionFixture:0,readVisible:0,titleTotal:1,titleVisible:1,searchVisible:1,searchInputVisible:0,searchEmpty:true,searchExact:false};
const cases=[
 [{surface:'ROOM'},'OPEN_LIBRARY'],[{surface:'OTHER'},'WAIT_SURFACE'],
 [{...base,doors:'closed',moonExpanded:false,titleTotal:0,titleVisible:0},'OPEN_MOON'],
 [base,'OPEN_TITLE'],[{...base,phase:'inspecting',selectedFixture:1,inspectionFixture:1,readVisible:1,titleVisible:0},'PREVIEW_READY'],
 [{...base,phase:'inspecting',selectedFixture:0,inspectionFixture:0,readVisible:1},'REFUSE_OTHER_SELECTION'],
 [{...base,phase:'extracting',selectedFixture:1},'WAIT_TRANSITION'],
 [{...base,selectedFixture:1},'REFUSE_INCONSISTENT'],
 [{...base,doors:'open',moonExpanded:false},'REFUSE_INCONSISTENT'],
 [{...base,titleTotal:2,titleVisible:0},'REFUSE_AMBIGUOUS'],
 [{...base,titleVisible:0},'WAIT_TITLE'],
 [{...base,titleTotal:0,titleVisible:0},'OPEN_SEARCH'],
 [{...base,titleTotal:0,titleVisible:0,searchInputVisible:1},'TYPE_SEARCH'],
 [{...base,titleTotal:0,titleVisible:0,searchInputVisible:1,searchExact:true,searchEmpty:false},'WAIT_TITLE'],
 [{...base,titleTotal:0,titleVisible:0,searchInputVisible:1,searchEmpty:false},'REFUSE_UNKNOWN_SEARCH'],
 [{...base,phase:'loading'},'WAIT_TRANSITION'],[{...base,moons:2},'WAIT_SHELF'],
 [{...base,phase:'inspecting',selectedFixture:1,inspectionFixture:1,readVisible:2},'REFUSE_OTHER_SELECTION'],[{...base,phase:'inspecting',selectedFixture:1,inspectionFixture:1,readVisible:0},'WAIT_MENU']];
for(const [i,[v,w]]of cases.entries())test('exact route '+i,()=>assert.equal(routeDecision(v),w));
test('real DOM probe does not treat hidden reader as library',()=>assert.deepEqual(navigationProbe({document:{querySelector:()=>({hidden:true,dataset:{}})}}),{surface:'ROOM'}));
test('other actual panel refuses library actions',()=>assert.deepEqual(navigationProbe({document:{querySelector:()=>({hidden:false,dataset:{panel:'reader'}})}}),{surface:'OTHER'}));

const settled={library:true,complete:true,oneNew:true,phase:'READY',doors:'OPEN',exactTitleCount:1,fixtureInViewport:true};
test('import success requires exact UI completion and single fixture',()=>assert.equal(importSettled(settled),true));
for(const [key,value] of Object.entries({library:false,complete:false,oneNew:false,phase:'NOT_READY',doors:'NOT_OPEN',exactTitleCount:0,fixtureInViewport:false}))test('no cold stop before '+key,()=>assert.equal(importSettled({...settled,[key]:value}),false));
test('duplicate source control denied',()=>assert.equal(importSettled({...settled,exactTitleCount:2}),false));
test('no sheet or stale reader cannot certify import',()=>assert.equal(importSettled(importSettledProbe({document:{querySelector:()=>null}})),false));
