import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const [out,...paths]=process.argv.slice(2);assert.equal(paths.length,4);
const reports=paths.map(p=>JSON.parse(readFileSync(p)));
assert.deepEqual(reports.map(r=>r.mode),['legacy','candidate','candidate','legacy']);
const positives=r=>r.results.filter(x=>!x.hostile);
const pick=({title,contentHash,pages,coverHash,size,archiveSha,format,reader})=>({title,contentHash,pages,coverHash,size,archiveSha,format,reader});
const reference=positives(reports[0]).map(pick);
for(const r of reports){
 assert.equal(r.status,'PASS');assert.deepEqual(r.errors,[]);assert.deepEqual(r.external,[]);assert.deepEqual(positives(r).map(pick),reference);
 assert.equal(new Set(positives(r).map(x=>x.entryId)).size,4);assert.equal(new Set(positives(r).map(x=>x.incarnation)).size,4);assert.equal(new Set(positives(r).map(x=>x.comicKey)).size,4);
}
for(const r of reports.slice(2))assert.deepEqual(r.results.filter(x=>x.hostile),[{hostile:'traversal',parserError:'Ruta o tamaño RAR inválido.',shelfUnchanged:true},{hostile:'duplicate',parserError:'Ruta o tamaño RAR inválido.',shelfUnchanged:true}]);
const rows=reference.map((x,i)=>({...x,legacyMs:[reports[0],reports[3]].map(r=>positives(r)[i].elapsedMs),candidateMs:[reports[1],reports[2]].map(r=>positives(r)[i].elapsedMs),legacyMainJsHeapAfter:[reports[0],reports[3]].map(r=>positives(r)[i].heapAfter.used),candidateMainJsHeapAfter:[reports[1],reports[2]].map(r=>positives(r)[i].heapAfter.used)}));
const result={source:'cb806d45c664388127056117502c160c4723c2e8',matrixSource:'f8eae384a1a1262e9735d81e5777732bce2709a4',matrixRun:52054797099,legacyWasm:{sha256:reports[0].wasmSha256,bytes:reports[0].wasmBytes},candidateWasm:{sha256:reports[1].wasmSha256,bytes:reports[1].wasmBytes},rows,negative:reports[2].results.filter(x=>x.hostile),coldPagePersistence:'PASS each mode and both orders',status:'PASS staged browser comparison; no runtime replacement',measurement:'Two passes, order legacy/candidate/candidate/legacy. Import wall time and main renderer JS heap snapshot only; no worker/WASM peak, PSS, Android or battery.'};
writeFileSync(out,JSON.stringify(result,null,2)+'\n');console.log(result.status);
