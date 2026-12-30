import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp, mkdir, writeFile, symlink, rm, copyFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createServer, get} from 'node:http';
import {once} from 'node:events';

async function freePort(){
  const server=createServer();
  server.listen(0,'127.0.0.1'); await once(server,'listening');
  const port=server.address().port; await new Promise(resolve=>server.close(resolve)); return port;
}
const request=(port,path,method='GET')=>new Promise((resolve,reject)=>{
  const req=get({hostname:'127.0.0.1',port,path,method},res=>{
    let body='';res.setEncoding('utf8');res.on('data',chunk=>body+=chunk);
    res.on('end',()=>resolve({status:res.statusCode,body}));
  });req.on('error',reject);
});
test('localhost development server restricts canonical files to public development roots',async t=>{
  const root=await mkdtemp(join(tmpdir(),'bookhaven-dev-root-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await Promise.all(['assets','prototype','christmas','outside'].map(dir=>mkdir(join(root,dir))));
  await copyFile(new URL('../server.cjs',import.meta.url),join(root,'server.cjs'));
  await writeFile(join(root,'prototype','index.html'),'home');
  await writeFile(join(root,'assets','libro ñ.txt'),'allowed');
  await writeFile(join(root,'christmas','private-fixture.txt'),'NOT PUBLIC');
  await writeFile(join(root,'outside','private-fixture.txt'),'NOT PUBLIC');
  let linked=true;
  try{await symlink(join(root,'outside'),join(root,'assets','escape'),process.platform==='win32'?'junction':'dir');}
  catch(error){if(!['EPERM','EACCES','ENOSYS'].includes(error.code))throw error;linked=false;}
  const port=await freePort();
  const child=spawn(process.execPath,[join(root,'server.cjs'),'--port',String(port)],{stdio:['ignore','pipe','pipe']});
  t.after(async()=>{if(child.exitCode===null){child.kill();await once(child,'exit');}});
  await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Dev server exited');})]);
  assert.deepEqual(await request(port,'/'),{status:200,body:'home'});
  assert.deepEqual(await request(port,'/assets/libro%20%C3%B1.txt'),{status:200,body:'allowed'});
  assert.deepEqual(await request(port,'/assets/libro%20%C3%B1.txt','HEAD'),{status:200,body:''});
  assert.deepEqual(await request(port,'/assets/'),{status:404,body:''});
  for(const route of ['/christmas/private-fixture.txt','/assets/..%2Fchristmas/private-fixture.txt','/assets/..%5Cchristmas/private-fixture.txt','/assets/%2e%2e%2fchristmas/private-fixture.txt','/assets/%00','/assets/%ZZ','/christmas/..%2Fassets/libro%20%C3%B1.txt']){
    const result=await request(port,route);assert.ok([400,404].includes(result.status),route+': '+result.status);assert.equal(result.body,'');
  }
  if(linked)assert.deepEqual(await request(port,'/assets/escape/private-fixture.txt'),{status:404,body:''});
  else t.diagnostic('Symlink creation unavailable; canonical traversal cases still run.');
});
