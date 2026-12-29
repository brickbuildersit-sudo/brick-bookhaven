// Private opt-in generated synthetic stage only. Never patch source checkout.
import {readFileSync,writeFileSync,copyFileSync,existsSync} from 'node:fs';
import {join,resolve} from 'node:path';
const [input,target]=process.argv.slice(2),root=resolve(input),out=resolve(target);
if(process.env.BOOKHAVEN_NATIVE_READER_SESSION!=='1'||!existsSync(join(out,'synthetic-native-cbz-admission-enabled'))||readFileSync(join(out,'large-profile-name'),'utf8').trim()!=='hundred')throw Error('Exact prior synthetic CBZ worker profile required');
const changes=JSON.parse(readFileSync(join(root,'staged-edits.json'),'utf8'));
const next=new Map();
for(const [rel,edits] of Object.entries(changes)){
 const dest=join(out,'src',rel);let text=readFileSync(dest,'utf8');
 for(const [before,after] of edits){if(text.split(before).length!==2)throw Error('Exact stage preimage mismatch '+rel);text=text.replace(before,after);}
 if(rel.endsWith('VerticalStoragePort.java')){if(text.split('NATIVE_READER_LAB=false').length!==2)throw Error('Native reader flag preimage');text=text.replace('NATIVE_READER_LAB=false','NATIVE_READER_LAB=true');}
 if(rel.endsWith('NativeGameLabActivity.java')){if(text.split('NATIVE_READER_SURFACE_LAB=false').length!==2)throw Error('Native surface flag preimage');text=text.replace('NATIVE_READER_SURFACE_LAB=false','NATIVE_READER_SURFACE_LAB=true');}
 next.set(dest,text);
}
const files=['lab/bookhaven/logical/NativeReaderSession.java','lab/bookhaven/logical/NativeReaderAndroidDecoder.java','lab/bookhaven/logical/CommittedCbzReaderLease.java','lab/bookhaven/logical/NativeReaderHostBinding.java','lab/bookhaven/logical/NativeReaderCatalogAdapter.java','org/brick/bookhaven/r13/NativeReaderHostSurface.java'];
for(const rel of files){if(existsSync(join(out,'src',rel))||!existsSync(join(root,'src',rel)))throw Error('Native reader source collision '+rel);}
for(const [p,s] of next)writeFileSync(p,s);
for(const rel of files)copyFileSync(join(root,'src',rel),join(out,'src',rel));
writeFileSync(join(out,'synthetic-native-reader-session-enabled'),'1');
console.info('PASS exact reader session synthetic stage anchors');
