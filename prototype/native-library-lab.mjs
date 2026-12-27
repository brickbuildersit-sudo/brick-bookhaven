// G05 explicit LAB adapter only. No global capability discovery or fallback.
import {createBookImporter} from './library-import.mjs';
import {planImportCommit} from './shelf-storage.mjs';
import {readLocalBook} from './local-books.mjs';
import {metadataOnly} from './book-content.mjs';
import {createMutationCoordinator} from './library-mutation.mjs';
import {createBookHydrator} from './book-hydrator.mjs';
const UUID=/^[a-f0-9-]{36}$/;
const sha=/^[a-f0-9]{64}$/;
const mediaKey=b=>b.pdfKey||b.textKey;
const assert=(value,message)=>{if(!value)throw Error(message);};

export async function createNativeLibraryLab({enabled,secure,storage,locks=globalThis.navigator?.locks,fetcher=fetch}){
  assert(enabled===true&&typeof secure?.call==='function','Explicit native LAB only');
  const coordinator=createMutationCoordinator(locks);
  let snapshot,projection,blocked,staged=null;
  async function refresh(){
    const r=await secure.call('librarySnapshot');
    assert(r?.mode==='ACTIVE'&&Number.isSafeInteger(r.revision)&&Array.isArray(r.books)&&r.books.length<=20,'Native authority unavailable');
    const books=r.books.map(row=>{
      assert(UUID.test(row.record?.entryId)&&UUID.test(row.record?.incarnation)&&UUID.test(mediaKey(row.record))&&sha.test(row.hash)&&Number.isSafeInteger(row.size),'Invalid native receipt');
      return {...row.record,nativeSize:row.size,nativeSha:row.hash};
    });
    const positions={},pdfPositions={};
    books.forEach((book,i)=>{const at=r.books[i].page;positions[i]=at;if(book.pdfKey)pdfPositions[book.pdfKey]=at;});
    snapshot=r;projection={books,bookIndex:0,page:positions[0]||0,positions,pdfPositions,bookmarks:{},removedProgress:{},identityVersion:1,mutationRevision:r.revision};
    return projection;
  }
  await refresh();
  const initial=projection;
  const runMutation=action=>coordinator.run(token=>{if(blocked)throw blocked;return action(token);});
  function strip(book){const {nativeSize,nativeSha,...record}=metadataOnly([book])[0];return record;}
  async function persist(state,token){
    coordinator.assertHeld(token);if(blocked)throw blocked;
    try{
      const previous=projection.books;
      if(staged&&state.books.length===previous.length+1){
        const record=strip(state.books.at(-1));
        assert(staged.file&&record.contentHash===staged.fixture.hash,'Source fingerprint mismatch');
        const page=record.pdfKey?(state.pdfPositions[record.pdfKey]||1):(state.positions[state.books.length-1]||0);
        await secure.call('libraryImport',snapshot.revision,record,staged.fixture.token,page);
      }else{
        assert(state.books.length===previous.length&&state.books.every((b,i)=>JSON.stringify(strip(b))===JSON.stringify(strip(previous[i]))),'LAB only supports progress/import');
        const changes=previous.flatMap((b,i)=>{
          const at=b.pdfKey?(state.pdfPositions[b.pdfKey]??1):(state.positions[i]??0);
          return at===snapshot.books[i].page?[]:[{entry:b.entryId,incarnation:b.incarnation,page:at}];
        });
        assert(changes.length<=1,'One progress update per transaction');
        if(changes.length){const item=changes[0];await secure.call('libraryProgress',snapshot.revision,item.entry,item.incarnation,item.page);}
      }
      return await refresh();
    }catch(error){blocked=error;throw error;}
  }
  async function loadFile(book){
    assert(book&&UUID.test(book.entryId)&&UUID.test(mediaKey(book))&&book.nativeSize>0&&book.nativeSize<=4*1024*1024,'Unsupported native LAB source');
    const grant=await secure.call('libraryRead',snapshot.revision,book.entryId,mediaKey(book));
    assert(UUID.test(grant?.token)&&grant.size===book.nativeSize,'Bad native read ticket');
    const response=await fetcher('/__native_book/'+grant.token,{headers:{Range:'bytes=0-'+(grant.size-1)},cache:'no-store'});
    assert(response.status===206&&response.headers.get('Content-Range')==='bytes 0-'+(grant.size-1)+'/'+grant.size,'Native range missing');
    const blob=await response.blob();assert(blob.size===grant.size,'Truncated native bytes');
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),b=>b.toString(16).padStart(2,'0')).join('');
    assert(digest===book.nativeSha,'Native read hash mismatch');
    return new File([blob],book.title+'.'+book.format,{type:blob.type});
  }
  const hydrator=createBookHydrator(async books=>{
    const book=books[0],parsed=await readLocalBook(await loadFile(book));
    book.content=parsed.content;book.structure=parsed.structure;return books;
  });
  const service={
    readLocalBook,storePdf:async(file,key)=>key,storeBookText:async(content,structure,key)=>key,
    persistPdfCoverPair:async()=>({warnings:['Cubiertas deshabilitadas en este laboratorio.']}),
    importComic:async()=>{throw Error('LAB: no comics');},importImageEpub:async()=>{throw Error('LAB: no EPUB');},
  };
  function createImporter(options){
    const journal={begin:()=>({keys:{pdfKey:crypto.randomUUID(),textKey:crypto.randomUUID()}}),inspect:()=> 'unknown',retain:()=>{},finish:()=>true};
    const importer=createBookImporter({...options,services:service,journal,mutate:runMutation,onUncertainCommit:reason=>{blocked=reason;}});
    return {recover:async()=>{await refresh();return {recovered:0,blocked:false}},importBook:async(file,{fixture,...rest}={})=>{
      assert(!staged&&fixture&&UUID.test(fixture.token)&&['txt','pdf'].includes(fixture.kind)&&file.size===fixture.size,'Native fixture token required');
      staged={file,fixture};try{return await importer(file,rest);}finally{staged=null;}
    }};
  }
  return {initial,damaged:false, get recoveryRequired(){return blocked?.message||null;},hydrateBook:hydrator.hydrate,persist,runMutation,
    persistProjection:getState=>runMutation(token=>persist(getState(),token)),blockWrites:error=>{blocked=error;},
    stageImport:planImportCommit,stageRemoval:()=>{throw Error('LAB removal disabled');},collectRemoved:async()=>false,
    createImporter,loadFile,refresh};
}
