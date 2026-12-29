// Synthetic old-store seed and shadow transfer. No original file reconstruction.
import {createShelfStorage,planImportCommit,SHELF_KEY} from './shelf-storage.mjs';
import {requireLegacyShelf} from './native-activation-receipt.mjs';
import {decodeComic,storeComicPages,getComic} from './comic-library.mjs';
import {readLocalBook} from './local-books.mjs';
import {storeBookText,metadataOnly,hydrateBookContents,loadBookStructure} from './book-content.mjs';
import {contentFingerprint} from './content-fingerprint.mjs';
import {bookIdentity,readerRecord} from './book-identity.mjs';
import {TEXT_READER_KEY,GRAPHIC_READER_KEY} from './reader-records.mjs';
import {encodeLegacyDerived} from './legacy-derived.mjs';
import {storeCoverWithColor,getAssignedCover} from './assigned-covers.mjs';
const LEGACY_COVERS=false;
const require=(v,m)=>{if(!v)throw Error(m);};
const FIXTURES=new Map([['new.cbz','1f150aaaf14152b846943346239b1dc0304db2bfd0da4bbc81fbbc1204f7d2c1'],['small4.cbr','ea39ef567139853449f2f9723beff8be452b04f0c9ed1e786e4753c9b3fc2a26'],['small5.cbr','e27b86896cd781b2a045565b9f4ba03d9d77463171d967a9067277b974d5120d'],['new.epub','b4c26049c630d218404daea27f7fa4ff80df5b2b449f29e875725cb1c1e9d1fc']]);
const state=()=>({books:[],bookIndex:0,page:0,positions:{},pdfPositions:{},bookmarks:{},removedProgress:{},identityVersion:1});
export async function seedDerivedLegacy(storage){
 const shelf=createShelfStorage(storage);require(!shelf.damaged&&!storage.getItem(SHELF_KEY),'Fresh synthetic seed');let next=state();const texts={},graphics={};
 for(const [name,historicalHash] of FIXTURES){
  const response=await fetch('/fixtures/'+name,{cache:'no-store'});require(response.ok,'Fixture unavailable');const file=new File([await response.blob()],name);require(await contentFingerprint(file)===historicalHash,'Fixture hash');let book,record;
  if(name.endsWith('.epub')){book=await readLocalBook(file);book.textKey=await storeBookText(book.content,book.structure);const b=book.structure.blocks.find(x=>x.kind==='paragraph'&&x.text.length>=6);require(b,'EPUB semantic anchor');record={anchor:{block:b.id,offset:0},marks:[{block:b.id,offset:0}],notes:[{block:b.id,start:0,end:6,text:'Nota anterior EPUB',created:1}]};}
  else{const decoded=await decodeComic(file);book={...decoded.record,comicKey:await storeComicPages(decoded.pages)};if(LEGACY_COVERS&&name==='new.cbz'){const front=await storeCoverWithColor(decoded.pages[0].blob),back=await storeCoverWithColor(decoded.pages[1].blob);Object.assign(book,{coverFront:front.key,coverFrontColor:front.color,coverFrontKind:'assigned',coverBack:back.key,coverBackColor:back.color,coverBackKind:'assigned'});}record={index:1,mode:'ltr',double:false,brightness:1,margin:false,graphic:false};}
  delete book.embeddedCover;book.contentHash=historicalHash;next={...next,...planImportCommit(next,book)};next.books=metadataOnly(next.books);
  const saved=next.books.at(-1);next.positions[next.books.length-1]=0;(saved.comicKey?graphics:texts)[bookIdentity(saved)]=record;
 }
 shelf.save(next);storage.setItem(TEXT_READER_KEY,JSON.stringify(texts));storage.setItem(GRAPHIC_READER_KEY,JSON.stringify(graphics));
}
export async function derivedLegacyRows(storage){
 const shelf=requireLegacyShelf(createShelfStorage(storage));require(!shelf.damaged&&shelf.initial.books.length===4,'Legacy fixture catalog');const texts=JSON.parse(storage.getItem(TEXT_READER_KEY)),graphics=JSON.parse(storage.getItem(GRAPHIC_READER_KEY)),rows=[],uploads=[];
 const ids=shelf.initial.books.map(bookIdentity);require(new Set(ids).size===4&&Object.keys(texts).concat(Object.keys(graphics)).every(k=>ids.includes(k)),'Ambiguous legacy reader identity');
 for(const [i,book] of shelf.initial.books.entries()){
  const fixture=[...FIXTURES].find(([,hash])=>hash===book.contentHash)?.[0];require(fixture,'Unknown historical alias');let old;
  if(book.comicKey)old={pages:await getComic(book.comicKey)};else{const hydrated={...book};await hydrateBookContents([hydrated]);require(!hydrated.textUnavailable,'Missing legacy text');old={content:hydrated.content,structure:await loadBookStructure(book.textKey)};}
  old.covers={};if(book.coverFront)old.covers.front=await getAssignedCover(book.coverFront);if(book.coverBack)old.covers.back=await getAssignedCover(book.coverBack);
  const derived=await encodeLegacyDerived(book,old),record={...book,...(Object.keys(derived.coverManifest).length?{legacyCoverManifest:derived.coverManifest}:{}),sourceRepresentation:'legacy-derived-v1',legacyDerivedHash:derived.derivedHash};delete record.content;delete record.structure;const reader=book.comicKey?{graphic:readerRecord(graphics,book)}:{text:readerRecord(texts,book)};
  rows.push({fixture,record,page:shelf.initial.positions[i]||0,reader,size:derived.size,derivedHash:derived.derivedHash});uploads.push({record,...derived});
 }
 return {rows,uploads};
}
const pause=ms=>new Promise(r=>setTimeout(r,ms));
export async function uploadDerivedRows(secure,uploads){
 const call=async(...a)=>{await pause(180);return secure.call(...a);};
 for(const item of uploads){const ticket=await call('libraryLegacyBegin',item.record,item.size,item.derivedHash);require(/^[a-f0-9-]{36}$/.test(ticket),'Invalid migration ticket');let offset=0;
  while(offset<item.size){const bytes=item.bytes.subarray(offset,offset+12*1024);let raw='';for(const b of bytes)raw+=String.fromCharCode(b);const next=await call('libraryLegacyChunk',ticket,offset,btoa(raw));require(next===offset+bytes.length,'Chunk receipt mismatch');offset=next;}
  require(await call('libraryLegacyFinish',ticket)===true,'Derived upload unconfirmed');
 }
}
