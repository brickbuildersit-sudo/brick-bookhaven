import {writeFileSync} from 'node:fs';
import {deflateSync,deflateRawSync} from 'node:zlib';
import {crc32Zip} from '../../prototype/zip-preflight-r49.mjs';
import {createHash} from 'node:crypto';
const [out]=process.argv.slice(2);
const groups=[],central=[];let offset=0;
function pngChunk(name,payload){const type=Buffer.from(name),crc=Buffer.alloc(4),len=Buffer.alloc(4);len.writeUInt32BE(payload.length);crc.writeUInt32BE(crc32Zip(Buffer.concat([type,payload])));return Buffer.concat([len,type,payload,crc]);}
function png(color,level=0){const w=1600,h=2400,head=Buffer.alloc(13),row=Buffer.alloc(1+w*3),raw=Buffer.alloc(row.length*h);head.writeUInt32BE(w);head.writeUInt32BE(h,4);head[8]=8;head[9]=2;for(let i=1;i<row.length;i+=3){row[i]=color[0];row[i+1]=color[1];row[i+2]=color[2];}for(let y=0;y<h;y++)row.copy(raw,y*row.length);return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),pngChunk('IHDR',head),pngChunk('IDAT',deflateSync(raw,{level})),pngChunk('IEND',Buffer.alloc(0))]);}
function add(name,raw,method=0){const n=Buffer.from(name),payload=method?deflateRawSync(raw,{level:0}):raw,crc=crc32Zip(raw),h=Buffer.alloc(30),c=Buffer.alloc(46);
 h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(2048,6);h.writeUInt16LE(method,8);h.writeUInt32LE(crc,14);h.writeUInt32LE(payload.length,18);h.writeUInt32LE(raw.length,22);h.writeUInt16LE(n.length,26);
 c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,6);c.writeUInt16LE(2048,8);c.writeUInt16LE(method,10);c.writeUInt32LE(crc,16);c.writeUInt32LE(payload.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
 groups.push(h,n,payload);central.push(c,n);offset+=h.length+n.length+payload.length;}
for(let i=7;i>=1;i--)add('pages/'+i+'.png',png([i*30,230-i*20,i*15],i===1?1:0),i===4?8:0);
add('ComicInfo.xml',Buffer.from('<ComicInfo><Title>QA Range Comic</Title><Series>Range series</Series><Writer>Original synthetic</Writer></ComicInfo>'),8);
const dir=Buffer.concat(central),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(8,8);end.writeUInt16LE(8,10);end.writeUInt32LE(dir.length,12);end.writeUInt32LE(offset,16);const data=Buffer.concat([...groups,dir,end]);writeFileSync(out,data);console.log(data.length,createHash('sha256').update(data).digest('hex'));
