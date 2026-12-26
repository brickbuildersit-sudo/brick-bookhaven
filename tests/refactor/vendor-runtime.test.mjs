import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {verifyVendorRuntime} from '../../tools/verify-vendor-runtime.mjs';
test('vendor manifest accepts exact bytes but rejects modified, missing and escaped paths',()=>{
 const root=mkdtempSync(join(tmpdir(),'bh-vendor-')),outside=mkdtempSync(join(tmpdir(),'bh-vendor-outside-'));
 try{
  const data=Buffer.from('synthetic library'),file={path:'lib.js',size:data.length,sha256:createHash('sha256').update(data).digest('hex')},
    manifest={components:[{name:'synthetic',files:[file]}]};
  writeFileSync(join(root,'lib.js'),data);assert.deepEqual(verifyVendorRuntime(root,manifest),['lib.js']);
  writeFileSync(join(root,'lib.js'),Buffer.alloc(data.length));assert.throws(()=>verifyVendorRuntime(root,manifest),/hash/);
  assert.throws(()=>verifyVendorRuntime(root,{components:[{files:[{...file,path:'../escape'}]}]}),/escape/);
  assert.throws(()=>verifyVendorRuntime(root,{components:[{files:[{...file,path:'missing.js'}]}]}));
  writeFileSync(join(outside,'foreign.js'),data);
  symlinkSync(outside,join(root,'linked'),process.platform==='win32'?'junction':'dir');
  assert.throws(()=>verifyVendorRuntime(root,{components:[{files:[{...file,path:'linked/foreign.js'}]}]}),/symlink escape/);
 }finally{rmSync(root,{recursive:true,force:true});rmSync(outside,{recursive:true,force:true});}
});
