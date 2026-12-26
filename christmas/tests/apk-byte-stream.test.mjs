import test from 'node:test';
import assert from 'node:assert/strict';
import {rangeOf,fixedOutput,readSegment} from '../apk-byte-stream.mjs';
test('shared range policy prevents malformed and multiple ranges',()=>{
 for(const raw of ['bytes=8-2','bytes=-0','bytes=100-','bytes=0-1,2-4','bytes=','bytes=-','items=0-1','bytes=9999999999999999-'])assert.equal(rangeOf(raw,100),false,raw);
 assert.deepEqual(rangeOf('bytes=-5',10),{start:5,end:9,length:5,header:'bytes=5-9'});
 assert.equal(rangeOf(null,10),null);
});
test('overlong upstream rejected; retry bounded; no transfer until exact bytes',async()=>{
 let calls=0;const opts={endpoint:'https://synthetic.invalid/apk',headers:{},start:0,end:2,artifactSize:3,remaining:{count:1},
 fetcher:async(_url,req)=>{calls++;assert.equal(req.headers.Range,'bytes=0-2');return new Response(Uint8Array.from(calls===1?[1,2,3,4]:[1,2,3]),{status:206,headers:{'Content-Type':'application/octet-stream','Content-Range':'bytes 0-2/3'}});}};
 assert.deepEqual(await readSegment(opts),Uint8Array.from([1,2,3]));assert.equal(calls,2);assert.equal(opts.remaining.count,0);
});
test('truncated stream refuses complete response',async()=>{
 const opts={endpoint:'https://synthetic.invalid/apk',headers:{},start:0,end:2,artifactSize:3,remaining:{count:0},fetcher:async()=>new Response(Uint8Array.from([1]),{status:206,headers:{'Content-Type':'application/octet-stream','Content-Range':'bytes 0-2/3'}})};
 await assert.rejects(readSegment(opts),/Truncated segment/);
 const stream=fixedOutput(3);const writer=stream.writable.getWriter();const body=new Response(stream.readable).arrayBuffer();await writer.write(Uint8Array.from([1]));await Promise.all([assert.rejects(writer.close(),/Size mismatch/),assert.rejects(body,/Size mismatch/)]);
});
