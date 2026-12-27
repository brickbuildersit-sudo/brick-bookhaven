// One combined synthetic host: legacy originals + derived migration + SAF PDF + Drive TXT.
// Reuses the exact verified adapters; no product flags or real user source.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {stageNativeRemoval} from './stage-native-removal.mjs';
import {stageNativeGcLocks} from './stage-native-gc-locks.mjs';
function patch(file,changes){let s=readFileSync(file,'utf8');for(const [a,b] of changes){if(s.split(a).length!==2)throw Error('Combined preimage '+file+' '+a.slice(0,80));s=s.replace(a,b);}writeFileSync(file,s);}
export function stageCombinedNative(out){
 const proto=join(out,'assets/prototype'),logical=join(out,'src/lab/bookhaven/logical'),target=join(out,'src/org/brick/bookhaven/r13');
 patch(join(proto,'legacy-derived-migration.mjs'),[
  ['export async function seedDerivedLegacy(storage){','export async function seedDerivedLegacy(storage){'],
  ["require(!shelf.damaged&&!storage.getItem(SHELF_KEY),'Fresh synthetic seed');let next=state();const texts={},graphics={};","require(!shelf.damaged&&shelf.initial.books.length===2,'Exact original seed required');let next=shelf.initial;const texts=JSON.parse(storage.getItem(TEXT_READER_KEY)),graphics=JSON.parse(storage.getItem(GRAPHIC_READER_KEY));"],
  ["shelf.initial.books.length===4","shelf.initial.books.length===6"],
  ["new Set(ids).size===4","new Set(ids).size===6"],
  ["require(fixture,'Unknown historical alias');let old;","if(!fixture){require(['txt','pdf'].includes(book.format),'Unknown historical alias');continue;}let old;"],
  ['return {rows,uploads};','require(rows.length===4,"Four derived fixtures");return {rows,uploads};']
 ]);
 patch(join(proto,'native-game-composition.mjs'),[
  ["shelf.initial.books.length===2,'Synthetic legacy state missing'","shelf.initial.books.length===6,'Synthetic mixed legacy state missing'"],
  ["new Set(ids).size===2","new Set(ids).size===6"],
  ["const name='legacy.'+book.format;let file;","if(!['txt','pdf'].includes(book.format))continue;const name='legacy.'+book.format;let file;"],
  ["return rows;\n}","assert(rows.length===2,'Exact original pair required');return rows;\n}"],
  ["await (LEGACY_DERIVED?seedDerivedLegacy(storage):seedLegacy(storage));","await seedLegacy(storage);await seedDerivedLegacy(storage);"],
  ["rows=derived?derived.rows:await rowsFromLegacy(storage)","rows=[...await rowsFromLegacy(storage),...derived.rows]"]
 ]);
 patch(join(logical,'VerticalStoragePort.java'),[
  ['MAX_BOOKS=5,','MAX_BOOKS=8,'],
  ['require(rows.length()==4,"Exact four derived fixtures");','require(rows.length()==6,"Exact mixed six fixtures");'],
  ['Map<UUID,byte[]> payloads=new LinkedHashMap<>();','Map<UUID,byte[]> payloads=new LinkedHashMap<>();Map<UUID,Fixture> originals=new LinkedHashMap<>();'],
  ['require(Arrays.asList("new.cbz","small4.cbr","small5.cbr","new.epub").contains(name)&&names.add(name),"Legacy fixture set");Fixture f=inspect(name);Book b=legacyBook(row,f);','require(Arrays.asList("legacy.txt","legacy.pdf","new.cbz","small4.cbr","small5.cbr","new.epub").contains(name)&&names.add(name),"Legacy fixture set");Fixture f=inspect(name);if(name.startsWith("legacy.")){Book original=originalShadow(row,f);distinctBook(ids,hashes,original);books.add(original);originals.put(original.refs.get("source").id,f);continue;}Book b=legacyBook(row,f);'],
  ['repo.prepareShadow(export);for(Map.Entry<UUID,byte[]> payload:payloads.entrySet())','repo.prepareShadow(export);for(Map.Entry<UUID,Fixture> original:originals.entrySet())repo.copyShadow(export.digest,original.getKey(),()->open(original.getValue()));for(Map.Entry<UUID,byte[]> payload:payloads.entrySet())'],
  ['    private JSONObject legacyShadow(', '    private Book originalShadow(JSONObject r,Fixture f)throws IOException,JSONException{\n        keys(r,"fixture","record","page","reader","size");require(r.length()==5&&whole(r.get("size"),MAX_BYTES)==f.size,"Original source witness");Book b=book(obj(r.get("record")),f,(int)whole(r.get("page"),1200));JSONObject reader=obj(r.get("reader"));String kind=f.kind.equals("pdf")?"graphic":"text";require(reader.length()==1&&reader.has(kind),"Original reader witness");return b.progress(b.page,ReaderDelta.merge("{}",b.format,b.page,kind,reader.get(kind)));\n    }\n    private JSONObject legacyShadow('],
  ['derived.books.size()==4','derived.books.size()==6'],
  ['for(Book b:derived.books.values())require(b.representation==Representation.LEGACY_DERIVED_V1&&blobs.verify(b.refs.get("source")),"Derived shadow source unavailable");return;','int legacy=0,original=0;for(Book b:derived.books.values()){require(blobs.verify(b.refs.get("source")),"Mixed shadow source unavailable");if(b.representation==Representation.LEGACY_DERIVED_V1)legacy++;else original++;}require(legacy==4&&original==2,"Mixed shadow representation count");return;'],
  ['require(pending.mode==Mode.ACTIVE&&pending.pending.size()==1&&"new.txt".equals(f.name),"Only exact remote recovery");Book reserved=pending.pending.values().iterator().next();JSONObject record=projectedRecord(reserved);NativeDriveFixture.validateRecord(record);Ref ref=reserved.refs.get("source");require(ref.sha.equals(f.hash)&&ref.size==f.size,"Recovery source hash");f=new Fixture(f.name,f.kind,f.hash,f.size,true,drive.recover());','require(pending.mode==Mode.ACTIVE,"Inactive library");if("new.txt".equals(f.name)){require(pending.pending.size()==1,"Only exact remote recovery");Book reserved=pending.pending.values().iterator().next();JSONObject record=projectedRecord(reserved);NativeDriveFixture.validateRecord(record);Ref ref=reserved.refs.get("source");require(ref.sha.equals(f.hash)&&ref.size==f.size,"Recovery source hash");f=new Fixture(f.name,f.kind,f.hash,f.size,true,drive.recover());}else{require("new.pdf".equals(f.name),"Only selected PDF");admitSource(f);}']
 ]);
 patch(join(proto,'game-native-authority.mjs'),[
  ['r.books.length<=5','r.books.length<=8'],['x.prior.length<5','x.prior.length<8'],
  ["!staged&&opts.source?.id==='fixture-new-txt'&&opts.source?.modifiedTime==='fixture-v1'&&file.name==='TXT Drive QA.txt'&&file.size>0","!staged&&((opts.source?.id==='fixture-new-txt'&&opts.source?.modifiedTime==='fixture-v1'&&file.name==='TXT Drive QA.txt')||(!opts.source&&file.name==='new.pdf'))&&file.size>0"],
  ["file=new File([file],'new.txt',{type:file.type});staged","if(opts.source)file=new File([file],'new.txt',{type:file.type});staged"],
  ["const fixture=await secure.call('libraryDriveClaim',opts.source.id,opts.source.modifiedTime,digest,file.size);","const fixture=opts.source?await secure.call('libraryDriveClaim',opts.source.id,opts.source.modifiedTime,digest,file.size):await secure.call('libraryFixture',file.name);"]
 ]);
 patch(join(target,'SyntheticDocumentsProvider.java'),[['FILES={"new.txt","new.pdf"}','FILES={"new.pdf"}']]);
 patch(join(target,'NativeGameLabActivity.java'),[
  ['if(name.equals("legacy.txt")||name.equals("legacy.pdf"))','if(!name.equals("new.pdf"))']
 ]);
 if(process.env.BOOKHAVEN_NATIVE_REMOVALS==='1')stageNativeRemoval(out);
 if(process.env.BOOKHAVEN_NATIVE_GC_LOCKS==='1'){if(process.env.BOOKHAVEN_NATIVE_REMOVALS!=='1')throw Error('Retirement receipts required');stageNativeGcLocks(out);}
 writeFileSync(join(out,'synthetic-native-combined-enabled'),'1');
}
