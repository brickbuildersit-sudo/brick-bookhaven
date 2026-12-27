// Explicit synthetic profile only. Query committed authority after recovery and
// assert each unique entry and byte hash against the known packaged fixture.
const require=(v,msg)=>{if(!v)throw Error(msg);};
const hash=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
export async function verifyRecoveredNativeImport(secure,format='txt'){
 const snapshot=await secure.call('librarySnapshot');require(snapshot.mode==='ACTIVE'&&snapshot.pending===0,'Recovery still pending');const rows=snapshot.books;
 require([2,3,4].includes(rows.length)&&new Set(rows.map(row=>row.record.entryId)).size===rows.length&&new Set(rows.map(row=>row.hash)).size===rows.length,'Duplicate or missing rows');
 const allowed=rows.length===2?['legacy.txt','legacy.pdf']:format==='cbr'?['legacy.txt','legacy.pdf','small4.cbr',...(rows.length===4?['small5.cbr']:[])]:rows.length===3?['legacy.txt','legacy.pdf',format===true?'new.epub':'new.'+format]:['legacy.txt','legacy.pdf','new.txt','new.pdf'];
 for(const name of allowed){
  const fixture=await fetch('/fixtures/'+name,{cache:'no-store'});require(fixture.ok,'Fixture unavailable');const bytes=await fixture.arrayBuffer(),digest=await hash(bytes);const row=rows.find(x=>x.hash===digest);require(row&&row.size===bytes.byteLength,'Recovered source mismatch');
  const b=row.record,media=b.pdfKey||b.textKey||b.comicKey,grant=await secure.call('libraryRead',snapshot.revision,b.entryId,b.incarnation,media);require(grant.size===bytes.byteLength,'Grant size');const result=await fetch('/__native_book/'+grant.token,{headers:{Range:'bytes=0-'+(grant.size-1)},cache:'no-store'});require(result.status===206&&await hash(await result.arrayBuffer())===digest,'Native recovered bytes mismatch');
 }
 for(const row of rows.filter(r=>r.record.coverFront)){
  const b=row.record;require(b.coverFrontSourceHash===row.hash&&b.coverFrontSourcePage===1,'Cover source witness');
  let denied=false;try{await secure.call('libraryRead',snapshot.revision,b.entryId,crypto.randomUUID(),b.coverFront);}catch{denied=true;}require(denied,'Wrong cover owner admitted');
  const grant=await secure.call('libraryRead',snapshot.revision,b.entryId,b.incarnation,b.coverFront);require(grant.size===b.coverFrontSize,'Derived range size');
  const url='/__native_book/'+grant.token,headers={Range:'bytes=0-'+(grant.size-1)},answer=await fetch(url,{headers,cache:'no-store'});
  require(answer.status===206&&answer.headers.get('Content-Type')?.startsWith('image/png')&&await hash(await answer.arrayBuffer())===b.coverFrontHash,'Native derived bytes mismatch');
  require((await fetch(url,{headers,cache:'no-store'})).status===404,'Replayed derived grant');
 }
 const legacyTxt=rows.find(x=>x.record.title==='legacy'),legacyPdf=rows.find(x=>x.record.title==='legacy PDF fixture');require(legacyTxt?.reader.text.notes.some(n=>n.text==='Nota anterior')&&legacyTxt.reader.text.marks.length===1&&legacyPdf?.page===2,'Legacy reader state lost');
 const status=document.createElement('p');status.textContent='NATIVE_IMPORT_RECOVERY_'+rows.length;status.style.cssText='position:fixed;top:90px;left:4px;background:#38265a;color:white;z-index:100000;pointer-events:none';document.body.append(status);
}
