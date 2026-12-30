package lab.bookhaven.logical;

import android.database.sqlite.SQLiteDatabase;
import android.graphics.Bitmap;
import android.graphics.pdf.PdfDocument;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import org.json.*;
import lab.bookhaven.AndroidCatalog;
import lab.bookhaven.MediaLab;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Actual product SQLite/vault/mutation coordinator, with synthetic one-use native admission. */
public final class ProductSingleSourceRestoreTest {
    private static final String EXPORT=String.join("",Collections.nCopies(64,"a"));
    private static final String BROWSER=String.join("",Collections.nCopies(64,"b"));
    private static final String EXPECT=String.join("",Collections.nCopies(64,"c"));
    private static final byte[] RAW="Primera pagina sintetica.\n\nSegunda pagina sintetica.\n\nTercera pagina sintetica.".getBytes(StandardCharsets.UTF_8);
    private static void require(boolean ok,String why){if(!ok)throw new AssertionError(why);}
    private interface Checked {void run()throws Exception;}
    private static void denied(Checked action)throws Exception{
        try{action.run();throw new AssertionError("Unsafe operation accepted");}catch(IOException expected){}
    }
    private static final class Fault implements NormalizedStateStore.Fault {
        int beforeRows=-1;boolean afterCommit=false,beforeCommit=false;
        public void phase(String phase)throws IOException{
            if("rows-before-authority".equals(phase)&&beforeRows>0&&--beforeRows==0){beforeRows=-1;throw new IOException("Injected transaction failure");}
            if("authority-before-commit".equals(phase)&&beforeCommit){beforeCommit=false;throw new IOException("Injected archive transaction rollback");}
            if("after-commit".equals(phase)&&afterCommit){afterCommit=false;throw new IOException("Injected post-commit failure");}
        }
    }
    private static final class Selected implements ProductCatalogMutations.ClaimedOriginal {
        final Book book;final UUID receipt=UUID.randomUUID(),op=UUID.randomUUID();final byte[] bytes;final boolean cancel;
        boolean consumed,closed;
        Selected(String name,byte[] bytes,boolean cancel)throws Exception{this(name,bytes,cancel,"txt");}
        Selected(String name,byte[] bytes,boolean cancel,String format)throws Exception{
            this.bytes=bytes.clone();this.cancel=cancel;
            SourceProof proof=SourceProof.read(new ByteArrayInputStream(this.bytes),this.bytes.length,()->false);
            Ref ref=new Ref(UUID.randomUUID(),proof.rawSha,format,proof.size);
            book=new Book(UUID.randomUUID(),UUID.randomUUID(),name,format,Collections.singletonList("qa-saf"),Collections.emptyList(),"pdf".equals(format)?1:0,"{}",
                new JSONObject().put("contentHash",proof.fingerprint).put("metadata",new JSONObject().put("author","QA author").put("coverFront","Nested semantic value" )).toString(),Collections.singletonMap("source",ref));
        }
        public Book book(){return book;}public UUID operation(){return op;}
        public MediaLab.Source consume(UUID media)throws IOException{
            if(closed||consumed||!book.refs.get("source").id.equals(media))throw new IOException("Synthetic receipt replay");
            consumed=true;if(cancel)throw new IOException("Synthetic interrupted acquisition");
            return ()->new ByteArrayInputStream(bytes);
        }
        public void close(){closed=true;}
    }
    private static final class Admission implements ProductCatalogMutations.NativeAdmission {
        final Map<UUID,Selected> receipts=new HashMap<>();
        Selected issue(String title,byte[] raw,boolean cancel)throws Exception{
            Selected s=new Selected(title,raw,cancel);receipts.put(s.receipt,s);return s;
        }
        Selected issuePdf(String title,byte[] raw)throws Exception{
            Selected s=new Selected(title,raw,false,"pdf");receipts.put(s.receipt,s);return s;
        }
        public ProductCatalogMutations.ClaimedOriginal claim(String origin,UUID receipt,long generation)throws IOException{
            if(!"saf".equals(origin)||generation!=1)throw new IOException("Synthetic owner denied");
            Selected selected=receipts.remove(receipt);if(selected==null)throw new IOException("Synthetic receipt absent");return selected;
        }
    }
    private static final class Session implements AutoCloseable {
        final NormalizedStateStore store;final AndroidCatalog vault;final NativeBlobPort blobs;
        final ProductCatalogAuthority authority;final ProductCatalogMutations mutations;final Fault fault=new Fault();final Admission admission=new Admission();
        Session(Path root,boolean fresh)throws Exception{
            store=NormalizedStateStore.openProduct(root,fault);vault=AndroidCatalog.openProduct(root);
            store.enableRemovals();store.enableRestores();store.enableTranscript2(8*1024*1024);
            ProductMigrationJournal journal=store.productMigrationJournal();
            if(fresh){
                journal.begin(BROWSER,EXPORT,EXPECT);
                store.compareAndSet(0,new State(1,Mode.SHADOW,EXPORT,Collections.emptyMap(),Collections.emptyMap()));
                journal.transition(journal.read(),"COPYING","SEALED");
                store.compareAndSet(1,new State(2,Mode.ACTIVE,EXPORT,Collections.emptyMap(),Collections.emptyMap()));journal.reconcile(store.read());
            }
            blobs=new NativeBlobPort(root,vault,new ProductMediaPolicy(()->false),phase->{},()->false,true);
            authority=new ProductCatalogAuthority(store,blobs,journal,UUID.randomUUID(),()->true);
            mutations=new ProductCatalogMutations(authority,admission,()->{});
        }
        State state()throws IOException{return authority.status();}
        ProductCatalogMutations.ImportResult importSelected(Selected selected)throws IOException{
            return mutations.importOriginal(state().revision,"saf",selected.receipt,1);
        }
        Book live(UUID id)throws IOException{Book b=state().books.get(id);require(b!=null,"Missing live owner");return b;}
        public void close()throws Exception{try{authority.close();}finally{try{store.close();}finally{vault.close();}}}
    }
    private static JSONObject anchor(int index)throws JSONException{return new JSONObject().put("block","b"+index).put("offset",index);}
    private static Book advance(Session s,Book b,int position)throws Exception{
        JSONArray marks=new JSONArray();for(int i=1;i<=position;i++)marks.put(anchor(i));
        JSONObject reader=new JSONObject().put("anchor",anchor(position)).put("marks",marks).put("notes",new JSONArray());
        s.mutations.progress(s.state().revision,UUID.randomUUID(),b.id,b.incarnation,position,"text",reader,1200);
        s.mutations.move(s.state().revision,b.id,b.incarnation,Collections.singletonList(new JSONObject().put("id","qa"+position).put("title","Coleccion QA "+position).toString()));
        return s.live(b.id);
    }
    private static Receipt remove(Session s,Book b)throws Exception{
        Receipt receipt=s.mutations.remove(s.state().revision,UUID.randomUUID(),b.id,b.incarnation);
        require(s.store.removalForOwner(b.id,b.incarnation).matches(receipt),"Removal receipt mismatch");
        return receipt;
    }
    private static void restored(Book old,Selected selected,Book next)throws Exception{
        require(!old.id.equals(next.id)&&!old.incarnation.equals(next.incarnation)&&!old.refs.get("source").id.equals(next.refs.get("source").id),"Old owner reused");
        require(next.id.equals(selected.book.id)&&next.incarnation.equals(selected.book.incarnation)&&next.refs.equals(selected.book.refs),"Native admission changed");
        require(old.page==next.page&&old.title.equals(next.title)&&old.collections.equals(next.collections)&&old.aliases.equals(next.aliases)
            &&old.readerRecord.equals(next.readerRecord)&&old.legacyMetadata.equals(next.legacyMetadata),"Latest exact progress/collection/reader not restored");
    }
    private static void restoreTimeline(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"typed-restore-");
        Book latest,abandoned;Receipt firstRemoval,latestRemoval;UUID abandonedOp;
        try(Session s=new Session(root,true)){
            Book first=advance(s,s.importSelected(s.admission.issue("first.txt",RAW,false)).book,1);
            firstRemoval=remove(s,first);
            // RED on pre-restore product: this same exact source is denied, despite a valid removal receipt.
            Selected second=s.admission.issue("renamed.txt",RAW,false);
            Book secondLive=s.importSelected(second).book;restored(first,second,secondLive);
            require(s.store.restorationForRemoval(firstRemoval.op).done,"First removal receipt not consumed exactly once");
            latest=advance(s,secondLive,2);latestRemoval=remove(s,latest);
            Selected interrupted=s.admission.issue("abort.txt",RAW,true);abandonedOp=interrupted.op;
            denied(()->s.importSelected(interrupted));
            State pending=s.state();abandoned=pending.pending.get(abandonedOp);
            require(abandoned!=null&&!s.blobs.verify(abandoned.refs.get("source"))&&s.store.pendingRestore()!=null,"Missing incomplete typed restore");
            denied(()->s.mutations.recoverComplete(pending.revision,abandonedOp));
            s.fault.beforeRows=1;denied(()->s.mutations.abandonIncomplete(pending.revision,abandonedOp));
            require(s.state().revision==pending.revision&&s.state().pending.containsKey(abandonedOp),"Failed abandon was not atomic");
            s.fault.beforeCommit=true;denied(()->s.mutations.abandonIncomplete(pending.revision,abandonedOp));
            require(s.state().revision==pending.revision&&s.state().pending.containsKey(abandonedOp)&&!s.store.abandonedOperation(abandonedOp)&&s.store.restore(abandonedOp)!=null,"Archive/retirement did not roll back atomically");
            s.fault.afterCommit=true;denied(()->s.mutations.abandonIncomplete(pending.revision,abandonedOp));
        }
        try(Session s=new Session(root,false)){
            State cold=s.state();require(cold.pending.isEmpty()&&cold.retired.containsKey(abandoned.id),"Cold abandon missing");
            require(s.store.abandonedImportRetry(cold.retired.get(abandoned.id),cold.revision),"Typed abandoned evidence not verified");
            require(s.store.restorationForRemoval(latestRemoval.op)==null,"Abandoned intent consumed removal receipt");
            require(s.store.abandonedOperation(abandonedOp)&&s.store.restore(abandonedOp)==null,"Abandoned operation was not durably reserved");
            require(s.store.restorationForRemoval(firstRemoval.op).done,"Ancestor receipt lost");
            require(s.store.removalForOwner(latest.id,latest.incarnation).matches(latestRemoval)&&cold.retired.get(latest.id).readerRecord.equals(latest.readerRecord),"Old retirement witness changed");
            LogicalRepository replay=new LogicalRepository(s.store,s.blobs,(token,op,media)->{throw new IOException("No replay claim");});
            Selected replayed=s.admission.issue("replayed operation.txt",RAW,false);denied(()->replay.begin(cold.revision,abandonedOp,replayed.book));
            Book replayReplacement=new Book(replayed.book.id,replayed.book.incarnation,latest.title,latest.format,latest.aliases,latest.collections,latest.page,latest.readerRecord,latest.legacyMetadata,replayed.book.refs);
            denied(()->replay.beginRestore(cold.revision,abandonedOp,latestRemoval,replayReplacement));
            require(s.state().revision==cold.revision,"Abandoned operation replay changed authority");
            Selected retry=s.admission.issue("retry.txt",RAW,false);
            s.fault.beforeRows=2;denied(()->s.importSelected(retry));
            State staged=s.state();Book pending=staged.pending.get(retry.op);
            require(pending!=null&&s.blobs.verify(pending.refs.get("source")),"Complete staged source unavailable after transaction failure");
            denied(()->s.mutations.abandonIncomplete(staged.revision,retry.op));
            Book result=s.mutations.recoverComplete(staged.revision,retry.op);restored(latest,retry,result);
            require(s.state().pending.isEmpty()&&s.store.restorationForRemoval(latestRemoval.op).done,"Typed recovery did not consume latest removal once");
            denied(()->s.mutations.recoverComplete(staged.revision,retry.op));
            long rev=s.state().revision;Selected duplicate=s.admission.issue("another name.txt",RAW,false);
            ProductCatalogMutations.ImportResult dup=s.importSelected(duplicate);
            require(dup.duplicate&&dup.book.id.equals(result.id)&&s.state().revision==rev,"Live duplicate changed restored owner");
            denied(()->s.mutations.progress(rev,abandonedOp,result.id,result.incarnation,result.page,"page",JSONObject.NULL,1200));
            require(s.state().revision==rev&&s.live(result.id).readerRecord.equals(result.readerRecord),"Archived op reused as reader receipt");
            Selected different=s.admission.issue("same title.txt","different bytes".getBytes(StandardCharsets.UTF_8),false);
            Book distinct=s.importSelected(different).book;require(!distinct.id.equals(result.id)&&s.state().books.size()==2,"Different bytes were not distinct");
        }
    }
    private static byte[] jpeg(int color)throws IOException{
        Bitmap image=Bitmap.createBitmap(16,16,Bitmap.Config.ARGB_8888);
        try{image.eraseColor(color);ByteArrayOutputStream out=new ByteArrayOutputStream();
            require(image.compress(Bitmap.CompressFormat.JPEG,90,out),"Synthetic JPEG unavailable");return out.toByteArray();
        }finally{image.recycle();}
    }
    private static Book assignCover(Session s,Book before,String role,int color)throws Exception{
        byte[] bytes=jpeg(color);SourceProof proof=SourceProof.read(new ByteArrayInputStream(bytes),bytes.length,()->false);
        Ref ref=new Ref(UUID.randomUUID(),proof.rawSha,"image/jpeg",proof.size);UUID token=UUID.randomUUID(),op=UUID.randomUUID();long rev=s.state().revision;
        s.mutations.assignCover(rev,before.id,before.incarnation,role,token,1,(revision,entry,incarnation,requested,receipt,generation)->{
            require(revision==rev&&entry.equals(before.id)&&incarnation.equals(before.incarnation)&&role.equals(requested)&&token.equals(receipt)&&generation==1,"Synthetic cover owner mismatch");
            return new ProductCatalogMutations.ClaimedCover(){
                boolean consumed;
                public Ref ref(){return ref;}public String color(){return "#123456";}public UUID operation(){return op;}
                public MediaLab.Source consume()throws IOException{if(consumed)throw new IOException("Cover replay");consumed=true;return ()->new ByteArrayInputStream(bytes);}
                public void close(){}
            };
        });
        Book result=s.live(before.id);require(ref.equals(result.refs.get(role))&&s.blobs.verify(ref),"Assigned cover not durable");return result;
    }
    private static void restoredWithoutCover(Session s,Book retired,Selected claim,Book next,String expectedMetadata,Receipt removal)throws Exception{
        require(next.id.equals(claim.book.id)&&next.incarnation.equals(claim.book.incarnation)&&next.refs.equals(claim.book.refs),"Cover restore reused old owner or ref");
        require(retired.page==next.page&&retired.readerRecord.equals(next.readerRecord)&&retired.collections.equals(next.collections)&&retired.aliases.equals(next.aliases)&&retired.title.equals(next.title),"Cover restore lost latest reader or collection");
        require(next.legacyMetadata.equals(expectedMetadata),"Cover metadata leaked or unrelated metadata changed");
        Book old=s.state().retired.get(retired.id);require(old!=null&&removal.digest.equals(Codec.digestBooks(Collections.singletonMap(old.id,old)))&&old.legacyMetadata.equals(retired.legacyMetadata)&&old.refs.equals(retired.refs),"Retired owner or removal digest changed");
        for(String role:Arrays.asList("coverFront","coverBack")){
            if(old.refs.containsKey(role))require(s.blobs.verify(old.refs.get(role)),"Retired immutable cover bytes lost");
            denied(()->s.authority.openCover(s.state().revision,old.id,old.incarnation,role));
            denied(()->s.authority.openCover(s.state().revision,next.id,next.incarnation,role));
        }
    }
    private static void coverTimeline(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"cover-restore-");Book latest;Receipt removal;Selected retry;String metadata;
        try(Session s=new Session(root,true)){
            Book source=s.importSelected(s.admission.issue("cover.txt",RAW,false)).book;metadata=source.legacyMetadata;
            Book decorated=assignCover(s,assignCover(s,source,"coverFront",0xff123456),"coverBack",0xff654321);
            Book old=advance(s,decorated,1);Receipt firstRemoval=remove(s,old);Selected first=s.admission.issue("renamed.txt",RAW,false);
            LogicalRepository repository=new LogicalRepository(s.store,s.blobs,(token,op,media)->{throw new IOException("No replay claim");});
            Book tampered=new Book(first.book.id,first.book.incarnation,old.title,old.format,old.aliases,old.collections,old.page,old.readerRecord,new JSONObject(metadata).put("other","tampered").toString(),first.book.refs);
            denied(()->repository.beginRestore(s.state().revision,UUID.randomUUID(),firstRemoval,tampered));
            Book next=s.importSelected(first).book;restoredWithoutCover(s,old,first,next,metadata,firstRemoval);
            latest=advance(s,assignCover(s,next,"coverFront",0xffaabbcc),2);removal=remove(s,latest);
            Selected cancelled=s.admission.issue("cover-abandon.txt",RAW,true);denied(()->s.importSelected(cancelled));
            State incomplete=s.state();s.mutations.abandonIncomplete(incomplete.revision,cancelled.op);
            require(s.store.restorationForRemoval(removal.op)==null,"Abandoned covered restore consumed removal");
            retry=s.admission.issue("cover-retry.txt",RAW,false);s.fault.beforeRows=2;denied(()->s.importSelected(retry));
            require(s.blobs.verify(s.state().pending.get(retry.op).refs.get("source")),"Covered restore staged source absent");
        }
        try(Session s=new Session(root,false)){
            Book next=s.mutations.recoverComplete(s.state().revision,retry.op);restoredWithoutCover(s,latest,retry,next,metadata,removal);
            require(s.store.restorationForRemoval(removal.op).done&&s.state().pending.isEmpty(),"Cold covered restoration did not consume latest receipt once");
        }
    }
    private static byte[] pdf()throws IOException{
        PdfDocument document=new PdfDocument();try{
            PdfDocument.Page page=document.startPage(new PdfDocument.PageInfo.Builder(100,150,1).create());
            page.getCanvas().drawColor(0xffabcdef);document.finishPage(page);ByteArrayOutputStream out=new ByteArrayOutputStream();document.writeTo(out);return out.toByteArray();
        }finally{document.close();}
    }
    private static CatalogTranscriptStore.Owner transcriptOwner(Session s,Book book)throws IOException{
        Ref ref=book.refs.get("source");return new CatalogTranscriptStore.Owner(s.state().revision,book.id,book.incarnation,ref.id,ref.sha,ref.size,1);
    }
    /** R50.5 discarded cache, not reader annotations. An old cache-only head cannot bind to a new owner. */
    private static void cacheOnlyPdfTimeline(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"pdf-cache-restore-");byte[] bytes=pdf();
        try(Session s=new Session(root,true)){
            Book old=s.importSelected(s.admission.issuePdf("old.pdf",bytes)).book;
            CatalogTranscriptStore transcript=s.store.transcript2();CatalogTranscriptStore.Head head=transcript.open(transcriptOwner(s,old),"es");
            require(head!=null&&head.done==0&&s.store.hasTranscriptHistory(old),"Old cache-only transcript head absent");
            require(!new JSONObject(old.readerRecord).has("text"),"Expected no text annotations");
            Book textRecord=new Book(old.id,old.incarnation,old.title,old.format,old.aliases,old.collections,old.page,new JSONObject().put("text",new JSONObject().put("anchor",anchor(1))).toString(),old.legacyMetadata,old.refs);
            require(!LogicalRepository.restorableOriginal(textRecord),"Unverified PDF text anchor became restorable");
            Receipt receipt=remove(s,old);Selected fresh=s.admission.issuePdf("new.pdf",bytes);Book next=s.importSelected(fresh).book;restored(old,fresh,next);
            require(s.store.hasTranscriptHistory(old)&&!s.store.hasTranscriptHistory(next)&&transcript.metadata(transcriptOwner(s,next))==null,"Old transcript leaked to fresh owner");
            denied(()->transcript.metadata(transcriptOwner(s,old)));require(s.store.restorationForRemoval(receipt.op).done,"Cache-only PDF removal not consumed");
        }
    }
    /** Seed two already-existing exact-copy owners in disposable state to model ambiguous retirements. */
    private static void ambiguousTimeline(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"ambiguous-restore-");
        try(Session s=new Session(root,true)){
            Book a=s.importSelected(s.admission.issue("copy one.txt",RAW,false)).book;
            Selected other=s.admission.issue("copy two.txt",RAW,false);Book b=other.book;
            UUID token=UUID.randomUUID();LogicalRepository seed=new LogicalRepository(s.store,s.blobs,(t,op,media)->{
                if(!token.equals(t)||!other.op.equals(op)||!b.refs.get("source").id.equals(media))throw new IOException("Fixture source denied");return other.consume(media);
            });
            long rev=s.state().revision;seed.begin(rev,other.op,b);seed.ingest(rev+1,other.op,b.refs.get("source").id,token);seed.commit(rev+1,other.op);other.close();
            remove(s,a);remove(s,b);long before=s.state().revision;
            denied(()->s.importSelected(s.admission.issue("ambiguous.txt",RAW,false)));
            require(s.state().revision==before&&s.state().pending.isEmpty()&&s.state().books.isEmpty(),"Ambiguous retired source mutated authority");
        }
    }
    /** Corrupt only an isolated retired receipt AFTER exact bytes reach the pending vault. */
    private static void wrongDigestTimeline(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"bad-removal-digest-");Receipt removed;Book old;UUID operation;long revision;
        try(Session s=new Session(root,true)){
            old=advance(s,s.importSelected(s.admission.issue("original.txt",RAW,false)).book,1);removed=remove(s,old);
            Selected retry=s.admission.issue("retry.txt",RAW,false);operation=retry.op;
            s.fault.beforeRows=2;denied(()->s.importSelected(retry));State staged=s.state();revision=staged.revision;
            require(staged.pending.containsKey(operation)&&s.blobs.verify(staged.pending.get(operation).refs.get("source")),"Expected verified interrupted restore");
        }
        try(SQLiteDatabase db=SQLiteDatabase.openDatabase(root.resolve("logical-normalized-product.sqlite").toString(),null,SQLiteDatabase.OPEN_READWRITE)){
            db.execSQL("UPDATE removal_receipts SET digest=? WHERE op_id=?",new Object[]{String.join("",Collections.nCopies(64,"f")),removed.op.toString()});
        }
        try(Session s=new Session(root,false)){
            try{s.mutations.recoverComplete(revision,operation);throw new AssertionError("Cold commit accepted wrong old removal digest");}
            catch(IOException expected){require("Retired removal digest".equals(expected.getMessage()),"Wrong digest rejected for unexpected reason: "+expected.getMessage());}
            State state=s.state();require(state.revision==revision&&state.pending.containsKey(operation)&&state.books.isEmpty(),"Wrong digest published a replacement");
            require(state.retired.get(old.id).readerRecord.equals(old.readerRecord),"Wrong digest changed retired history");
        }
    }
    public static void main(String[] args)throws Exception{
        require(args.length==1&&args[0].startsWith("/data/local/tmp/bh-legacy-history-"),"Disposable Android root required");
        restoreTimeline(Paths.get(args[0]));coverTimeline(Paths.get(args[0]));cacheOnlyPdfTimeline(Paths.get(args[0]));ambiguousTimeline(Paths.get(args[0]));wrongDigestTimeline(Paths.get(args[0]));
        System.out.println("PASS ProductSingleSourceRestore: actual SQLite/vault; two cycles, exact latest reader, abandon/cold retry and typed recovery");
    }
}
