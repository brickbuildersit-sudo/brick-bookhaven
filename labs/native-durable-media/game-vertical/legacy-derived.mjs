// Explicit bounded synthetic migration contract. Derived bytes are never named
// or hashed as an original CBR/CBZ/EPUB. No persistent IO in this module.
const LIMIT=512*1024,UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,HASH=/^[0-9a-f]{64}$/;
const require=(v,m)=>{if(!v)throw Error(m);};
const encoder=new TextEncoder(),decoder=new TextDecoder('utf-8',{fatal:true});
const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
const exact=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
function keys(o,fields){require(o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===fields.length&&fields.every(k=>Object.hasOwn(o,k)),'Derived schema mismatch');}
function text(v,max){require(typeof v==='string'&&encoder.encode(v).length<=max,'Text bound');return v;}
function dimension(n){require(Number.isInteger(n)&&n>0&&n<=4096,'Page dimension');return n;}
function base64(bytes){let out='';for(let i=0;i<bytes.length;i+=8192)out+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(out);}
function raw64(s){require(typeof s==='string'&&s.length<=LIMIT*2&&/^[A-Za-z0-9+/]+={0,2}$/.test(s),'Page bytes');return Uint8Array.from(atob(s),c=>c.charCodeAt(0));}
function identity(book){require(UUID.test(book?.entryId)&&UUID.test(book?.incarnation)&&HASH.test(book?.contentHash)&&['cbz','cbr','epub'].includes(book.format),'Legacy identity');return {entryId:book.entryId,incarnation:book.incarnation,originalFormat:book.format,historicalHash:book.contentHash};}
function semantic(content,structure){
 text(content,128*1024);keys(structure,['version','format','blocks','chapters','length']);require(structure.version===1&&structure.format==='epub'&&Array.isArray(structure.blocks)&&structure.blocks.length<=128&&Array.isArray(structure.chapters)&&structure.chapters.length<=128,'Reflow schema');
 let offset=0;const ids=new Set();for(const b of structure.blocks){keys(b,['id','kind','text','sourcePage','chapter','offset','sourceRef']);require(!ids.has(b.id)&&text(b.id,128)&&['heading','paragraph','note','annotation','page-number','running-header','running-footer'].includes(b.kind)&&b.offset===offset,'Reflow block order');ids.add(b.id);offset+=text(b.text,32*1024).length+2;require(b.sourcePage===null||Number.isInteger(b.sourcePage)&&b.sourcePage>0,'Source page');require(b.chapter===null||typeof b.chapter==='string','Chapter');require(b.sourceRef===null||typeof b.sourceRef==='string','Source ref');}
 require(offset===structure.length,'Structure length');for(const c of structure.chapters){keys(c,['id','title']);require(ids.has(c.id)&&text(c.title,4096),'Chapter identity');}
 return {content,structure};
}
function imageMagic(raw,mime){
 return mime==='image/png'?raw.length>=8&&[137,80,78,71,13,10,26,10].every((x,i)=>raw[i]===x):mime==='image/jpeg'?raw.length>=3&&raw[0]===255&&raw[1]===216&&raw[2]===255:mime==='image/webp'&&raw.length>=12&&String.fromCharCode(...raw.slice(0,4))==='RIFF'&&String.fromCharCode(...raw.slice(8,12))==='WEBP';
}
async function verifyImage(blob,width,height,raw){
 require(imageMagic(raw,blob.type),'Decoded MIME mismatch');const bitmap=await createImageBitmap(blob);try{require(bitmap.width===width&&bitmap.height===height,'Decoded dimensions mismatch');}finally{bitmap.close();}
}
async function pageRecord(page,i){
 const {blob}=page;require(blob instanceof Blob&&['image/png','image/jpeg','image/webp'].includes(blob.type)&&blob.size>0&&blob.size<=LIMIT,'Decoded page bound');
 const width=dimension(page.width),height=dimension(page.height);require(width*height<=4_194_304,'Pixel bound');const raw=new Uint8Array(await blob.arrayBuffer());await verifyImage(blob,width,height,raw);
 return {ordinal:i+1,name:text(page.name||'',256),width,height,mime:blob.type,size:raw.length,sha256:await sha(raw),bytes:base64(raw)};
}
async function coverRecord(blob,key){
 require(UUID.test(key)&&blob instanceof Blob&&blob.type==='image/jpeg'&&blob.size>0&&blob.size<=350*1024,'Historical cover');const bitmap=await createImageBitmap(blob);let width,height;try{width=dimension(bitmap.width);height=dimension(bitmap.height);require(width<=480&&height<=660,'Normalized cover dimensions');}finally{bitmap.close();}
 const raw=new Uint8Array(await blob.arrayBuffer());await verifyImage(blob,width,height,raw);return {key,width,height,mime:blob.type,size:raw.length,sha256:await sha(raw),bytes:base64(raw)};
}
async function encodeCovers(book,covers){
 const out={};for(const role of ['front','back']){const key=book[role==='front'?'coverFront':'coverBack'];if(key){require(covers?.[role],'Missing historical cover');out[role]=await coverRecord(covers[role],key);}else require(!covers?.[role],'Unexpected cover');}
 return out;
}
async function decodeCovers(book,value){
 const expected=['front','back'].filter(role=>book[role==='front'?'coverFront':'coverBack']);if(!expected.length){require(!value,'Unexpected covers');return {};}
 keys(value,expected);const covers={};for(const role of expected){const p=value[role];keys(p,['key','width','height','mime','size','sha256','bytes']);const key=book[role==='front'?'coverFront':'coverBack'],raw=raw64(p.bytes);require(p.key===key&&p.mime==='image/jpeg'&&p.size===raw.length&&p.size>0&&p.size<=350*1024&&await sha(raw)===p.sha256&&base64(raw)===p.bytes,'Historical cover hash');const w=dimension(p.width),h=dimension(p.height);require(w<=480&&h<=660,'Cover dimensions');const blob=new Blob([raw],{type:p.mime});await verifyImage(blob,w,h,raw);covers[role]=blob;}
 return covers;
}
export async function encodeLegacyDerived(book,{pages,content,structure,covers}){
 const id=identity(book);let body,kind;
 if(book.comicKey){require(UUID.test(book.comicKey)&&!book.textKey&&Array.isArray(pages)&&pages.length>0&&pages.length<=4,'Legacy comic bound');let total=0;const records=[];for(const [i,page] of pages.entries()){total+=page.blob?.size||0;require(total<=LIMIT,'Decoded bytes bound');records.push(await pageRecord(page,i));}kind='decoded-pages';body={pages:records};}
 else{require(book.format==='epub'&&UUID.test(book.textKey),'Legacy reflow only');kind='semantic-text';body=semantic(content,structure);}
 const legacyCovers=await encodeCovers(book,covers),coverManifest=Object.fromEntries(Object.entries(legacyCovers).map(([role,{key,sha256,size}])=>[role,{key,sha256,size}]));
 const envelope={version:1,representation:'legacy-derived-v1',kind,...id,...body,...(Object.keys(legacyCovers).length?{covers:legacyCovers}:{})},bytes=encoder.encode(JSON.stringify(canonical(envelope)));require(bytes.length<=LIMIT,'Derived envelope bound');
 return {bytes,derivedHash:await sha(bytes),size:bytes.length,kind,historicalHash:id.historicalHash,coverManifest};
}
export async function decodeLegacyDerived(book,bytes,expectedHash){
 require(bytes instanceof Uint8Array&&bytes.length>0&&bytes.length<=LIMIT&&HASH.test(expectedHash)&&await sha(bytes)===expectedHash,'Derived hash mismatch');
 const source=decoder.decode(bytes),value=JSON.parse(source);require(JSON.stringify(canonical(value))===source,'Noncanonical or duplicate/malformed payload');
 const id=identity(book);require(value.version===1&&value.representation==='legacy-derived-v1'&&Object.keys(id).every(k=>value[k]===id[k]),'Derived provenance mismatch');
 const covers=await decodeCovers(book,value.covers),common=['version','representation','kind',...Object.keys(id),...(value.covers?['covers']:[])];
 if(value.kind==='semantic-text'){keys(value,[...common,'content','structure']);require(book.format==='epub'&&UUID.test(book.textKey)&&!book.comicKey,'Reflow identity');return {...semantic(value.content,value.structure),covers};}
 keys(value,[...common,'pages']);require(value.kind==='decoded-pages'&&UUID.test(book.comicKey)&&!book.textKey&&Array.isArray(value.pages)&&value.pages.length>0&&value.pages.length<=4,'Decoded pages schema');
 const pages=[];for(const [i,p] of value.pages.entries()){keys(p,['ordinal','name','width','height','mime','size','sha256','bytes']);const raw=raw64(p.bytes);require(p.ordinal===i+1&&p.size===raw.length&&HASH.test(p.sha256)&&await sha(raw)===p.sha256&&base64(raw)===p.bytes&&['image/png','image/jpeg','image/webp'].includes(p.mime),'Page hash or order mismatch');const blob=new Blob([raw],{type:p.mime});const width=dimension(p.width),height=dimension(p.height);require(width*height<=4_194_304,'Pixel bound');await verifyImage(blob,width,height,raw);pages.push({name:text(p.name,256),width,height,blob});}
 return {pages,covers};
}
