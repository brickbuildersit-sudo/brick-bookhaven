// Exact synthetic receipt, read-only diagnostic. Caller must first prove AVD,
// zero accounts, approved package and localhost CDP exact appassets page.
// No native calls, no secret/book identifiers returned, no direct state seeding.
const pins=Object.freeze({
 pdf:{source:'449c6bcbbb36d5da66da51c5ec3b5f9c94d6a8a82cfeec52d86b884ff0338496',stored:'449c6bcbbb36d5da66da51c5ec3b5f9c94d6a8a82cfeec52d86b884ff0338496',bytes:946,db:'bookhaven-library-r12',store:'pdf-sources',field:'pdfKey',title:'new PDF fixture'},
 txt:{source:'799e45afabd1656d81a11d2e780d776f5452ba9e1c0b02fa90847f44222e9e46',stored:'f4c56ff99c6bef434c2fb7954dfc5dfcf0e6f56711971c7f11b0c8447864b782',bytes:10501,db:'bookhaven-library-text-v1',store:'book-text',field:'textKey',title:'new'}
});
const demoHash='f4ef4f55497bbd48089e5a3cf21bca81d524644d48ec523d8f49d1691a9ee4c8';
const key='bookhaven-lab-state';
function require(ok,msg){if(!ok)throw Error(msg)}
async function digest(raw,win){const data=await win.crypto.subtle.digest('SHA-256',raw);return [...new Uint8Array(data)].map(x=>x.toString(16).padStart(2,'0')).join('');}
export async function receipt(format,win=window){
 const p=pins[format];require(p,'BAD_FORMAT');
 require(win.location.href==='https://appassets.androidplatform.net/prototype/index.html','WRONG_ORIGIN');
 const raw=win.localStorage.getItem(key);require(typeof raw==='string'&&raw.length<=2_000_000,'SHELF_ABSENT');
 const shelf=JSON.parse(raw);require(Array.isArray(shelf.books)&&shelf.books.length===2,'EXPECTED_DEMO_PLUS_ONE_FIXTURE');
 const demo=shelf.books.filter(b=>b.title==='El búho de la luna'&&!b.format&&!b.textKey&&!b.pdfKey&&typeof b.content==='string');
 require(demo.length===1&&await digest(new TextEncoder().encode(demo[0].content),win)===demoHash,'DEMO_DRIFT');
 const rows=shelf.books.filter(b=>b.format===format&&b.contentHash===p.source&&b.title===p.title);
 require(rows.length===1&&/^[a-f0-9-]{36}$/i.test(rows[0][p.field]||''),'EXACT_IMPORT_RECORD_MISSING');
 const row=rows[0];require(!row.driveId&&(!row.driveIds||!row.driveIds.length),'REMOTE_RECORD_FORBIDDEN');
 require(typeof win.indexedDB.databases==='function','READ_ONLY_DATABASE_ENUM_UNAVAILABLE');
 const dbs=await win.indexedDB.databases();require(dbs.filter(x=>x.name===p.db&&x.version===1).length===1,'EXACT_DATABASE_ABSENT');
 // Do not create a DB if it disappears after enumeration; abort upgrade.
 const db=await new Promise((ok,fail)=>{const r=win.indexedDB.open(p.db);r.onupgradeneeded=()=>{r.transaction.abort();fail(Error('DATABASE_CREATION_REFUSED'));};r.onerror=()=>fail(Error('OPEN_FAILED'));r.onblocked=()=>fail(Error('OPEN_BLOCKED'));r.onsuccess=()=>ok(r.result);});
 try{
  require(db.version===1&&db.objectStoreNames.contains(p.store),'STORE_MISMATCH');
  const result=await new Promise((ok,fail)=>{const tx=db.transaction(p.store,'readonly');const store=tx.objectStore(p.store),request=store.get(row[p.field]),count=store.count();tx.oncomplete=()=>ok({value:request.result,count:count.result});tx.onabort=tx.onerror=()=>fail(Error('READ_ONLY_FAILED'));});
  require(result.count===1,'EXACT_ONE_STORED_INPUT_REQUIRED');
  const bytes=format==='pdf'?(result.value instanceof win.Blob?new Uint8Array(await result.value.arrayBuffer()):null):new TextEncoder().encode(typeof result.value==='string'?result.value:typeof result.value?.content==='string'?result.value.content:'');
  require(bytes&&bytes.byteLength===p.bytes&&await digest(bytes,win)===p.stored,'STORED_PAYLOAD_MISMATCH');
  require(win.localStorage.getItem(key)===raw,'SHELF_CHANGED_DURING_READ');
  return {scope:'synthetic read-only receipt',status:'PASS',format,sourceSha256:p.source,storedSha256:p.stored,storedBytes:p.bytes,fixtureRows:1,builtInDemoRows:1,storedRows:1};
 }finally{db.close();}
}
