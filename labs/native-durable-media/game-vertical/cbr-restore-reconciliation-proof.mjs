// Run against the actual explicitly staged CBR app, never retail code.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const stage=process.argv[2];assert.ok(stage,'Explicit synthetic CBR stage required');
const base=resolve(stage,'assets/prototype');
const {createNativeGameAuthority}=await import(pathToFileURL(resolve(base,'game-native-authority.mjs')));
const {LARGE_PROFILE:p}=await import(pathToFileURL(resolve(base,'native-large-profile.mjs')));
assert.equal(p.kind,'cbr');
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const prior=[{record:{title:'Prior TXT',format:'txt',entryId:id(1),incarnation:id(2),textKey:id(3),contentHash:'a'.repeat(64)},hash:'a'.repeat(64),size:10,page:3,reader:{text:{notes:[]}}}];
const book={title:p.title,format:'cbr',entryId:id(4),incarnation:id(5),comicKey:id(6),contentHash:p.fingerprint,identityVersion:1,metadata:{title:p.title,pages:p.pages,direction:'ltr'},warnings:[]};
const intent={version:2,opId:id(7),name:p.fixtureName,hash:p.rawSha,size:p.size,revision:20,record:book,page:1,reader:{graphic:{page:1,marks:[1],notes:[]}},prior,removal:id(8),oldEntry:id(9),oldIncarnation:id(10)};
const row={record:book,hash:intent.hash,size:intent.size,page:intent.page,reader:intent.reader};
const committed={mode:'ACTIVE',revision:22,pending:0,books:[...prior,row]};
const receipt={kind:'cbr-restore',opId:intent.opId,removal:intent.removal,oldEntry:intent.oldEntry,oldIncarnation:intent.oldIncarnation,entryId:book.entryId,incarnation:book.incarnation,media:book.comicKey,revision:22,hash:intent.hash,size:intent.size};
const KEY='bh-native-game-import-intent-v1',locks={request:async(name,opt,run)=>run({mode:opt.mode})};
function setup({initial=committed,receiptValue=receipt,saved=intent,nativePending=intent,final=committed}={}){
 const data=new Map(saved===null?[]:[[KEY,JSON.stringify(saved)]]),calls=[];
 const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const secure={call:async(op,...args)=>{calls.push([op,...args]);switch(op){case 'librarySnapshot':return structuredClone(initial);case 'libraryPendingImport':return structuredClone(nativePending);case 'libraryResumeCbrPending':return structuredClone(final);case 'libraryCbrRestoreReceipt':return structuredClone(receiptValue);default:throw Error('Unexpected bridge method '+op);}}};
 return {data,calls,run:()=>createNativeGameAuthority({secure,storage,locks})};
}
let t=setup();let authority=await t.run();assert.equal(t.data.has(KEY),false);assert.equal(authority.initial.positions[1],intent.page);assert.deepEqual(authority.snapshot().books[1].reader,intent.reader);assert.deepEqual(t.calls.map(c=>c[0]),['librarySnapshot','libraryCbrRestoreReceipt']);
for(const [name,options] of [
 ['wrong receipt',{receiptValue:{...receipt,removal:id(99)}}],['stale incarnation',{receiptValue:{...receipt,incarnation:id(99)}}],['wrong media',{receiptValue:{...receipt,media:id(99)}}],['wrong reader',{initial:{...committed,books:[...prior,{...row,reader:{}}]}}],['wrong page',{initial:{...committed,books:[...prior,{...row,page:2}]}}],['unrelated row mutated',{initial:{...committed,books:[{...prior[0],page:7},row]}}],['wrong revision',{initial:{...committed,revision:23}}],['native journal contradiction',{initial:{mode:'ACTIVE',revision:21,pending:1,books:prior},nativePending:{...intent,oldIncarnation:id(99)}}]
]){t=setup(options);await assert.rejects(t.run(),name);assert.equal(t.data.has(KEY),true,name);}
t=setup({initial:{mode:'ACTIVE',revision:21,pending:1,books:prior},saved:null});authority=await t.run();assert.equal(authority.initial.positions[1],intent.page);assert.deepEqual(t.calls.map(c=>c[0]),['librarySnapshot','libraryPendingImport','libraryResumeCbrPending','libraryCbrRestoreReceipt']);
console.log('PASS staged canonical CBR restore lost ACK, native pending recovery, 8 adversarial receipts/rows, prior identity and reader preserved; synthetic bridge only');
