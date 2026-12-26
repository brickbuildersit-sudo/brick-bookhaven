import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRoomActions} from '../prototype/room-actions.mjs';
import {roomObjectAt} from '../prototype/room-hit-test.mjs';
import {isCupVisible} from '../prototype/room-visual-policy.mjs';
const layout=JSON.parse(fs.readFileSync(new URL('../prototype/scene-layout.json',import.meta.url)));
function fixture(){
 const config={chair:true,window:true,fire:true,telescope:true},cat={x:404,y:456,visualY:456,state:'rest',onChair:false,transfer:false},actors={cat,route:null,mode:'read',action:null};
 const ws={target:1,flight:'inside',canToggle:true,canRelease:true,openForView:true};
 const calls=[],commands=Object.fromEntries(['openLibrary','pet','catInfo','tea','warmCup','observe','constellations','toggleWindow','releaseSnitch','look','toggleFire','read','page','audio','wardrobe'].map(key=>[key,()=>calls.push(key)]));
 let busy=false,hasPair=true;
 const actions=createRoomActions({layout,getConfig:()=>config,getActors:()=>actors,getWindow:()=>ws,hasClip:()=>true,pairApproved:()=>hasPair,drinkApproved:()=>true,isActorBusy:()=>busy,cupVisible:()=>isCupVisible(actors,()=>true,()=>true),contextCanPage:()=>true,decorSpec:()=>null,commands});
 return {config,actors,ws,calls,actions,setBusy:value=>{busy=value;},setPair:value=>{hasPair=value;}};
}
test('context actions vanish for absent furniture and honor actor busy/contact capabilities',()=>{
 const {config,actors,actions,setBusy,setPair}=fixture();
 assert.ok(actions.contextSpec('telescope'));config.telescope=false;assert.equal(actions.contextSpec('telescope'),null);
 assert.equal(actions.contextSpec('mushu').actions[0].label,'Acariciar a Mushu');setPair(false);assert.equal(actions.contextSpec('mushu').actions[0].label,'Llamar a Mushu');
 setBusy(true);assert.equal(actions.contextSpec('mushu').actions[0].enabled,false);assert.equal(actions.contextSpec('coffee').actions[0].enabled,false);
 actors.mode='drink';actors.action={keys:['massiel/drink']};assert.equal(actions.contextSpec('coffee'),null);
});
test('window actions reflect flight and permission; commands remain injected',()=>{
 const {ws,config,actions,calls}=fixture();
 const action=()=>actions.contextSpec('window').actions.find(a=>a.id==='snitch-release');
 assert.equal(action().enabled,true);action().run();assert.deepEqual(calls,['releaseSnitch']);
 ws.canRelease=false;assert.equal(action().enabled,false);ws.flight='outside';assert.equal(action(),undefined);
 config.window=false;assert.equal(actions.contextSpec('window'),null);
 actions.contextSpec('library').actions[0].run();actions.contextSpec('massiel').actions.find(a=>a.id==='wardrobe').run();
 assert.deepEqual(calls,['releaseSnitch','openLibrary','wardrobe']);
});
test('foreground cat mask wins; occluded cat behind Massiel cannot receive tap',()=>{
 const {actors,config}=fixture();const stats={massielMotion:{clip:'massiel/read',ready:true},mushuMotion:{clip:'mushu/idle',ready:true}};
 const options={actors,stats,config,layout,cupVisible:()=>true,spriteHit:()=>false,hitFlowClip:()=>true,decorHit:()=>null,libraryHit:()=>false};
 assert.equal(roomObjectAt(200,430,options),'mushu');
 actors.cat.y=350;actors.cat.visualY=350;assert.equal(roomObjectAt(200,350,options),'massiel');
});
test('removed objects cannot receive hit; cup ownership and object priority respected',()=>{
 const {actors,config}=fixture();const options={actors,stats:{},config,layout,cupVisible:()=>true,spriteHit:k=>k==='props/mug_left',hitFlowClip:()=>false,decorHit:()=>null,libraryHit:()=>false};
 assert.equal(roomObjectAt(63,407,options),'coffee');options.cupVisible=()=>false;assert.equal(roomObjectAt(63,407,options),null);
 options.spriteHit=k=>k===layout.telescope.asset;assert.equal(roomObjectAt(405,250,options),'telescope');config.telescope=false;assert.equal(roomObjectAt(405,250,options),null);
});