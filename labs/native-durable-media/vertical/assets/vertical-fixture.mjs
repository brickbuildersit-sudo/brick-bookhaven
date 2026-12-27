import {createSecureNative} from './secure-native.mjs';
import {createLibraryRepository} from './library-repository.mjs';
import {createLibraryUseCases} from './library-use-cases.mjs';
import {createShelfStorage,planImportCommit,SHELF_KEY} from './shelf-storage.mjs';
import {readLocalBook} from './local-books.mjs';
import {storeBookText,metadataOnly,hydrateBookContents} from './book-content.mjs';
import {storePdf,getStoredPdf,mountPdfReader} from './pdf-library.mjs';
import {contentFingerprint} from './content-fingerprint.mjs';
import {bookIdentity} from './book-identity.mjs';

const assert=(v,msg)=>{if(!v)throw Error(msg)};
const status=document.querySelector('#status'),list=document.querySelector('#books'),reader=document.querySelector('#reader');
const secure=createSecureNative(window.BookhavenSecureNative,new URL(location.href).searchParams.get('nav'),{timeout:30000});
const initialState=()=>({books:[],bookIndex:0,page:0,positions:{},pdfPositions:{},bookmarks:{},removedProgress:{},identityVersion:1});
const file=async name=>new File([await (await fetch('/fixtures/'+name)).blob()],name,{type:name.endsWith('.pdf')?'application/pdf':'text/plain'});
const stateKey='bh-native-lab-legacy-proof';
async function seedLegacy(){
  const shelf=createShelfStorage(localStorage);assert(!shelf.damaged&&!localStorage.getItem(SHELF_KEY),'Legacy seed already exists');
  let state=initialState();
  for(const name of ['legacy.txt','legacy.pdf']){
    const source=await file(name),record=await readLocalBook(source,{deferPdf:true});
    record.contentHash=await contentFingerprint(source);
    if(record.format==='pdf')record.pdfKey=await storePdf(source);
    else record.textKey=await storeBookText(record.content,record.structure);
    state={...state,...planImportCommit(state,record)};
    state.books=metadataOnly(state.books);
  }
  state.positions[0]=1;state.pdfPositions[state.books[1].pdfKey]=2;
  shelf.save(state);
}
async function oldRows(){
  const shelf=createShelfStorage(localStorage);assert(!shelf.damaged&&shelf.initial.books.length===2,'Legacy catalog missing');
  const rows=[];
  for(let i=0;i<shelf.initial.books.length;i++){
    const b=shelf.initial.books[i],name='legacy.'+b.format;
    let bytes;
    if(b.pdfKey)bytes=await getStoredPdf(b.pdfKey);
    else{const cloned=structuredClone(b);await hydrateBookContents([cloned]);assert(!cloned.textUnavailable,'Legacy text lost');bytes=new File([cloned.content],name,{type:'text/plain'});}
    assert(bytes&&await contentFingerprint(bytes)===b.contentHash,'Legacy bytes differ: migration blocked');
    assert(await contentFingerprint(await file(name))===b.contentHash,'Fixture/source mismatch');
    rows.push({fixture:name,record:b,page:b.pdfKey?shelf.initial.pdfPositions[b.pdfKey]:shelf.initial.positions[i]});
  }
  return rows;
}
async function migrate(){
  await seedLegacy();const raw=localStorage.getItem(SHELF_KEY);
  const rows=await oldRows(),shadow=await secure.call('libraryShadow',rows);
  assert(shadow.mode==='SHADOW'&&shadow.count===2,'Shadow receipt');
  assert(localStorage.getItem(SHELF_KEY)===raw&&(await oldRows()).length===2,'Legacy rollback unavailable');
  const result=await secure.call('libraryActivate',shadow.digest);
  assert(result.mode==='ACTIVE'&&result.books.length===2,'Activation');
  assert(result.books.every((r,i)=>r.record.entryId===rows[i].record.entryId&&r.record.incarnation===rows[i].record.incarnation&&r.hash===rows[i].record.contentHash&&r.page===rows[i].page),'Migration parity');
  localStorage.setItem(stateKey,raw); // test witness only, not an authority or user migration
}
let repo,state,api;
function render(){list.replaceChildren(...state.books.map(b=>{const p=document.createElement('p');p.textContent=b.title+' · '+b.format;return p;}));}
async function openRepo(){
  repo=await createLibraryRepository(localStorage,{nativeLab:{enabled:true,secure}});
  state=repo.initial;api=createLibraryUseCases({repository:repo,getState:()=>state,applyState:s=>{state=s;render();},identity:bookIdentity,demo:{title:'Demo'},media:{}});
  render();
}
async function add(name){
  const fixture=await secure.call('libraryFixture',name),source=await file(name);
  const importer=repo.createImporter({getBooks:()=>state.books,driveIndex:()=>-1,save:()=>{throw Error('Alias disabled');},commit:api.commitImport});
  const imported=await importer.importBook(source,{fixture});
  assert(imported.contentHash===fixture.hash,'Import receipt');
  state=await repo.refresh();render();
}
async function waitFor(test){for(let i=0;i<300;i++){if(test())return;await new Promise(r=>setTimeout(r,100));}throw Error('Reader timeout');}
async function readPdf(book,at){
  reader.replaceChildren();let saved=0;
  const cleanup=mountPdfReader(reader,book.pdfKey,{page:at,savePage:p=>{saved=p;},loadFile:()=>repo.loadFile(book)});
  await waitFor(()=>reader.querySelector('canvas')?.dataset.pdfPage===String(at)&&saved===at);
  const canvas=reader.querySelector('canvas');assert(canvas.width>0&&canvas.height>0,'No actual PDF render');cleanup();
}
async function verifyBooks(){
  assert(state.books.length===4,'Native row count');
  const txt=state.books[2],pdf=state.books[3];
  const loaded=await repo.hydrateBook(txt);assert(loaded.content.includes('new synthetic text'),'Native TXT hydration');
  const nativeBytes=await repo.loadFile(pdf),fixture=await file('new.pdf');
  assert(await contentFingerprint(nativeBytes)===await contentFingerprint(fixture),'Native PDF hash');
  assert(state.pdfPositions[pdf.pdfKey]===2&&state.positions[2]===1,'Exact progress');
  await readPdf(pdf,2);
  assert(localStorage.getItem(SHELF_KEY)===localStorage.getItem(stateKey)&&(await oldRows()).length===2,'Legacy state or bytes modified');
}
async function main(){
  // Secure listener not active until native onPageFinished. Poll only initial ready receipt.
  await new Promise(r=>setTimeout(r,700));const boot=await secure.call('librarySnapshot');
  if(boot.phase==='prepare'){
    assert(boot.mode==='EMPTY','Fresh lab only');await migrate();await openRepo();
    await add('new.txt');await add('new.pdf');
    const p=state.books[3];state={...state,pdfPositions:{...state.pdfPositions,[p.pdfKey]:2}};
    await repo.persistProjection(()=>state);state=await repo.refresh();
    state={...state,positions:{...state.positions,2:1}};await repo.persistProjection(()=>state);state=await repo.refresh();
    await verifyBooks();status.textContent='PASS prepare: native import / migrated / progress';
    await secure.call('libraryTestReport','PASS prepare rows=4 pdf=2 txt=1 legacy=2');
  }else{
    assert(boot.mode==='ACTIVE'&&boot.pending===0,'Active native state after process death');await openRepo();await verifyBooks();
    status.textContent='PASS verify: reopened exact native bytes and progress';await secure.call('libraryTestReport','PASS verify rows=4 pdf=2 txt=1 legacy=2');
  }
}
main().catch(async e=>{status.textContent='FAIL '+e.message;console.error(e);try{await secure.call('libraryTestReport','FAIL vertical workflow');}catch{}});
