// Explicit opt-in synthetic Android game proof, not loaded in retail or ordinary lab.
const require=(ok,msg)=>{if(!ok)throw Error(msg);};
const ordered=x=>Array.isArray(x)?x.map(ordered):x&&typeof x==='object'?Object.fromEntries(Object.keys(x).sort().map(k=>[k,ordered(x[k])])):x;
const same=(a,b)=>JSON.stringify(ordered(a))===JSON.stringify(ordered(b));
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
export async function runNativeAndroidProof(secure){
 const call=async(op,...args)=>{await sleep(150);return secure.call(op,...args);};
 const denied=async(op,...args)=>{try{await call(op,...args);}catch(error){require(['STORAGE_OPERATION_FAILED','STORAGE_DENIED'].includes(error.message),'Unproven denial '+error.message);return;}throw Error('Unexpected admission '+op);};
 const snapshot=await call('librarySnapshot');require(snapshot.mode==='ACTIVE'&&snapshot.pending===0&&snapshot.books.length===2,'Fresh proof fixture required');
 const txt=snapshot.books.find(r=>r.record.format==='txt'),pdf=snapshot.books.find(r=>r.record.format==='pdf');require(txt&&pdf,'Fixture pair');
 const b=txt.record,p=pdf.record,r=snapshot.revision,wrong=crypto.randomUUID();
 await denied('libraryRead',r,b.entryId,wrong,b.textKey);
 await denied('libraryRead',r,b.entryId,b.incarnation,p.pdfKey);
 await denied('libraryRead',r-1,b.entryId,b.incarnation,b.textKey);
 await denied('libraryReaderDelta',r,b.entryId,b.incarnation,0,'graphic',{},crypto.randomUUID());
 await denied('libraryReaderDelta',r,b.entryId,b.incarnation,0,'text',{...txt.reader.text,notes:[{block:'b0',start:12,end:5,text:'bad',created:1}]},crypto.randomUUID());
 await denied('libraryMove',r-1,b.entryId,b.incarnation,[]);
 await denied('libraryFixture','outside.txt');
 const grant=async()=>call('libraryRead',r,b.entryId,b.incarnation,b.textKey);
 const read=(token,range,query='')=>fetch('/__native_book/'+token+query,{headers:{Range:range},cache:'no-store'});
 const first=await grant();const route=await read(first.token,'bytes=0-'+(first.size-1),'?bad=1');require(route.status===404,'Query route not denied');
 const ok=await read(first.token,'bytes=0-'+(first.size-1));require(ok.status===206&&await sha(await ok.arrayBuffer())===txt.hash,'Exact read hash');
 require((await read(first.token,'bytes=0-0')).status===404,'One-use replay not denied');
 const oversize=await grant();require((await read(oversize.token,'bytes=0-'+oversize.size)).status===404,'Out-of-bound range accepted');
 const expired=await grant();await sleep(31000);require((await read(expired.token,'bytes=0-0')).status===404,'Expired range accepted');
 const unchanged=await call('librarySnapshot');require(same(snapshot,unchanged),'Negative calls changed authority');
 const marker='Nota nativa de prueba';const old=txt.reader.text,has=old.notes.some(n=>n.text===marker);
 if(!has){
  const desired={...old,notes:[...old.notes,{block:'b0',start:0,end:5,text:marker,created:2}]};const op=crypto.randomUUID();
  const args=[r,b.entryId,b.incarnation,txt.page,'text',desired,op];
  const receipt=await call('libraryReaderDelta',...args);require(receipt.revision===r+1&&receipt.opId===op,'Durable note receipt');
  const replay=await call('libraryReaderDelta',...args);require(same(receipt,replay),'Exact replay receipt mismatch');
  await denied('libraryReaderDelta',r,b.entryId,b.incarnation,txt.page,'text',{...desired,languageOverride:'en'},op);
  const actual=await call('librarySnapshot');const target=actual.books.find(x=>x.record.entryId===b.entryId);require(actual.revision===r+1&&same(target.reader.text,desired)&&same(actual.books.find(x=>x.record.entryId===p.entryId),pdf),'Durable note/collateral mismatch');
 }else require(old.notes.some(n=>n.text===marker&&n.created===2),'Cold note missing');
 const status=document.createElement('p');status.id='native-proof-result';status.textContent=has?'NATIVE_PROOF_COLD_PASS':'NATIVE_PROOF_PASS';status.style.cssText='position:fixed;top:90px;left:4px;background:#38265a;color:white;z-index:100000;pointer-events:none';document.body.append(status);
}
