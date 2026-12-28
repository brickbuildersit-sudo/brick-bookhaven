import test from 'node:test';
import assert from 'node:assert/strict';
import {deflateRawSync,inflateRawSync} from 'node:zlib';
import {crc32Zip,inspectZip} from '../../prototype/zip-preflight-r49.mjs';
import {openZipRanges,blobZipSource,ZIP_RANGE_MAX} from '../../prototype/zip-range-reader.mjs';

class TestInflate {
 constructor(cb){this.cb=cb;this.parts=[];}
 push(data,last){this.parts.push(Buffer.from(data));if(last)this.cb(inflateRawSync(Buffer.concat(this.parts)),true);}
}
const codec={Inflate:TestInflate,decodeName:(v,latin)=>Buffer.from(v).toString(latin?'latin1':'utf8')};
function zip(items){
 const parts=[],central=[];let offset=0;
 for(const {name,data,method=0} of items){
  const n=Buffer.from(name),raw=Buffer.from(data),payload=method?deflateRawSync(raw):raw,crc=crc32Zip(raw),h=Buffer.alloc(30),c=Buffer.alloc(46);
  h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(2048,6);h.writeUInt16LE(method,8);h.writeUInt32LE(crc,14);h.writeUInt32LE(payload.length,18);h.writeUInt32LE(raw.length,22);h.writeUInt16LE(n.length,26);
  c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,6);c.writeUInt16LE(2048,8);c.writeUInt16LE(method,10);c.writeUInt32LE(crc,16);c.writeUInt32LE(payload.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
  parts.push(h,n,payload);central.push(c,n);offset+=h.length+n.length+payload.length;
 }
 const directory=Buffer.concat(central),end=Buffer.alloc(22);
 end.writeUInt32LE(0x06054b50);end.writeUInt16LE(items.length,8);end.writeUInt16LE(items.length,10);end.writeUInt32LE(directory.length,12);end.writeUInt32LE(offset,16);
 return Buffer.concat([...parts,directory,end]);
}
const source=(bytes,calls=[])=>({size:bytes.length,async read(offset,length){calls.push({offset,length});return bytes.subarray(offset,offset+length)}});
const sample=()=>zip([{name:'carpeta/ñ-1.png',data:Buffer.alloc(5*1024*1024,73)},{name:'2.png',data:Buffer.alloc(750000,33),method:8}]);
test('bounded range parser: actual metadata parity, stored and deflated content, range cap',async()=>{
 const bytes=sample(),calls=[],reader=await openZipRanges(source(bytes,calls),codec),expected=inspectZip(bytes);
 assert.deepEqual(reader.entries.map(({crc,compressed,expanded,method})=>({crc,compressed,expanded,method})),expected);
 assert.deepEqual(reader.entries.map(e=>e.name),['carpeta/ñ-1.png','2.png']);
 assert.equal((await reader.readEntry(reader.entries[0])).length,5*1024*1024);assert.deepEqual(Buffer.from(await reader.readEntry(reader.entries[1])),Buffer.alloc(750000,33));
 assert(calls.every(c=>c.length<=ZIP_RANGE_MAX));assert(!calls.some(c=>c.length===bytes.length));
});
test('fails closed: path/name mismatch, encryption, duplicate entry, truncation, short range, payload CRC',async()=>{
 const bytes=sample(),duplicate=zip([{name:'x.png',data:'A'},{name:'x.png',data:'B'}]);
 await assert.rejects(openZipRanges(source(duplicate),codec));
 await assert.rejects(openZipRanges(source(bytes.subarray(0,-1)),codec));
 const mismatch=Buffer.from(bytes);mismatch[30]^=1;await assert.rejects(openZipRanges(source(mismatch),codec));
 const encrypted=Buffer.from(bytes);const central=encrypted.readUInt32LE(encrypted.length-6);encrypted.writeUInt16LE(2049,central+8);await assert.rejects(openZipRanges(source(encrypted),codec));
 await assert.rejects(openZipRanges({size:bytes.length,read:async()=>new Uint8Array(1)},codec));
 const bad=Buffer.from(bytes);bad[80]^=1;const r=await openZipRanges(source(bad),codec);await assert.rejects(r.readEntry(r.entries[0]));
 await assert.rejects(r.readEntry({...r.entries[0]}));
});
test('one entry at a time, cancellation, and blob range source',async()=>{
 const bytes=sample(),controller=new AbortController();const r=await openZipRanges(blobZipSource(new Blob([bytes])),{...codec,signal:controller.signal});
 const first=r.readEntry(r.entries[0]);await assert.rejects(r.readEntry(r.entries[1]));controller.abort();await assert.rejects(first);await assert.rejects(r.readEntry(r.entries[1]));
});


test('coalesced central and local headers preserve exact 1000-entry metadata and bounded reads',async()=>{
 const items=Array.from({length:1000},(_,i)=>({name:'folder/'+String(i).padStart(4,'0')+'-'+('n'.repeat(85))+'.png',data:Buffer.alloc(i%29+1,i%256)}));
 const bytes=zip(items),calls=[],reader=await openZipRanges(source(bytes,calls),codec),expected=inspectZip(bytes);
 assert.deepEqual(reader.entries.map(({crc,compressed,expanded,method})=>({crc,compressed,expanded,method})),expected);
 assert.deepEqual(reader.entries.map(e=>e.name),items.map(x=>x.name));assert(calls.length<=12,JSON.stringify(calls));
 assert(calls.every(c=>c.length<=ZIP_RANGE_MAX));assert(!calls.some(c=>c.length===bytes.length));
 assert.deepEqual(Buffer.from(await reader.readEntry(reader.entries[999])),items[999].data);
});
test('coalesced local validation still rejects genuine overlapping local ranges and preserves reversed central order',async()=>{
 const embedded=zip([{name:'b.png',data:'B'}]),embeddedLocal=embedded.subarray(0,embedded.readUInt32LE(embedded.length-6));
 const malicious=zip([{name:'a.png',data:embeddedLocal},{name:'b.png',data:'B'}]),central=malicious.readUInt32LE(malicious.length-6);
 malicious.writeUInt32LE(30+Buffer.byteLength('a.png'),central+46+Buffer.byteLength('a.png')+42);
 await assert.rejects(openZipRanges(source(malicious),codec));
 const normal=zip([{name:'a.png',data:'A'},{name:'b.png',data:'B'}]),dir=normal.readUInt32LE(normal.length-6),block=46+5;
 const reversed=Buffer.concat([normal.subarray(0,dir),normal.subarray(dir+block,dir+2*block),normal.subarray(dir,dir+block),normal.subarray(dir+2*block)]);
 const reader=await openZipRanges(source(reversed),codec);assert.deepEqual(reader.entries.map(e=>e.name),['b.png','a.png']);assert.equal(Buffer.from(await reader.readEntry(reader.entries[0])).toString(),'B');
 const extra=Buffer.from(normal);extra.writeUInt16LE(65535,28);await assert.rejects(openZipRanges(source(extra),codec));
});
