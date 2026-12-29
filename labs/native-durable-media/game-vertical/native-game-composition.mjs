// This file is staged only into the synthetic actual-game experiment.
import {createSecureNative} from './secure-native.mjs';
import {requireSecureHost} from './secure-host-contract.mjs';
import {createNativeGameAuthority} from './game-native-authority.mjs';
import {createShelfStorage,planImportCommit,SHELF_KEY} from './shelf-storage.mjs';
import {readLocalBook} from './local-books.mjs';
import {storeBookText,metadataOnly,hydrateBookContents} from './book-content.mjs';
import {storePdf,getStoredPdf} from './pdf-library.mjs';
import {contentFingerprint} from './content-fingerprint.mjs';
import {TEXT_READER_KEY,GRAPHIC_READER_KEY} from './reader-records.mjs';
import {bookIdentity,readerRecord} from './book-identity.mjs';
import {createMutationCoordinator} from './library-mutation.mjs';
import {seedDerivedLegacy,derivedLegacyRows,uploadDerivedRows} from './legacy-derived-migration.mjs';
import {recoverNativeActivation,validateMigrationBoot,requireLegacyShelf} from './native-activation-receipt.mjs';
const LEGACY_DERIVED=false;
const assert=(v,m)=>{if(!v)throw Error(m);};
const Witness='bh-native-game-legacy-proof',Intent='bh-native-game-migration-intent-v1';
const state=()=>({books:[],bookIndex:0,page:0,positions:{},pdfPositions:{},bookmarks:{},removedProgress:{},identityVersion:1});
const source=async name=>{const r=await fetch('/fixtures/'+name,{cache:'no-store'});assert(r.ok,'Missing fixture');return new File([await r.blob()],name,{type:name.endsWith('.pdf')?'application/pdf':'text/plain'});};
async function seedLegacy(storage){
 const shelf=createShelfStorage(storage);assert(!shelf.damaged&&!storage.getItem(SHELF_KEY),'Fresh synthetic legacy seed required');let next=state();
 for(const name of ['legacy.txt','legacy.pdf']){
  const file=await source(name),book=await readLocalBook(file,{deferPdf:true});book.contentHash=await contentFingerprint(file);
  if(book.format==='pdf')book.pdfKey=await storePdf(file);else book.textKey=await storeBookText(book.content,book.structure);
  next={...next,...planImportCommit(next,book)};next.books=metadataOnly(next.books);
 }
  next.positions[0]=0;next.pdfPositions[next.books[1].pdfKey]=2;shelf.save(next);
 storage.setItem(TEXT_READER_KEY,JSON.stringify({[bookIdentity(next.books[0])]:{anchor:{block:'b0',offset:0},marks:[{block:'b0',offset:0}],notes:[{block:'b0',start:0,end:6,text:'Nota anterior',created:1}]}}));
 storage.setItem(GRAPHIC_READER_KEY,JSON.stringify({[bookIdentity(next.books[1])]:{index:1,mode:'ltr',double:false,brightness:1,margin:false,graphic:false}}));
}
function exactDictionary(raw){if(raw===null)return {};const value=JSON.parse(raw);assert(value&&typeof value==='object'&&!Array.isArray(value),'Legacy reader records malformed');return value;}
function rawLegacy(storage){return {shelf:storage.getItem(SHELF_KEY),text:storage.getItem(TEXT_READER_KEY),graphic:storage.getItem(GRAPHIC_READER_KEY)};}
const ordered=x=>Array.isArray(x)?x.map(ordered):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,ordered(x[k])])):x;
const sameRaw=(x,y)=>JSON.stringify(ordered(x))===JSON.stringify(ordered(y));
const digest=async value=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value)))),x=>x.toString(16).padStart(2,'0')).join('');
async function rowsFromLegacy(storage){
 const shelf=requireLegacyShelf(createShelfStorage(storage));assert(!shelf.damaged&&shelf.initial.books.length===2,'Synthetic legacy state missing');const rows=[],raw=rawLegacy(storage),texts=exactDictionary(raw.text),graphics=exactDictionary(raw.graphic);
 const ids=shelf.initial.books.map(bookIdentity);assert(new Set(ids).size===2,'Ambiguous legacy reader identity');
 for(const key of Object.keys(texts).concat(Object.keys(graphics)))assert(ids.includes(key),'Unsupported legacy reader alias');
 for(const [i,book] of shelf.initial.books.entries()){
  const name='legacy.'+book.format;let file;
  if(book.pdfKey)file=await getStoredPdf(book.pdfKey);else{const hydrated=structuredClone(book);await hydrateBookContents([hydrated]);assert(!hydrated.textUnavailable,'Legacy TXT missing');file=new File([hydrated.content],name,{type:'text/plain'});}
  assert(file&&await contentFingerprint(file)===book.contentHash&&await contentFingerprint(await source(name))===book.contentHash,'Legacy source hash mismatch');
  const record={...book};delete record.content;delete record.structure;
    const reader={},text=readerRecord(texts,book),graphic=readerRecord(graphics,book);
  if(text!==null)reader.text=text;if(graphic!==null)reader.graphic=graphic;
  rows.push({fixture:name,record,reader,size:file.size,page:book.pdfKey?shelf.initial.pdfPositions[book.pdfKey]:shelf.initial.positions[i]});
 }
 return rows;
}
async function initialSnapshot(secure){
 try{return await secure.call('librarySnapshot');}
 catch(error){if(error.message!=='BRIDGE_TIMEOUT')throw error;return secure.call('librarySnapshot');}
}
function activeMatches(active,rows){
 return active.mode==='ACTIVE'&&active.pending===0&&active.books.length===rows.length&&active.books.every((r,i)=>sameRaw(r.record,rows[i].record)&&r.hash===(rows[i].derivedHash||rows[i].record.contentHash)&&r.size===rows[i].size&&r.page===rows[i].page&&sameRaw(r.reader,rows[i].reader));
}
async function activateLocked(secure,storage){
 const boot=validateMigrationBoot(await initialSnapshot(secure));if(LEGACY_DERIVED&&boot.mode==='ACTIVE'){console.info('BH_ACTIVATION_RECEIPT ' + recoverNativeActivation(boot,storage,Intent));return;}let witness=storage.getItem(Witness),intent=storage.getItem(Intent);
 if(boot.mode==='EMPTY'&&!storage.getItem(SHELF_KEY)){assert(!intent&&!witness,'Missing legacy source');await (LEGACY_DERIVED?seedDerivedLegacy(storage):seedLegacy(storage));}
 const raw=rawLegacy(storage),derived=LEGACY_DERIVED?await derivedLegacyRows(storage):null,rows=derived?derived.rows:await rowsFromLegacy(storage),rowsHash=await digest(rows);
 let saved=intent?JSON.parse(intent):null;
 if(saved)assert(saved.version===1&&sameRaw(saved.raw,raw)&&saved.rowsHash===rowsHash,'Legacy migration witness mismatch');
 else{assert(boot.mode==='EMPTY'&&!witness,'Missing migration intent');saved={version:1,raw,rowsHash,digest:null};storage.setItem(Intent,JSON.stringify(saved));}
 if(boot.mode==='ACTIVE'){
  assert(saved.digest&&saved.digest===boot.digest,'Activation digest mismatch');
  if(!witness){assert(activeMatches(boot,rows),'Unconfirmed activation mismatch');storage.setItem(Witness,raw.shelf);}
  else assert(witness===raw.shelf,'Legacy changed after activation');
  return;
 }
 assert((boot.mode==='EMPTY'||boot.mode==='SHADOW')&&!witness,'Unexpected migration phase');
 if(boot.mode==='SHADOW'&&saved.digest)assert(boot.digest===saved.digest,'Shadow digest mismatch');
 // Native prepareShadow verifies the complete export digest, copyShadow only copies missing exact media.
 if(derived)await uploadDerivedRows(secure,derived.uploads);
 const shadow=await secure.call('libraryShadow',rows);
 assert(shadow.mode==='SHADOW'&&shadow.count===rows.length&&/^[0-9a-f]{64}$/.test(shadow.digest)&&(!saved.digest||saved.digest===shadow.digest)&&(!boot.digest||boot.digest===shadow.digest),'Shadow receipt mismatch');
 assert(sameRaw(rawLegacy(storage),raw),'Legacy changed during migration');
 saved={...saved,digest:shadow.digest};storage.setItem(Intent,JSON.stringify(saved));
 const active=await secure.call('libraryActivate',shadow.digest);
 assert(active.digest===shadow.digest&&activeMatches(active,rows),'Activation mismatch');if(LEGACY_DERIVED)recoverNativeActivation(active,storage,Intent);
 storage.setItem(Witness,raw.shelf);
}
async function activate(secure,storage){return createMutationCoordinator(navigator.locks).run(()=>activateLocked(secure,storage));}
let authority;
export function nativeGameAuthority(){assert(authority,'No explicit native LAB authority');return authority;}
function notify(error){const p=document.getElementById('native-authority-state');if(p){p.hidden=false;p.textContent='Guardado no confirmado: '+String(error.message||error).slice(0,160);p.dataset.state='error';}}
async function readyFrame(){
 const deadline=performance.now()+15000;
 while(performance.now()<deadline){
  const canvas=document.querySelector('canvas'),rect=canvas?.getBoundingClientRect();
  if(window.bookhavenQA?.ready&&window.bookhavenQA.snapshot().frames>1&&rect?.width>0&&rect.height>0)return;
  await new Promise(resolve=>setTimeout(resolve,100));
 }
 throw Error('Native game frame not ready');
}
export async function startNativeGame(){
 const main=document.querySelector('main');if(main)main.inert=true;
 let secure;try{requireSecureHost(window);secure=createSecureNative(window.BookhavenSecureNative,new URL(location.href).searchParams.get('nav'),{timeout:5000,maxPending:8});}catch(error){notify(error);document.documentElement.dataset.nativeAuthority='blocked';throw error;}
 try{
  await activate(secure,localStorage);authority=await createNativeGameAuthority({secure,storage:localStorage,notify,writeState:state=>{const p=document.getElementById("native-authority-state");if(p){p.hidden=false;p.dataset.state=state;p.textContent=state==="pending"?"Guardando…":"Guardado";}}});
  window.addEventListener('pagehide',()=>authority?.close(),{once:true});
  await import('./game.mjs');await import('./ui-effects.mjs');
  await readyFrame();if(main)main.inert=false;const status=document.getElementById('native-authority-state');if(status){status.hidden=false;status.textContent='NATIVE_GAME_READY';}document.documentElement.dataset.nativeAuthority='ready';
 }catch(error){secure.close();notify(error);document.documentElement.dataset.nativeAuthority='blocked';throw error;}
}
