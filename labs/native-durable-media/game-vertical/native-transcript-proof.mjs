// Explicit cold-state proof for the exact synthetic native transcript profile.
const require=(ok,message)=>{if(!ok)throw Error(message);};
export async function proveTranscript(secure){
 const call=async(...args)=>{await new Promise(r=>setTimeout(r,200));return secure.call(...args);};
 const initial=await call('librarySnapshot'),pdf=initial.books.find(x=>x.record.format==='pdf'),txt=initial.books.find(x=>x.record.format==='txt');require(pdf&&txt&&initial.books.length===2,'Fixture state');
 const r=initial.revision,b=pdf.record,args=[r,b.entryId,b.incarnation,b.pdfKey,pdf.hash],read=n=>call('libraryTranscriptRead',...args,n);
 const p1=await read(1),p2=await read(2);require(p1.document.sourcePage===1&&p2.document.sourcePage===2&&p2.metadata.status==='ready','Prepared PDF required');
 const denied=async(op,...values)=>{try{await call(op,...values);}catch(e){require(e.message==='STORAGE_OPERATION_FAILED'||e.message==='STORAGE_DENIED','Unproven denial '+e.message);return;}throw Error('Unexpected admission');};
 const commit=(n,result)=>call('libraryTranscriptCommit',...args,n,result.document,result.metadata);
 require((await commit(1,p1)).digest===p1.digest&&(await commit(2,p2)).digest===p2.digest,'Exact page replay');
 await denied('libraryTranscriptRead',r-1,...args.slice(1),1);
 await denied('libraryTranscriptRead',r,txt.record.entryId,txt.record.incarnation,b.pdfKey,pdf.hash,1);
 await denied('libraryTranscriptRead',r,b.entryId,crypto.randomUUID(),b.pdfKey,pdf.hash,1);
 await denied('libraryTranscriptRead',r,b.entryId,b.incarnation,txt.record.textKey,pdf.hash,1);
 await denied('libraryTranscriptRead',r,b.entryId,b.incarnation,b.pdfKey,'0'.repeat(64),1);
 await denied('libraryTranscriptCommit',...args,2,{...p2.document,sourcePage:1},p2.metadata);
 await denied('libraryTranscriptCommit',...args,2,{...p2.document,blocks:[{...p2.document.blocks[0],text:'forged'}]},p2.metadata);
 await denied('libraryTranscriptCommit',...args,2,p2.document,{...p2.metadata,charCount:0});
 await denied('libraryTranscriptCommit',...args,0,p2.document,p2.metadata);
 const after=await call('librarySnapshot');require(JSON.stringify(initial)===JSON.stringify(after),'Collateral mutation');
 require((await read(1)).digest===p1.digest&&(await read(2)).digest===p2.digest,'Receipt changed');
 const status=document.createElement('p');status.textContent='NATIVE_TRANSCRIPT_PROOF_PASS';status.style.cssText='position:fixed;top:90px;left:4px;background:#38265a;color:white;z-index:100000;pointer-events:none';document.body.append(status);
}
