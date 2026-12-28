import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ownerProfileSource} from '../labs/native-durable-media/game-vertical/stage-storage-owner-profile.mjs';
function arities(source){
 const body=source.split('private static boolean arity(')[1].split('private void execute(')[0],result=new Map();
 for(const group of body.matchAll(/((?:case\s+"[^"]+":\s*)+)return n==(\d+);/g)){
  for(const op of group[1].matchAll(/case\s+"([^"]+)":/g)){assert.ok(!result.has(op[1]));result.set(op[1],Number(group[2]));}
 }
 return result;
}
test('projected reader retains seven arguments through all actual owner stage transformations',()=>{
 let source=readFileSync(new URL('../labs/native-durable-media/game-vertical/GameStorageOwner.java',import.meta.url),'utf8');
 for(const profile of [null,'range','large','cbr']){
  if(profile)source=ownerProfileSource(source,profile);
  const a=arities(source);
  assert.equal(a.get('libraryReaderDeltaProjection'),7,profile||'base');
  assert.equal(a.get('libraryReaderDelta'),7,profile||'base');
  if(profile==='cbr'){assert.equal(a.get('libraryCbrOpen'),4);assert.equal(a.get('libraryCbrIssue'),9);assert.equal(a.get('libraryCbrCatalogue'),7);}
 }
});
test('regression oracle reproduces the original staged fall-through',()=>{
 let source=readFileSync(new URL('../labs/native-durable-media/game-vertical/GameStorageOwner.java',import.meta.url),'utf8');
 source=source.replace('case "libraryReaderDeltaProjection":return n==7;','case "libraryReaderDeltaProjection":');
 for(const profile of ['range','large','cbr'])source=ownerProfileSource(source,profile);
 assert.equal(arities(source).get('libraryReaderDeltaProjection'),4);
 assert.equal(arities(source).get('libraryReaderDelta'),7);
});