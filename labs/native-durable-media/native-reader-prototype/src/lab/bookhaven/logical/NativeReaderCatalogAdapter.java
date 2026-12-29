package lab.bookhaven.logical;
import java.io.*;
import java.util.*;
import java.util.function.BooleanSupplier;
import org.json.*;
import static lab.bookhaven.logical.LogicalRepository.*;
/** Actual committed catalog composition boundary; exact native selected owner
 * is supplied by VerticalStoragePort after direct host intent. This is an
 * opt-in synthetic proposal, not a production bridge operation. */
final class NativeReaderCatalogAdapter implements NativeReaderHostBinding.OwnerPort{
 interface Progress{JSONObject commit(JSONArray request)throws IOException,JSONException;}
 interface Terminal{
  void record(UUID request,SourceRangeSession.Owner initial,Book book,Ref ref,NativeReaderSession.Phase phase)throws IOException;
 }
 private final NormalizedStateStore store;private final NativeBlobPort blobs;private final BooleanSupplier visible;
 private final Book book;private final Ref ref;private final SourceRangeSession.Owner initial;
 private volatile SourceRangeSession.Owner owner;private final Progress progress;private final Terminal terminal;
 private volatile int position;
 NativeReaderCatalogAdapter(NormalizedStateStore s,NativeBlobPort b,BooleanSupplier v,Book target,SourceRangeSession.Owner o,Progress p,Terminal t)throws IOException,JSONException{
  store=s;blobs=b;visible=v;book=target;owner=initial=o;ref=book.refs.get("source");progress=p;terminal=t;
  if(ref==null||!ref.id.equals(o.media)||!book.id.equals(o.entry)||!book.incarnation.equals(o.incarnation)||book.representation!=Representation.ORIGINAL||!"cbz".equals(book.format)||ref.size!=73805267||!"a9e71689f1fc509a7d72d566a0fc0959872f75ac9dad3b60bb0ab9bca366fe8e".equals(ref.sha)||!current())throw new IOException("NATIVE_READER_OWNER");
  JSONObject record=new JSONObject(book.readerRecord),g=record.optJSONObject("graphic");position=g==null?1:g.optInt("index",-1)+1;if(position<1||position>110)throw new IOException("NATIVE_READER_POSITION");android.util.Log.i("BH_NATIVE_READER_LAB","OWNER_BOUND "+position);
 }
 public boolean current()throws IOException{SourceRangeSession.Owner o=owner;return visible.getAsBoolean()&&store.sourceOwnerCurrent(o,book,ref)&&visible.getAsBoolean()&&o==owner;}
 public NativeReaderSession.Lease openVerified()throws IOException{
  SourceRangeSession.Owner o=owner;if(!current())throw new IOException("NATIVE_READER_OWNER");
  android.util.Log.i("BH_NATIVE_READER_LAB","SOURCE_PROOF_BEGIN");VerifiedRangeReader reader=blobs.openVerifiedRead(ref,()->!visible.getAsBoolean()||owner!=o);android.util.Log.i("BH_NATIVE_READER_LAB","SOURCE_PROOF_END");
  try{
   if(!ref.sha.equals(reader.proof.rawSha)||reader.proof.size!=ref.size||!current()||owner!=o)throw new IOException("NATIVE_READER_SHA");
   SourceRangeSession s=new SourceRangeSession(o,reader,caller->o.same(caller)&&owner==o&&current(),System::nanoTime);
   return new CommittedCbzReaderLease(s,o,ref.size,()->{if(owner!=o||!current())throw new IOException("NATIVE_READER_OWNER");});
  }catch(IOException|RuntimeException e){reader.close();throw e;}
 }
 public int position(){return position;}
 public void terminal(UUID request,NativeReaderSession.Phase phase)throws IOException{terminal.record(request,initial,book,ref,phase);android.util.Log.i("BH_NATIVE_READER_LAB","TERMINAL_"+phase.name());}
 /** Existing reader delta CAS, exact receipt and new owner re-admission.
  * Receipt/revision is not input from WebView. Native task has no live FD
  * while progress is committed; source is freshly verified next page. */
 public synchronized void commitPosition(UUID request,int ordinal)throws IOException{
  if(ordinal<1||ordinal>110||!current())throw new IOException("NATIVE_READER_POSITION");
  if(ordinal==position)return;
  SourceRangeSession.Owner before=owner;UUID operation=UUID.randomUUID();
  try{
   State state=store.read();Book live=state.books.get(before.entry);if(live==null||state.revision!=before.revision||!live.incarnation.equals(before.incarnation))throw new IOException("NATIVE_READER_OWNER");
   JSONObject record=new JSONObject(live.readerRecord),old=record.optJSONObject("graphic");
   JSONObject graphic=old==null?new JSONObject().put("mode","ltr").put("brightness",1):new JSONObject(old.toString());graphic.put("index",ordinal-1);
   JSONArray args=new JSONArray().put(before.revision).put(before.entry.toString()).put(before.incarnation.toString()).put(0).put("graphic").put(graphic).put(operation.toString());
   JSONObject receipt=progress.commit(args);
   if(!operation.toString().equals(receipt.getString("opId"))||!before.entry.toString().equals(receipt.getString("entryId"))||!before.incarnation.toString().equals(receipt.getString("incarnation"))||receipt.getLong("revision")!=before.revision+1||!"graphic".equals(receipt.getString("kind")))throw new IOException("NATIVE_READER_RECEIPT");
   SourceRangeSession.Owner after=new SourceRangeSession.Owner(before.navigation,before.entry,before.incarnation,before.media,before.revision+1);
   if(!visible.getAsBoolean()||!store.sourceOwnerCurrent(after,book,ref)||!visible.getAsBoolean())throw new IOException("NATIVE_READER_STALE_RECEIPT");
   owner=after;position=ordinal;android.util.Log.i("BH_NATIVE_READER_LAB","POSITION_COMMITTED "+ordinal);
  }catch(JSONException e){throw new IOException("NATIVE_READER_RECEIPT",e);}
 }
}
