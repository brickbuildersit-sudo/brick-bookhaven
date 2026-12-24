import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectZip,verifyZipOutput,crc32Zip} from '../../prototype/zip-preflight-r49.mjs';
function synthetic(){
 const name=Buffer.from('1.png'),payload=Buffer.from('SYNTHETIC'),crc=crc32Zip(payload);
 const local=Buffer.alloc(30);local.writeUInt32LE(0x04034b50,0);local.writeUInt16LE(20,4);local.writeUInt32LE(crc,14);local.writeUInt32LE(payload.length,18);local.writeUInt32LE(payload.length,22);local.writeUInt16LE(name.length,26);
 const cd=Buffer.alloc(46);cd.writeUInt32LE(0x02014b50,0);cd.writeUInt16LE(20,4);cd.writeUInt16LE(20,6);cd.writeUInt32LE(crc,16);cd.writeUInt32LE(payload.length,20);cd.writeUInt32LE(payload.length,24);cd.writeUInt16LE(name.length,28);
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(1,8);end.writeUInt16LE(1,10);end.writeUInt32LE(cd.length+name.length,12);end.writeUInt32LE(local.length+name.length+payload.length,16);
 return {bytes:Buffer.concat([local,name,payload,cd,name,end]),payload,central:local.length+name.length+payload.length};
}
test('CRC, exact central and local ranges, and no encrypted/segmented entries',()=>{
 const {bytes,payload,central}=synthetic(),[entry]=inspectZip(bytes);verifyZipOutput(payload,entry);
 assert.throws(()=>verifyZipOutput(Buffer.from('BAD BYTES'),entry));
 for(const mutate of [
  x=>x.writeUInt16LE(1,central+8),x=>x.writeUInt32LE(0xffffffff,central+20),
  x=>x.writeUInt32LE(123,central+24),x=>x.writeUInt32LE(999999,central+42),
  x=>x.writeUInt16LE(1,x.length-18),x=>x.writeUInt8(120,30),
  x=>x.writeUInt16LE(99,8),x=>x.writeUInt16LE(999,x.length-12)
 ]){const copy=Buffer.from(bytes);mutate(copy);assert.throws(()=>inspectZip(copy));}
});
