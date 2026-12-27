// This file is staged only into the synthetic actual-game experiment.
import {createSecureNative} from './secure-native.mjs';
import {createNativeGameAuthority} from './game-native-authority.mjs';
import {createShelfStorage,planImportCommit,SHELF_KEY} from './shelf-storage.mjs';
import {readLocalBook} from './local-books.mjs';
import {storeBookText,metadataOnly,hydrateBookContents} from './book-content.mjs';
import {storePdf,getStoredPdf} from './pdf-library.mjs';
import {contentFingerprint} from './content-fingerprint.mjs';
const assert=(v,m)=>{if(!v)throw Error(m);};
const Witness='bh-native-game-legacy-proof';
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
}
async function rowsFromLegacy(storage){
 const shelf=createShelfStorage(storage);assert(!shelf.damaged&&shelf.initial.books.length===2,'Synthetic legacy state missing');const rows=[];
 for(const [i,book] of shelf.initial.books.entries()){
  const name='legacy.'+book.format;let file;
  if(book.pdfKey)file=await getStoredPdf(book.pdfKey);else{const hydrated=structuredClone(book);await hydrateBookContents([hydrated]);assert(!hydrated.textUnavailable,'Legacy TXT missing');file=new File([hydrated.content],name,{type:'text/plain'});}
  assert(file&&await contentFingerprint(file)===book.contentHash&&await contentFingerprint(await source(name))===book.contentHash,'Legacy source hash mismatch');
  const record={...book};delete record.content;delete record.structure;
  rows.push({fixture:name,record,page:book.pdfKey?shelf.initial.pdfPositions[book.pdfKey]:shelf.initial.positions[i]});
 }
 return rows;
}
async function initialSnapshot(secure){
 try{return await secure.call('librarySnapshot');}
 catch(error){if(error.message!=='BRIDGE_TIMEOUT')throw error;return secure.call('librarySnapshot');}
}
async function activate(secure,storage){
 const boot=await initialSnapshot(secure);
 if(boot.mode==='EMPTY'){
  await seedLegacy(storage);const raw=storage.getItem(SHELF_KEY),rows=await rowsFromLegacy(storage),shadow=await secure.call('libraryShadow',rows);
  assert(shadow.mode==='SHADOW'&&shadow.count===rows.length,'Shadow receipt mismatch');assert(storage.getItem(SHELF_KEY)===raw,'Legacy changed');
  const active=await secure.call('libraryActivate',shadow.digest);assert(active.mode==='ACTIVE'&&active.books.length===rows.length&&active.books.every((r,i)=>r.record.entryId===rows[i].record.entryId&&r.record.incarnation===rows[i].record.incarnation&&r.hash===rows[i].record.contentHash&&r.page===rows[i].page),'Activation mismatch');
  storage.setItem(Witness,raw);
 }else assert(boot.mode==='ACTIVE'&&storage.getItem(Witness)&&storage.getItem(SHELF_KEY)===storage.getItem(Witness),'Legacy authority unavailable or changed');
 await rowsFromLegacy(storage);
}
let authority;
export function nativeGameAuthority(){assert(authority,'No explicit native LAB authority');return authority;}
function notify(error){const p=document.getElementById('native-authority-state');if(p){p.hidden=false;p.textContent='Guardado no confirmado: '+String(error.message||error).slice(0,160);p.dataset.state='error';}}
export async function startNativeGame(){
 assert(window.top===window&&window.location.origin==='https://appassets.androidplatform.net','Untrusted LAB origin');
 let secure;try{secure=createSecureNative(window.BookhavenSecureNative,new URL(location.href).searchParams.get('nav'),{timeout:5000,maxPending:8});}catch(error){notify(error);document.documentElement.dataset.nativeAuthority='blocked';throw error;}
 try{
  await activate(secure,localStorage);authority=await createNativeGameAuthority({secure,storage:localStorage,notify,writeState:state=>{const p=document.getElementById("native-authority-state");if(p){p.hidden=false;p.dataset.state=state;p.textContent=state==="pending"?"Guardando…":"Guardado";}}});
  window.addEventListener('pagehide',()=>authority?.close(),{once:true});
  await import('./game.mjs');await import('./ui-effects.mjs');
  document.documentElement.dataset.nativeAuthority='ready';
 }catch(error){secure.close();notify(error);document.documentElement.dataset.nativeAuthority='blocked';throw error;}
}
