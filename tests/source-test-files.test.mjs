import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp, mkdir, writeFile, rm, readFile, stat, symlink} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {sourceTestFiles} from '../tools/source-test-files.mjs';

test('portable test discovery sorts nested app files and executes only *.test.mjs',async t=>{
  const root=await mkdtemp(join(tmpdir(),'bookhaven-source-tests-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(join(root,'tests','folder with spaces'),{recursive:true});
  const nested=join(root,'tests','folder with spaces','one.test.mjs');
  const top=join(root,'tests','z.test.mjs');
  const passes="import {test} from 'node:test'; test('exact synthetic case',()=>{});";
  await writeFile(nested,passes);await writeFile(top,passes);
  await writeFile(join(root,'tests','ignored.mjs'),"throw Error('must not execute');");
  try{
    await symlink(join(root,'tests','ignored.mjs'),join(root,'tests','linked.test.mjs'),'file');
  }catch(error){
    if(!['EPERM','EACCES','ENOSYS','ENOTSUP'].includes(error.code))throw error;
    t.diagnostic('File symlinks unavailable; regular-file filter still applies.');
  }
  await mkdir(join(root,'outside'));
  try{
    await symlink(join(root,'outside'),join(root,'tests','linked-directory.test.mjs'),process.platform==='win32'?'junction':'dir');
  }catch(error){
    if(!['EPERM','EACCES','ENOSYS','ENOTSUP'].includes(error.code))throw error;
    t.diagnostic('Directory symlinks unavailable; regular-file filter still applies.');
  }
  assert.deepEqual(sourceTestFiles(join(root,'tests')),[nested,top].sort());
  const command=fileURLToPath(new URL('../tools/source-test-files.mjs',import.meta.url));
  const env={...process.env,FORCE_COLOR:'0'};
  delete env.NODE_TEST_CONTEXT; // simulate invoking the public script, not a nested test worker
  const run=()=>spawnSync(process.execPath,[command],{cwd:root,encoding:'utf8',env});
  const passed=run();assert.equal(passed.status,0,passed.stderr);assert.match(passed.stdout,/pass 2/);
  await writeFile(top,"throw Error('synthetic failure');");
  const failed=run();assert.equal(failed.status,1,failed.stderr);assert.match(failed.stdout,/synthetic failure/);
});

test('legacy browser command creates its exact capture directory portably without changing the test entry',async t=>{
  const root=await mkdtemp(join(tmpdir(),'bookhaven-browser-dir-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
  const [prepare,entry]=pkg.scripts['test:browser'].split(' && ');
  assert.equal(entry,'node tests/r32/final-physical.cjs .');
  const result=spawnSync(prepare,{cwd:root,encoding:'utf8',shell:true});
  assert.equal(result.status,0,result.stderr);
  assert.ok((await stat(join(root,'captures','r32-final'))).isDirectory());
});
