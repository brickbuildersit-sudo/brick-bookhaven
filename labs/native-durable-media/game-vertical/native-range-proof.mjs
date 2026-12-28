import {LARGE_PROFILE} from './native-large-profile.mjs';
// Exact synthetic CBZ cold-runtime proof only; no game state writes.
const insist=(condition,message)=>{if(!condition)throw Error(message);};
export async function verifyNativeRanges(secure){
 const s=await secure.call('librarySnapshot'),row=s.books.find(r=>r.record.format===LARGE_PROFILE.kind&&r.size===LARGE_PROFILE.size)||s.books.find(r=>r.record.format==='cbz');if(!row)return;
 const b=row.record,pdf=b.format==='pdf',media=pdf?b.pdfKey:b.comicKey,owner=[s.revision,b.entryId,b.incarnation,media];
 const pace=()=>new Promise(resolve=>setTimeout(resolve,160));
 async function call(op,...args){await pace();return secure.call(op,...args);}
 async function denied(op,...args){let reject=false;try{await call(op,...args);}catch{reject=true;}insist(reject,'Unexpected range admission');}
 const count=b.metadata.pages;insist(count===2||count===LARGE_PROFILE.pages,'Admitted page count');
 const invalid={...(row.reader.graphic||{}),index:count,mode:'ltr',double:false,brightness:1};
 await denied('libraryReaderDelta',s.revision,b.entryId,b.incarnation,pdf?count+1:0,'graphic',invalid,crypto.randomUUID());
 insist(JSON.stringify(await secure.call('librarySnapshot'))===JSON.stringify(s),'Invalid page changed native authority');
 if(!pdf&&count===LARGE_PROFILE.pages){
  const before=await call('libraryComicIndexRead',...owner),expected={version:1,directoryDigest:LARGE_PROFILE.directoryDigest,dimensions:Array.from({length:LARGE_PROFILE.pages},()=>[LARGE_PROFILE.width,LARGE_PROFILE.height])};
  await denied('libraryComicIndexRead',s.revision,b.entryId,crypto.randomUUID(),media);
  await denied('libraryComicIndexWrite',s.revision+1,b.entryId,b.incarnation,media,expected);
  await denied('libraryComicIndexWrite',...owner,{...expected,directoryDigest:'0'.repeat(64)});
  await denied('libraryComicIndexWrite',...owner,{...expected,dimensions:expected.dimensions.slice(1)});
  await denied('libraryComicIndexWrite',...owner,{...expected,dimensions:[[LARGE_PROFILE.width+1,LARGE_PROFILE.height],...expected.dimensions.slice(1)]});
  const after=await call('libraryComicIndexRead',...owner);insist(JSON.stringify(after)===JSON.stringify(before),'Invalid index changed cache');
  insist(JSON.stringify(await call('librarySnapshot'))===JSON.stringify(s),'Invalid index changed authority');console.info('BH_COMIC_INDEX_NEGATIVES_PASS cache='+Boolean(after));
 }
 const source=await call('libraryOpenSourceRange',...owner);
 insist(source.rawSha===row.hash&&source.fingerprint===b.contentHash&&source.size===row.size,'Native source proof');
 const read=(token,range)=>fetch('/__native_range/'+token,{headers:{Range:range},cache:'no-store'});
 async function deniedRead(token,range){try{insist((await read(token,range)).status===404,'Denied range returned content');}catch(error){if(!(error instanceof TypeError&&/fetch|network/i.test(error.message)))throw error;}}
 try{
  await denied('libraryIssueSourceRange',source.handle,s.revision,b.entryId,crypto.randomUUID(),media,0,4);
  await denied('libraryIssueSourceRange',source.handle,...owner,source.size,1);
  const wrong=await call('libraryIssueSourceRange',source.handle,...owner,0,4);
  await deniedRead(wrong.token,'bytes=1-4');
  await deniedRead(wrong.token,'bytes=0-3');
  const exact=await call('libraryIssueSourceRange',source.handle,...owner,0,4),response=await read(exact.token,'bytes=0-3');
  insist(response.status===206&&response.headers.get('Content-Range')===`bytes 0-3/${row.size}`,'Exact range missing');
  const bytes=new Uint8Array(await response.arrayBuffer());insist(bytes.length===4&&(pdf?bytes.join(',')==='37,80,68,70':bytes[0]===80&&bytes[1]===75),'Source magic');
  await deniedRead(exact.token,'bytes=0-3');
  const shifted=await call('libraryIssueSourceRange',source.handle,...owner,1,3),shiftedResponse=await read(shifted.token,'bytes=1-3');
  insist(shiftedResponse.status===206&&shiftedResponse.headers.get('Content-Range')===`bytes 1-3/${row.size}`,'Exact shifted range missing');
  const shiftedBytes=new Uint8Array(await shiftedResponse.arrayBuffer());insist(shiftedBytes.join(',')===(pdf?'80,68,70':'75,3,4'),'Shifted source bytes differ');
  await deniedRead(shifted.token,'bytes=1-3');
  const pending=await call('libraryIssueSourceRange',source.handle,...owner,0,4);
  insist(await call('libraryCloseSourceRange',source.handle)===true,'Lease not closed');
  await deniedRead(pending.token,'bytes=0-3');
  const fresh=await call('libraryOpenSourceRange',...owner);insist(fresh.handle!==source.handle,'Source handle reused');
  await denied('libraryCancelSourceRange',s.revision,b.entryId,crypto.randomUUID(),media);const cancellable=await call('libraryIssueSourceRange',fresh.handle,...owner,0,4);
  insist(await call('libraryCancelSourceRange',...owner)===true,'Exact owner cancellation failed');await deniedRead(cancellable.token,'bytes=0-3');insist(await call('libraryCancelSourceRange',...owner)===true,'Cancel replay failed');
 }catch(error){await call('libraryCloseSourceRange',source.handle).catch(()=>{});throw error;}
 const proof=document.createElement('p');proof.textContent='NATIVE_RANGE_NEGATIVES_PASS';proof.style.cssText='position:fixed;top:90px;left:4px;font-size:11px;z-index:999999;color:white;background:black;pointer-events:none';document.body.append(proof);
}
