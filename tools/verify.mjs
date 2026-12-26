import {spawnSync} from 'node:child_process';
import {readdirSync,existsSync,mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import assert from 'node:assert/strict';
const cwd=process.cwd();
const walk=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(join(dir,entry.name)):[join(dir,entry.name)]);
const run=(title,cmd,args,{capture=false}={})=>{
 console.log('\n=== '+title+' ===');
 const result=spawnSync(cmd,args,{cwd,encoding:'utf8',stdio:capture?'pipe':'inherit',maxBuffer:16*1024*1024});
 if(result.error||result.status!==0){if(capture)console.error(result.stderr,result.stdout);throw result.error||Error(title+' failed: '+result.status);}
 return result.stdout;
};
const app=walk('tests').filter(p=>p.endsWith('.test.mjs')).sort();
const worker=walk('christmas/tests').filter(p=>p.endsWith('.test.mjs')).sort();
assert.ok(app.length&&worker.length,'Both test suites must exist');
run('App & Worker tests',process.execPath,['--test',...app,...worker]);
run('ESLint (existing debt reported, parse/unreachable errors block)',process.execPath,['node_modules/eslint/bin/eslint.js','prototype','christmas','backend']);
const graph=JSON.parse(run('Architecture graph',join(cwd,'node_modules/.bin/depcruise'),['--no-config','--output-type','json','--include-only','^(prototype|christmas|backend)/','--do-not-follow','prototype/vendor','prototype','christmas','backend'],{capture:true}));
const modules=graph.modules??[];
assert.ok(modules.length>50,'Unexpectedly incomplete dependency graph');
for(const m of modules){for(const d of m.dependencies||[]){
 assert.ok(!d.circular,'Cyclic dependency: '+m.source+' -> '+d.resolved);
 if(d.couldNotResolve&&d.module.startsWith('.'))assert.ok(d.module.includes('/vendor/'),'Unresolved internal module: '+m.source+' -> '+d.module);
 if(['prototype/shelf-storage.mjs','prototype/library-batch.mjs','prototype/library-import.mjs','prototype/pdf-preparation-state.mjs'].includes(m.source))assert.ok(!d.resolved?.startsWith('prototype/'),'Pure domain module imports a platform module: '+m.source);
 if(m.source.startsWith('backend/')||m.source.startsWith('christmas/'))assert.ok(!d.resolved?.startsWith('prototype/'),'Worker must not depend on mobile UI');
}}
console.log('Architecture: '+modules.length+' modules, no cyclic or unresolved first-party edges in scope');
run('Browser update UI (synthetic bridge; not Android installation)',process.execPath,['android-build/tests/r50-update-browser.cjs']);
const nativeDir=mkdtempSync(join(tmpdir(),'bookhaven-java-'));
try{
 const nativeFiles=['android-build/src/org/brick/bookhaven/r13/WebAssetPolicy.java','android-build/tests/WebAssetPolicyTest.java'];
 const javac=spawnSync('javac',['-version'],{encoding:'utf8'});
 const ecj='android-build/toolchain/ecj-3.40.0.jar';
 if(javac.status===0){run('Native boundary policy compile','javac',['-d',nativeDir,...nativeFiles]);run('Native boundary policy assertions','java',['-ea','-cp',nativeDir,'org.brick.bookhaven.r13.WebAssetPolicyTest']);}
 else if(existsSync(ecj)){run('Native boundary policy compile (ECJ)','java',['-jar',ecj,'-8','-proc:none','-d',nativeDir,...nativeFiles]);run('Native boundary policy assertions','java',['-ea','-cp',nativeDir,'org.brick.bookhaven.r13.WebAssetPolicyTest']);}
 else console.log('NOT_RUN: Java policy assertions, no compiler in this environment');
}finally{rmSync(nativeDir,{recursive:true,force:true});}
console.log('NOT_RUN: physical Android, native update installation, private visual assets, real Drive, performance and penetration testing.');
console.log('VERIFIED: local source gate, without deploy/release.');
