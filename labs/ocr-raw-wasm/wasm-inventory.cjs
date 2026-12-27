const {readFileSync,writeFileSync}=require('node:fs');const assert=require('node:assert/strict');
const [path,out]=process.argv.slice(2);const m=new WebAssembly.Module(readFileSync(path));const imports=WebAssembly.Module.imports(m),wasmExports=WebAssembly.Module.exports(m);
writeFileSync(out,JSON.stringify({imports,exports:wasmExports},null,2));
assert(imports.every(x=>['env','wasi_snapshot_preview1'].includes(x.module)), 'unexpected WASM import module');
assert(![...imports,...wasmExports].some(x=>/png|jpeg|tiff|gif|webp|archive_read|curl|SetImageFile|ProcessPages|socket|connect|fetch/i.test(x.name)), 'unexpected codec or network symbol');
assert(wasmExports.some(x=>/bh_ocr_recognize_gray/.test(x.name)), 'raw entry point not visible; inspect non-minified linkage');
for(const n of ['init','recognize_gray','tsv','confidence','end'])assert(wasmExports.some(x=>x.name===`bh_ocr_${n}`||x.name===`_bh_ocr_${n}`), `missing ${n}`);
console.log('WASM inventory verified for visible raw bridge; full linked source inventory also required');
