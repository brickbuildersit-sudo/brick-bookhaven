import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNativeProductRepository} from '../../prototype/product-catalog-repository.mjs';
import {createNativeLibraryUi} from '../../prototype/product-native-library-ui.mjs';

const id=n=>'12345678-1234-4234-8234-'+String(n).padStart(12,'0');
const row={id:id(1),incarnation:id(2),title:'Keep existing title',format:'txt',page:3,collections:[],representation:'ORIGINAL',source:{id:id(3),sha:'a'.repeat(64),size:10,kind:'txt'},summary:{contentHash:'a'.repeat(64)}};
function fake(){
 const calls=[];let response={revision:3,duplicate:true,book:row};
 const host={readRange:()=>assert.fail('No source access from UI'),call:async(op,...args)=>{calls.push(op);switch(op){
  case 'catalogStatus':return {mode:'ACTIVE',revision:3,pending:0,books:1};
  case 'catalogList':return {revision:3,nextOffset:-1,books:[row]};
  case 'catalogLegacyDemo':case 'catalogLegacyRoomPreferences':return null;
  case 'catalogImport':assert.deepEqual(args,[3,'saf',id(4),1]);return response;
  default:throw Error(op);
 }}};
 return {host,calls,setResponse:r=>{response=r;}};
}
async function repository(f){return createNativeProductRepository({host:f.host,state:{mode:'ACTIVE',revision:3},storage:{getItem:()=>null,setItem:()=>assert.fail('No browser writes')}});}
test('same-revision exact typed duplicate ACK returns existing book without projection or selection changes',async()=>{
 const f=fake(),repo=await repository(f),before=repo.initial.books.find(b=>b.entryId===row.id);
 const ui=createNativeLibraryUi({repository:repo,replaceBooks:()=>assert.fail('Duplicate must not replace shelf'),changed:()=>assert.fail('Duplicate must not change selection')});
 const got=await ui.importReceipt('saf',id(4),1);
 assert.equal(got.entryId,before.entryId);assert.equal(got.title,before.title);assert.equal(got.page,3);assert.equal(got.duplicate,true);
 assert.equal(repo.revision,3);assert.equal(before.duplicate,undefined);assert.equal(repo.initial.books.filter(b=>b.entryId).length,1);
 assert.equal(f.calls.filter(x=>x==='catalogStatus').length,1,'No refresh for no-op duplicate');
});
test('duplicate ACK cannot claim different incarnation, source or revision',async()=>{
 const f=fake(),repo=await repository(f);
 for(const response of [
  {revision:4,duplicate:true,book:row},{revision:2,duplicate:true,book:row},
  {revision:3,duplicate:true,book:{...row,incarnation:id(9)}},
  {revision:3,duplicate:true,book:{...row,source:{...row.source,sha:'b'.repeat(64)}}},
  {revision:3,duplicate:true,book:{...row,source:{...row.source,id:id(9)}}},
  {revision:3,duplicate:true,book:{...row,source:{...row.source,size:11}}},
  {revision:3,duplicate:true,book:{...row,source:{...row.source,kind:'pdf'}}},
  {revision:3,duplicate:false,book:row}
 ]){f.setResponse(response);await assert.rejects(repo.importNativeReceipt('saf',id(4),1));}
 assert.equal(repo.revision,3);assert.equal(repo.initial.books.filter(b=>b.entryId).length,1);
});
