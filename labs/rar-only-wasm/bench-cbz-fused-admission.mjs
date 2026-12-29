// Exact synthetic archive benchmark, JS range/ZIP layer only (not Android/WebView).
import {open,stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createHash} from 'node:crypto';
import {inflateRawSync} from 'node:zlib';
import assert from 'node:assert/strict';
import {openZipRanges,ZIP_RANGE_MAX} from '../../prototype/zip-range-reader.mjs';
const file=process.argv[2];assert(file);
const size=(await stat(file)).size,expectedSha='a9e71689f1fc509a7d72d566a0fc0959872f75ac9dad3b60bb0ab9bca366fe8e';
const h=createHash('sha256');for await(const bytes of createReadStream(file))h.update(bytes);
assert.equal(size,73805267);assert.equal(h.digest('hex'),expectedSha);
class Inflate{
 constructor(cb){this.cb=cb;this.parts=[];}
 push(bytes,done){this.parts.push(Buffer.from(bytes));if(done)this.cb(inflateRawSync(Buffer.concat(this.parts)),true);}
}
const digest=entries=>createHash('sha256').update(JSON.stringify([1,size,entries.map(e=>[e.name,e.flags,e.method,e.crc,e.compressed,e.expanded,e.local,e.start])])).digest('hex');
async function run(fuseAdmission){
 let calls=0,bytesRead=0,max=0,active=0,peak=0;
 const fd=await open(file,'r');
 const source={size,async read(offset,length,{signal}={}){
  assert(Number.isInteger(offset)&&offset>=0&&Number.isInteger(length)&&length>0&&length<=ZIP_RANGE_MAX&&offset+length<=size);
  assert(!signal?.aborted);active++;peak=Math.max(peak,active);calls++;bytesRead+=length;max=Math.max(max,length);
  try{const b=Buffer.allocUnsafe(length),r=await fd.read(b,0,length,offset);assert.equal(r.bytesRead,length);return new Uint8Array(b);}finally{active--;}
 }};
 try{
  const start=performance.now();assert.deepEqual([...await source.read(0,4)],[80,75,3,4]);
  const zip=await openZipRanges(source,{Inflate,decodeName:(v,latin)=>Buffer.from(v).toString(latin?'latin1':'utf8'),fuseAdmission});
  const payloads=[];
  for(const e of zip.entries){
   const raw=await zip.readEntry(e),v=Buffer.from(raw),sha=createHash('sha256').update(v).digest('hex');
   if(e.name.endsWith('.png')){
    assert.deepEqual([...v.subarray(0,8)],[137,80,78,71,13,10,26,10]);assert.equal(v.readUInt32BE(16),1600);assert.equal(v.readUInt32BE(20),2400);
   }else assert(e.name==='ComicInfo.xml'&&v.toString().includes('QA High Count Comic'));
   payloads.push([e.name,sha]);
  }
  const entries=fuseAdmission?await zip.finishAdmission(zip.entries):zip.entries;
  return {fuseAdmission,calls,bytesRead,max,peak,ms:performance.now()-start,directoryDigest:digest(entries),payloads};
 }finally{await fd.close();}
}
const old=await run(false),fused=await run(true);
assert.equal(old.directoryDigest,'58ab1c00cc70a39c7938f06f89c627f9e45171b92a3a442056c09d329cfeb9a7');
assert.equal(fused.directoryDigest,old.directoryDigest);assert.deepEqual(fused.payloads,old.payloads);
assert.equal(old.calls,223);assert.equal(fused.calls,113);assert.equal(old.peak,1);assert.equal(fused.peak,1);
const strip=({payloads,...x})=>({...x,payloads:payloads.length});
console.log(JSON.stringify({scope:'synthetic Node ZIP transport: CRC payload hashes and PNG IHDR dimensions, not image decoding or Android latency',size,sourceSha:expectedSha,old:strip(old),fused:strip(fused),savedGrants:old.calls-fused.calls,status:'PASS'},null,2));
