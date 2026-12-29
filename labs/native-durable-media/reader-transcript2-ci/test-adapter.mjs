import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const {createNativeTranscriptPort}=await import(pathToFileURL(process.env.BH_TRANSCRIPT_STAGE+'/assets/prototype/native-transcript-port.mjs'));
const sha=x=>createHash('sha256').update(x).digest('hex');
function fixture(){
 const raw=Buffer.from('%PDF-1.4 exact mock source'),a={entry:randomUUID(),incarnation:randomUUID(),media:randomUUID(),sha:sha(raw),size:raw.length,revision:2};
 const b={...a,entry:randomUUID(),incarnation:randomUUID(),media:randomUUID(),sha:sha(Buffer.from('other'))};
 let owner=a,active=null,closed=0,opens=0,tail=Promise.resolve(),calls=[],ticket=null,pending=true;
 const page=n=>({version:1,format:'pdf',sourcePage:n,language:'es',extraction:'native',ocrConfidence:null,ocrRegions:0,blocks:[],chapters:[],length:0});
 const secure={async call(op,...args){
  calls.push(op);const [handle,rev,entry,inc,media]=args;
  if(op==='libraryTranscript2Open'){assert.equal(active,null);assert.deepEqual([rev,entry,inc,media],[owner.revision,owner.entry,owner.incarnation,owner.media]);opens++;active={request:handle,owner:{...owner,pages:2}};return {request:handle,status:pending?'pending':'ready',handle,owner:active.owner};}
  if(op==='libraryTranscript2Close'){assert.equal(handle,active.request);active=null;closed++;return true;}
  assert.equal(handle,active.request);assert.deepEqual(active.owner,{...owner,pages:2});
  if(op==='libraryTranscript2Status')return {request:handle,status:'ready',handle,owner:active.owner};
  if(op==='libraryTranscript2Issue'){ticket={token:randomUUID(),offset:args[1],count:args[2]};return {token:ticket.token,size:raw.length};}
  if(op==='libraryTranscript2Meta')return {schema:2,total:2,size:raw.length,status:'ready',done:2,epoch:1,textCount:2,ocrCount:0,charCount:0,receipt:'a'.repeat(64)};
  if(op==='libraryTranscript2Index')return args[2]?[]:[1,2];
  if(op==='libraryTranscript2Read'){const data=Buffer.from(JSON.stringify(page(args[2])));active.read={data,token:randomUUID()};return {page:args[2],bytes:data.length,digest:sha(data),receipt:'b'.repeat(64),token:active.read.token};}
  if(op==='libraryTranscript2ReadChunk'){assert.equal(args[1],active.read.token);return active.read.data.toString('base64');}
  throw Error('Unexpected mock op');
 },close(){}};
 const coordinate=fn=>{const v=tail.then(fn);tail=v.catch(()=>{});return v;};
 let corrupt=false;
 const port=createNativeTranscriptPort({secure,coordinate,resolveOwner:key=>{assert.equal(key,owner.media);return {...owner}},fetcher:async(url,opts)=>{
  assert.equal(url,'/__native_transcript_range/'+ticket.token);assert.deepEqual(Object.keys(opts.headers),['X-BookHaven-Range']);
  const {offset,count}=ticket;assert.equal(opts.headers['X-BookHaven-Range'],`bytes=${offset}-${offset+count-1}`);
  return new Response(raw.subarray(offset,offset+count),{status:206,headers:{'Content-Range':`bytes ${offset}-${offset+count-1}/${corrupt?1:raw.length}`}});
 }});
 return {port,a,b,calls,state:()=>({opens,closed,active}),revision:n=>{owner={...owner,revision:n}},switch:()=>{owner=b},corrupt:()=>{corrupt=true},immediate:()=>{pending=false}};
}
test('actual adapter opens pending exact proof, checks headers and retires idempotently',async()=>{
 const f=fixture(),lease=await f.port.descriptor(f.a.media);assert.equal(lease.owner.pages,2);assert.equal(new TextDecoder().decode(await lease.read(0,8)),'%PDF-1.4');
 await lease.close();await lease.close();assert.deepEqual(f.state(),{opens:1,closed:1,active:null});
 await assert.rejects(lease.read(0,1),/retired/);
});
test('visual lease rebind exact owner after reader CAS; locked prep refuses revision drift',async()=>{
 const f=fixture();f.immediate();const lease=await f.port.descriptor(f.a.media);f.revision(3);await lease.read(0,8);assert.equal(lease.owner.revision,3);assert.equal(f.state().opens,2);lease.lockPreparation();f.revision(4);await assert.rejects(lease.read(0,8),/revision changed/);await lease.close();assert.equal(f.state().closed,2);
});
test('stale owner cannot rebind another book',async()=>{
 const f=fixture();f.immediate();const lease=await f.port.descriptor(f.a.media);f.switch();await assert.rejects(lease.read(0,8));await lease.close();
});
test('malformed range proof fails closed; does not accept partial bytes',async()=>{
 const f=fixture();f.immediate();const lease=await f.port.descriptor(f.a.media);f.corrupt();await assert.rejects(lease.read(0,8),/window response/);await lease.close();
});
test('prepared concurrent page reads share one exact lease, paginated indexes retain order',async()=>{
 const f=fixture();f.immediate();const meta=await f.port.getPreparation(f.a.media);assert.deepEqual(meta.textPages,[1,2]);assert.deepEqual(meta.ocrPages,[]);
 const [one,two]=await Promise.all([f.port.preparedPorts.getPage(f.a.media,1),f.port.preparedPorts.getPage(f.a.media,2)]);assert.equal(one.sourcePage,1);assert.equal(two.sourcePage,2);assert.equal(f.state().opens,2);await f.port.preparedPorts.close();assert.equal(f.state().closed,2);
});
