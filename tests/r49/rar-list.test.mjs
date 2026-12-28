import test from 'node:test';
import assert from 'node:assert/strict';
import {parseRarListing} from '../../prototype/rar-reader-r49.mjs';
const row=(name,size=123)=>'-rw-r--r--  0 0      0        '+size+' Nov 30  1979 '+name;
test('RAR listing only permits bounded exact regular files and directories',()=>{
 const d='drwxr-xr-x  0 0      0        0 Nov 30  1979 pages/';
 assert.deepEqual(parseRarListing([d,row('pages/página 1.png'),row('pages/ComicInfo.xml',18),row('README.txt')]),[{name:'pages/página 1.png',size:123},{name:'pages/ComicInfo.xml',size:18}]);
 for(const n of ['/abs.png','../bad.png','a/../bad.png','a//b.png','a\\b.png','*.png','a[1].png','x.png link to y.png','foo\nbar.png'])assert.throws(()=>parseRarListing([row(n)]));
 assert.throws(()=>parseRarListing([row('same.png'),row('same.png')]));
 assert.throws(()=>parseRarListing(['lrw-r--r--  0 0      0 0 Nov 30  1979 link.png -> x.png']));
 assert.throws(()=>parseRarListing([row('big.png',23*1024*1024)]));
 assert.throws(()=>parseRarListing(Array.from({length:20},(_,i)=>row(i+'.png',22*1024*1024))));
});

import {validRarSignature} from '../../prototype/rar-signature.mjs';
test('full RAR4 and RAR5 markers admitted, truncated, bad version and wrong eighth byte denied',()=>{
 const rar4=Uint8Array.from([0x52,0x61,0x72,0x21,0x1a,0x07,0]);const rar5=Uint8Array.from([0x52,0x61,0x72,0x21,0x1a,0x07,1,0]);
 assert(validRarSignature(rar4));assert(validRarSignature(rar5));assert(!validRarSignature(rar4.slice(0,4)));assert(!validRarSignature(rar5.slice(0,7)));assert(!validRarSignature(Uint8Array.from([...rar5.slice(0,7),1])));assert(!validRarSignature(Uint8Array.from([...rar4.slice(0,6),2])));
});
