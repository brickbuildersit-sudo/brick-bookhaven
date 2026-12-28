import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const base=resolve(process.argv[2],'assets/prototype');
const {createNativeGameAuthority}=await import(pathToFileURL(resolve(base,'game-native-authority.mjs')));
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const makeRow=(n)=>({record:{title:'QA TXT '+n,format:'txt',entryId:id(n),incarnation:id(n+1),textKey:id(n+2),contentHash:'a'.repeat(64)},hash:'a'.repeat(64),size:10,page:3,reader:{text:{notes:[]}}});
const initial={mode:'ACTIVE',revision:20,pending:0,books:[makeRow(1),makeRow(4)]};
const locks={request:async(name,opt,run)=>run({mode:opt.mode})};
function setup(change,project=true){
 const data=new Map(),calls=[],state=structuredClone(initial),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const secure={call:async(op,...args)=>{
  calls.push(op);if(op==='librarySnapshot')return structuredClone(state);
  if(!['libraryReaderDelta','libraryReaderDeltaProjection'].includes(op))throw Error('Unexpected '+op);
  const [revision,entryId,incarnation,page,kind,value,opId]=args;
  const receipt={revision:revision+1,entryId,incarnation,kind,opId};
  state.revision++;state.books[0].page=page;state.books[0].reader[kind]=structuredClone(value);
  if(project&&change!=='fallback')receipt.projection=structuredClone(state);
  if(change==='wrong receipt')receipt.opId=id(99);
  if(change==='wrong row')receipt.projection.books[0].page=99;
  if(change==='unrelated')receipt.projection.books[1].page=99;
  if(change==='wrong revision')receipt.projection.revision++;
  if(change==='null projection')receipt.projection=null;
  return receipt;
 }};
 return {calls,open:()=>createNativeGameAuthority({secure,storage,locks,projectReaderDelta:project})};
}
for(const fallback of [false,true]){
 const t=setup(fallback?'fallback':null),authority=await t.open();
 assert.equal(await authority.readerStorage.saveText(initial.books[0].record,{notes:[],marks:[{block:'b0',offset:0}]}),true);
 assert.equal(authority.snapshot().revision,21);
 assert.deepEqual(t.calls,fallback?['librarySnapshot','libraryReaderDeltaProjection','librarySnapshot']:['librarySnapshot','libraryReaderDeltaProjection']);
}
for(const change of ['wrong receipt','wrong row','unrelated','wrong revision','null projection']){
 const t=setup(change),authority=await t.open();
 assert.equal(await authority.readerStorage.saveText(initial.books[0].record,{notes:[]}),false,change);
 assert.deepEqual(authority.snapshot(),initial,change);
 assert.ok(authority.recoveryRequired,change);
 assert.deepEqual(t.calls,['librarySnapshot','libraryReaderDeltaProjection'],change);
}
const t=setup(null,false),authority=await t.open();
assert.equal(await authority.readerStorage.saveText(initial.books[0].record,{notes:[]}),true);
assert.deepEqual(t.calls,['librarySnapshot','libraryReaderDelta','librarySnapshot']);
console.log('PASS LAB reader projection: one call, exact fallback, legacy route, 5 hostile outcomes rejected before adoption');