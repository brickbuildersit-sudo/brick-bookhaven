// Additive tombstone on the same combined native host. Intentionally no physical GC.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
function patch(file,changes){let s=readFileSync(file,'utf8');for(const [a,b] of changes){if(s.split(a).length!==2)throw Error('Removal preimage '+file+' '+a.slice(0,80));s=s.replace(a,b);}writeFileSync(file,s);}
export function stageNativeRemoval(out){
 const proto=join(out,'assets/prototype'),logical=join(out,'src/lab/bookhaven/logical'),target=join(out,'src/org/brick/bookhaven/r13');
 patch(join(logical,'VerticalStoragePort.java'),[
  ['if(DERIVED_TRANSCRIPT)store.enableTranscript();','if(DERIVED_TRANSCRIPT)store.enableTranscript();store.enableRemovals();'],
  ['case "librarySnapshot":arity(a,0);return snapshot();','case "librarySnapshot":arity(a,0);return snapshot();\n            case "libraryRemove":return removeReceipt(a);'],
  ['    private JSONObject driveClaim(', '    private JSONObject removeReceipt(JSONArray a)throws IOException,JSONException{\n        arity(a,4);long rev=whole(a.get(0),MAX_REVISION-2);UUID entry=uuid(a.get(1)),inc=uuid(a.get(2)),op=uuid(a.get(3));String digest;\n        try{byte[] bytes=MessageDigest.getInstance("SHA-256").digest(("remove-v1:"+rev+":"+entry+":"+inc+":"+op).getBytes(java.nio.charset.StandardCharsets.UTF_8));StringBuilder hex=new StringBuilder();for(byte x:bytes)hex.append(String.format(Locale.ROOT,"%02x",x&255));digest=hex.toString();}catch(NoSuchAlgorithmException error){throw new IOException(error);}\n        return receiptJson(repo.removeReceipt(new Receipt(op,entry,inc,rev,digest,"remove")));\n    }\n    private void denyRetiredSource(State state,Fixture f)throws IOException{for(Book old:state.retired.values()){Ref ref=old.refs.get("source");require(!ref.sha.equals(f.hash)&&!old.aliases.contains(f.hash),"Retired source requires explicit restoration");}}\n    private JSONObject driveClaim('],
  ['for(Book b:state.books.values())require(!b.refs.get("source").sha.equals(f.hash),"Duplicate Drive content");','for(Book b:state.books.values())require(!b.refs.get("source").sha.equals(f.hash),"Duplicate Drive content");denyRetiredSource(state,f);'],
  ['require("new.pdf".equals(f.name),"Only selected PDF");admitSource(f);','require("new.pdf".equals(f.name),"Only selected PDF");denyRetiredSource(pending,f);admitSource(f);']
 ]);
 patch(join(target,'GameStorageOwner.java'),[
  ['"libraryDriveClaim"));','"libraryDriveClaim","libraryRemove"));'],
  ['case "libraryMove":case "libraryRead":return n==4;','case "libraryMove":case "libraryRead":case "libraryRemove":return n==4;']
 ]);
 patch(join(proto,'game-native-authority.mjs'),[
  ["import {planImportCommit} from './shelf-storage.mjs';","import {planImportCommit} from './shelf-storage.mjs';\nimport {planRemoval} from './shelf-organization.mjs';"],
  [' async function existingChange(state){',` async function removeChange(state){
  verifyOpen();const previous=snapshot;require(state.books.length===previous.books.length-1&&state.books.length>0,'Removal count');
  const remaining=new Set(state.books.map(b=>b.entryId));const removed=previous.books.filter(row=>!remaining.has(row.record.entryId));require(removed.length===1,'Exact removal owner');
  for(const [i,b] of state.books.entries()){const old=findRow(previous,b);require(sameCollectionRecord(record(b),old.record)&&pageFor(state,b,i)===old.page,'Removal changed unrelated book');}
  const b=removed[0].record,opId=crypto.randomUUID(),args=[previous.revision,b.entryId,b.incarnation,opId];let receipt;
  try{receipt=await secure.call('libraryRemove',...args);}catch(error){if(error.message!=='BRIDGE_TIMEOUT')throw error;verifyOpen();receipt=await secure.call('libraryRemove',...args);}
  verifyOpen();require(receipt?.opId===opId&&receipt.entryId===b.entryId&&receipt.incarnation===b.incarnation&&receipt.kind==='remove'&&receipt.revision===previous.revision+1,'Unconfirmed retirement receipt');
  const next=checkedSnapshot(await secure.call('librarySnapshot'));verifyOpen();require(next.revision===previous.revision+1&&next.books.length===state.books.length&&!next.books.some(r=>r.record.entryId===b.entryId),'Retirement reconciliation');
  require(previous.books.every(row=>row.record.entryId===b.entryId||same(row,findRow(next,row.record))),'Retirement changed unrelated entry');snapshot=next;
 }
 async function existingChange(state){`],
  ['else await existingChange(state);','else if(state.books.length===snapshot.books.length-1)await removeChange(state);else await existingChange(state);'],
  ["stageRemoval:()=>fail('LAB removal disabled')","stageRemoval:planRemoval"]
 ]);
 patch(join(proto,'library-management.mjs'),[
  ["+' Se conserva el progreso cuando se reconoce el libro al reimportarlo.';","+' El registro y el progreso quedan retenidos. Restauración y limpieza de archivos pendientes en este laboratorio.';"]
 ]);
 writeFileSync(join(out,'synthetic-native-removal-enabled'),'1');
}
