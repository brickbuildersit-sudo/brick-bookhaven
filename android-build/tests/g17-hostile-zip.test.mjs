import test from 'node:test';import assert from 'node:assert/strict';
import {inspectZip,crc32Zip,verifyZipOutput} from '../../prototype/zip-preflight-r49.mjs';
function fixture(){const name=new TextEncoder().encode('synthetic.png'),payload=new Uint8Array([1,2,3]),start=30+name.length,central=start+payload.length,eocd=central+46+name.length;
 const bytes=new Uint8Array(eocd+22),v=new DataView(bytes.buffer),w16=(i,x)=>v.setUint16(i,x,true),w32=(i,x)=>v.setUint32(i,x,true),crc=crc32Zip(payload);
 w32(0,0x04034b50);w16(4,20);w32(14,crc);w32(18,payload.length);w32(22,payload.length);w16(26,name.length);bytes.set(name,30);bytes.set(payload,start);
 w32(central,0x02014b50);w16(central+4,20);w16(central+6,20);w32(central+16,crc);w32(central+20,payload.length);w32(central+24,payload.length);w16(central+28,name.length);bytes.set(name,central+46);
 w32(eocd,0x06054b50);w16(eocd+8,1);w16(eocd+10,1);w32(eocd+12,eocd-central);w32(eocd+16,central);
 return {bytes,v,w16,w32,central,eocd,payload};
}
test('G17-ZIP01 reject encryption/multidisk/ZIP64/mismatched header/oversized directory/truncation',()=>{
 const clean=fixture();const entries=inspectZip(clean.bytes);assert.equal(entries[0].expanded,3);verifyZipOutput(clean.payload,entries[0]);assert.throws(()=>verifyZipOutput(new Uint8Array([1,2,9]),entries[0]));
 for(const edit of [f=>{f.w16(f.central+8,1);f.w16(6,1);},f=>f.w16(f.eocd+4,1),f=>f.w32(f.central+20,0xffffffff),f=>f.w16(f.central+10,8),f=>f.w16(f.eocd+10,1601),f=>f.w32(f.central+42,f.central),f=>{f.bytes[f.central+46]^=1},f=>f.w32(18,99)]){const f=fixture();edit(f);assert.throws(()=>inspectZip(f.bytes));}
 assert.throws(()=>inspectZip(clean.bytes.slice(0,-1)));assert.throws(()=>inspectZip(clean.bytes,{maxEntries:0}));
});
