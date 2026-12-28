// Original 110-page high-resolution synthetic archive; stream to disk, no personal material.
import {openSync,writeSync,closeSync,createReadStream,statSync} from 'node:fs';
import {deflateSync,deflateRawSync} from 'node:zlib';
import {crc32Zip} from '../../prototype/zip-preflight-r49.mjs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const [out]=process.argv.slice(2);assert(out);const fd=openSync(out,'wx'),central=[],fields=[];let offset=0;
const WIDTH=1600,HEIGHT=2400,PAGES=110,ROW=1+WIDTH*3;
function chunk(type,body){const t=Buffer.from(type),crc=Buffer.alloc(4),len=Buffer.alloc(4);len.writeUInt32BE(body.length);crc.writeUInt32BE(crc32Zip(Buffer.concat([t,body])));return Buffer.concat([len,t,body,crc]);}
function xor(n){n^=n<<13;n^=n>>>17;n^=n<<5;return n>>>0;}
function png(page){const head=Buffer.alloc(13),raw=Buffer.alloc(ROW*HEIGHT);head.writeUInt32BE(WIDTH);head.writeUInt32BE(HEIGHT,4);head[8]=8;head[9]=2;
 const row=Buffer.alloc(ROW);for(let i=1;i<row.length;i+=3){row[i]=(page*23)&255;row[i+1]=(page*41)&255;row[i+2]=(page*71)&255;}
 for(let y=0;y<HEIGHT;y++)row.copy(raw,y*ROW);let seed=(0x7acde123^page)>>>0;for(let y=0;y<240;y++)for(let x=0;x<900*3;x++){seed=xor(seed);raw[y*ROW+1+x]=seed&255;}
 for(let bit=0;bit<7;bit++)if(page&(1<<bit))for(let y=HEIGHT-120;y<HEIGHT-60;y++)raw.fill(255,y*ROW+1+bit*120*3,y*ROW+1+(bit*120+80)*3);
 return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',deflateSync(raw,{level:6})),chunk('IEND',Buffer.alloc(0))]);}
function add(name,raw,method=0){const n=Buffer.from(name),payload=method?deflateRawSync(raw,{level:0}):raw,crc=crc32Zip(raw),h=Buffer.alloc(30),c=Buffer.alloc(46);
 h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(2048,6);h.writeUInt16LE(method,8);h.writeUInt32LE(crc,14);h.writeUInt32LE(payload.length,18);h.writeUInt32LE(raw.length,22);h.writeUInt16LE(n.length,26);
 c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,6);c.writeUInt16LE(2048,8);c.writeUInt16LE(method,10);c.writeUInt32LE(crc,16);c.writeUInt32LE(payload.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
 for(const bytes of [h,n,payload])assert.equal(writeSync(fd,bytes),bytes.length);central.push(c,n);fields.push([name,2048,method,crc,payload.length,raw.length,offset,offset+30+n.length]);offset+=h.length+n.length+payload.length;}
for(let page=PAGES;page>=1;page--)add('pages/'+page+'.png',png(page),page%17===0?8:0);
add('ComicInfo.xml',Buffer.from('<ComicInfo><Title>QA High Count Comic</Title><Series>High count</Series><Writer>Original synthetic</Writer></ComicInfo>'),8);
const dir=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(fields.length,8);end.writeUInt16LE(fields.length,10);end.writeUInt32LE(dir.length,12);end.writeUInt32LE(offset,16);assert.equal(writeSync(fd,dir),dir.length);assert.equal(writeSync(fd,end),end.length);closeSync(fd);
const size=statSync(out).size;assert(size>=64*1024*1024&&size<=120*1024*1024);const hash=createHash('sha256');for await(const bytes of createReadStream(out))hash.update(bytes);const directoryDigest=createHash('sha256').update(JSON.stringify([1,size,fields])).digest('hex');console.log(JSON.stringify({size,sha256:hash.digest('hex'),pages:PAGES,width:WIDTH,height:HEIGHT,directoryDigest}));
