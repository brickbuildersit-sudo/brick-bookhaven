package lab.bookhaven.logical;

import android.database.sqlite.SQLiteDatabase;
import android.graphics.Bitmap;
import android.graphics.pdf.PdfDocument;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.channels.FileChannel;
import java.security.MessageDigest;
import java.nio.file.*;
import java.util.*;
import java.util.zip.*;
import org.json.*;
import lab.bookhaven.AndroidCatalog;
import lab.bookhaven.MediaLab;
import org.brick.bookhaven.r13.ProductEpubCoverNativeTest;
import org.brick.bookhaven.r13.ProductCbrMetadataNativeTest;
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
        int beforeRows=-1,afterCommitAt=-1;boolean afterCommit=false,beforeCommit=false,mediaChunk=false;
        void media(String phase)throws IOException{if(mediaChunk&&"chunk".equals(phase)){mediaChunk=false;throw new IOException("Synthetic second-pass stream interruption");}}
        public void phase(String phase)throws IOException{
            if("rows-before-authority".equals(phase)&&beforeRows>0&&--beforeRows==0){beforeRows=-1;throw new IOException("Injected transaction failure");}
            if("authority-before-commit".equals(phase)&&beforeCommit){beforeCommit=false;throw new IOException("Injected archive transaction rollback");}
            if("after-commit".equals(phase)&&afterCommitAt>0&&--afterCommitAt==0){afterCommitAt=-1;throw new IOException("Injected indexed post-commit failure");}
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
        final Map<UUID,ProductCatalogMutations.ClaimedOriginal> receipts=new HashMap<>();
        Selected issue(String title,byte[] raw,boolean cancel)throws Exception{
            Selected s=new Selected(title,raw,cancel);receipts.put(s.receipt,s);return s;
        }
        Selected issuePdf(String title,byte[] raw)throws Exception{
            Selected s=new Selected(title,raw,false,"pdf");receipts.put(s.receipt,s);return s;
        }
        Selected issueEpub(String title,byte[] raw)throws Exception{
            Selected s=new Selected(title,raw,false,"epub");receipts.put(s.receipt,s);return s;
        }
        Selected issueCbz(String title,byte[] raw)throws Exception{
            Selected s=new Selected(title,raw,false,"cbz");receipts.put(s.receipt,s);return s;
        }
        public ProductCatalogMutations.ClaimedOriginal claim(String origin,UUID receipt,long generation)throws IOException{
            if(!"saf".equals(origin)||generation!=1)throw new IOException("Synthetic owner denied");
            ProductCatalogMutations.ClaimedOriginal selected=receipts.remove(receipt);if(selected==null)throw new IOException("Synthetic receipt absent");return selected;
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
            blobs=new NativeBlobPort(root,vault,new ProductMediaPolicy(()->false),fault::media,()->false,true);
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
            require(LogicalRepository.restorableOriginal(textRecord),"PDF source restore must retain historical text even before proof");
            Receipt receipt=remove(s,old);Selected fresh=s.admission.issuePdf("new.pdf",bytes);Book next=s.importSelected(fresh).book;restored(old,fresh,next);
            require(s.store.hasTranscriptHistory(old)&&!s.store.hasTranscriptHistory(next)&&transcript.metadata(transcriptOwner(s,next))==null,"Old transcript leaked to fresh owner");
            denied(()->transcript.metadata(transcriptOwner(s,old)));require(s.store.restorationForRemoval(receipt.op).done,"Cache-only PDF removal not consumed");
        }
    }
    private static byte[] twoPagePdf()throws IOException{
        PdfDocument document=new PdfDocument();try{
            for(int i=1;i<=2;i++){PdfDocument.Page page=document.startPage(new PdfDocument.PageInfo.Builder(100,150,i).create());page.getCanvas().drawColor(0xffabcdef+i);document.finishPage(page);}
            ByteArrayOutputStream out=new ByteArrayOutputStream();document.writeTo(out);return out.toByteArray();
        }finally{document.close();}
    }
    private static JSONObject pdfAnchor(int offset)throws JSONException{return new JSONObject().put("block","p1-b0").put("offset",offset);}
    private static JSONObject pdfText(int offset)throws JSONException{
        return new JSONObject().put("anchor",pdfAnchor(offset)).put("audio",pdfAnchor(2)).put("marks",new JSONArray().put(pdfAnchor(1)))
            .put("notes",new JSONArray().put(new JSONObject().put("block","p1-b0").put("start",1).put("end",4).put("text","QA").put("created",123)))
            .put("magic",new JSONObject().put("page",pdfAnchor(2)).put("index",3)).put("languageOverride","es");
    }
    private static JSONObject pdfGraphic()throws JSONException{
        return new JSONObject().put("index",1).put("mode","ltr").put("double",false).put("brightness",0.9).put("margin",false).put("graphic",true);
    }
    private static CatalogTranscriptStore.Owner twoPageOwner(Session s,Book book)throws IOException{
        Ref ref=book.refs.get("source");return new CatalogTranscriptStore.Owner(s.state().revision,book.id,book.incarnation,ref.id,ref.sha,ref.size,2);
    }
    private static void sealPdfPage(Session s,Book book,String value)throws Exception{sealPdfPage(s,book,value,1);}
    private static void sealPdfPage(Session s,Book book,String value,int page)throws Exception{
        CatalogTranscriptStore t=s.store.transcript2();CatalogTranscriptStore.Owner o=twoPageOwner(s,book);CatalogTranscriptStore.Head h=t.open(o,"es");
        JSONObject block=new JSONObject().put("id","p"+page+"-b0").put("kind","paragraph").put("text",value).put("sourcePage",page).put("chapter",JSONObject.NULL).put("offset",0).put("sourceRef",JSONObject.NULL);
        byte[] bytes=utf8(new JSONObject().put("version",1).put("format","pdf").put("sourcePage",page).put("language","es").put("extraction","native").put("ocrConfidence",JSONObject.NULL).put("ocrRegions",0)
            .put("blocks",new JSONArray().put(block)).put("chapters",new JSONArray()).put("length",value.length()+2));
        String hash=CatalogTranscriptStore.digest(bytes);CatalogTranscriptStore.Begin b=t.begin(o,h.epoch,page,bytes.length,hash);
        t.push(o,h.epoch,b.token,0,bytes,hash);t.seal(o,h.epoch,b.token,"es");
    }
    private static void pdfHistoricalStatus(Session s,Book book,String kind,int page)throws Exception{
        ProductPreparedHistory.Status status=s.mutations.preparedHistory(book,b->2);
        require(status.kind.equals(kind)&&status.anchorPage==page,"Unexpected historical prepared status "+status.kind);
    }
    private static void denyPdfText(Session s,Book book)throws Exception{
        long revision=s.state().revision;
        denied(()->s.mutations.progress(revision,UUID.randomUUID(),book.id,book.incarnation,1,"text",pdfText(3),2));
        require(s.state().revision==revision&&s.live(book.id).readerRecord.equals(book.readerRecord),"Unresolved text mutated historical record");
    }
    private static void resetIntermediatePdf(Session s,Book book)throws Exception{
        CatalogTranscriptStore t=s.store.transcript2();CatalogTranscriptStore.Owner owner=twoPageOwner(s,book);
        CatalogTranscriptStore.Head head=t.open(owner,"es");byte[] bytes="incomplete".getBytes(StandardCharsets.UTF_8);
        t.begin(owner,head.epoch,1,bytes.length,CatalogTranscriptStore.digest(bytes));
        require(t.resetIncomplete(owner,head.epoch)==head.epoch+1,"Intermediate prepared reset not witnessed");
    }
    private static void deniedPreparedDelta(Session s,Book book,JSONObject delta)throws Exception{
        long revision=s.state().revision;
        denied(()->s.mutations.progress(revision,UUID.randomUUID(),book.id,book.incarnation,1,"text",delta,2));
        require(s.state().revision==revision&&s.live(book.id).readerRecord.equals(book.readerRecord),"Invalid prepared delta changed authority");
    }
    private static JSONObject badPdfAnchor(String block,int offset)throws JSONException{return new JSONObject().put("block",block).put("offset",offset);}
    private static JSONObject badPdfNote(String block,int end)throws JSONException{
        return new JSONObject().put("block",block).put("start",0).put("end",end).put("text","QA").put("created",456);
    }
    private static void denyRestoredPreparedDeltas(Session s,Book book)throws Exception{
        for(JSONObject invalid:Arrays.asList(badPdfAnchor("p999-b0",0),badPdfAnchor("p1-b999",0),badPdfAnchor("p1-b0",999999))){
            deniedPreparedDelta(s,book,pdfText(3).put("anchor",invalid));deniedPreparedDelta(s,book,pdfText(3).put("audio",invalid));
            JSONObject mark=pdfText(3);mark.getJSONArray("marks").put(invalid);deniedPreparedDelta(s,book,mark);
            deniedPreparedDelta(s,book,pdfText(3).put("magic",new JSONObject().put("page",invalid).put("index",1)));
        }
        for(JSONObject invalid:Arrays.asList(badPdfNote("p999-b0",1),badPdfNote("p1-b999",1),badPdfNote("p1-b0",999999))){
            JSONObject note=pdfText(3);note.getJSONArray("notes").put(invalid);deniedPreparedDelta(s,book,note);
        }
    }
    private static void verifiedPdfProgress(Session s,Book book,int mode)throws Exception{
        int page=mode>=10?2:1;
        JSONObject delta=pdfText(3);
        if(page==2)delta.put("anchor",new JSONObject().put("block","p2-b0").put("offset",3));
        State before=s.state();String changed=ReaderDelta.mergePreparedPdf(book.readerRecord,page,2,delta);
        Map<UUID,Book> rows=new LinkedHashMap<>(before.books);rows.put(book.id,book.progress(page,changed));
        State forged=before.next(before.mode,before.exportDigest,rows,before.pending);
        Receipt fake=new Receipt(UUID.randomUUID(),book.id,book.incarnation,before.revision,EXPORT,"text");
        denied(()->s.store.compareAndSet(before.revision,forged));
        denied(()->s.store.compareAndSetReceipt(before.revision,forged,fake));
        require(s.store.receipt(fake.op)==null&&s.state().revision==before.revision,"Generic prepared mutation bypass");
        UUID op=UUID.randomUUID();
        if(mode==8)s.fault.afterCommit=true;
        if(mode==9)s.fault.beforeCommit=true;
        if(mode==8||mode==9){
            denied(()->s.mutations.progress(before.revision,op,book.id,book.incarnation,page,"text",delta,2));
            if(mode==9){
                require(s.store.receipt(op)==null&&s.state().revision==before.revision&&s.live(book.id).readerRecord.equals(book.readerRecord),"Typed prepared rollback leaked");
                return;
            }
            require(s.store.receipt(op)!=null&&s.state().revision==before.revision+1&&s.live(book.id).readerRecord.equals(changed),"Typed prepared postcommit lost");
            denied(()->s.mutations.progress(before.revision,op,book.id,book.incarnation,page,"text",delta,2));
            return;
        }
        s.mutations.progress(before.revision,op,book.id,book.incarnation,page,"text",delta,2);
    }
    private static void preparedPdfTimeline(Path parent,int mode)throws Exception{
        Path root=Files.createTempDirectory(parent,"pdf-history-restore-");byte[] raw=twoPagePdf();
        Book old,intermediate,next;Receipt removed;
        try(Session s=new Session(root,mode!=2)){
            Book first=mode==2?seedMissingPdfText(s,raw,1000):s.importSelected(s.admission.issuePdf("old.pdf",raw)).book;
            sealPdfPage(s,first,"Texto sintetico de prueba.");
            if(mode!=2)s.mutations.progress(s.state().revision,UUID.randomUUID(),first.id,first.incarnation,1,"text",pdfText(2),2);
            old=s.live(first.id);removed=remove(s,old);Selected fresh=s.admission.issuePdf("fresh.pdf",raw);
            intermediate=s.importSelected(fresh).book;restored(old,fresh,intermediate);
            pdfHistoricalStatus(s,intermediate,ProductPreparedHistory.UNRESOLVED,0);denyPdfText(s,intermediate);
            s.mutations.progress(s.state().revision,UUID.randomUUID(),intermediate.id,intermediate.incarnation,2,"graphic",pdfGraphic(),2);
            intermediate=s.live(intermediate.id);
            require(intermediate.page==2&&ReaderDelta.canonical(new JSONObject(intermediate.readerRecord).get("text")).equals(ReaderDelta.canonical(new JSONObject(old.readerRecord).get("text"))),"Graphic path lost historical text");
            if(mode==1||mode==3){
                sealPdfPage(s,intermediate,"Texto sintetico distinto.");
                pdfHistoricalStatus(s,intermediate,ProductPreparedHistory.UNRESOLVED,0);denyPdfText(s,intermediate);
            }
            if(mode==4){resetIntermediatePdf(s,intermediate);pdfHistoricalStatus(s,intermediate,ProductPreparedHistory.UNRESOLVED,0);}
            if(mode>=5){
                sealPdfPage(s,intermediate,"Texto sintetico de prueba.");pdfHistoricalStatus(s,intermediate,ProductPreparedHistory.VERIFIED,1);
                if(mode>=10)sealPdfPage(s,intermediate,"Segunda pagina sintetica.",2);
                verifiedPdfProgress(s,intermediate,mode);
                intermediate=s.live(intermediate.id);
            }
            remove(s,intermediate);Selected again=s.admission.issuePdf("again.pdf",raw);next=s.importSelected(again).book;restored(intermediate,again,next);
            pdfHistoricalStatus(s,next,ProductPreparedHistory.UNRESOLVED,0);denyPdfText(s,next);
        }
        if(mode==6||mode==7)try(SQLiteDatabase db=SQLiteDatabase.openDatabase(root.resolve("logical-normalized-product.sqlite").toString(),null,SQLiteDatabase.OPEN_READWRITE)){
            if(mode==6)db.execSQL("UPDATE product_prepared_history SET manifest=? WHERE entry_id=?",new Object[]{EXPORT,intermediate.id.toString()});
            else db.execSQL("DELETE FROM product_prepared_history WHERE entry_id=?",new Object[]{intermediate.id.toString()});
        }
        try(Session s=new Session(root,false)){
            next=s.live(next.id);require(s.store.removalForOwner(old.id,old.incarnation).matches(removed)&&s.state().retired.get(old.id).readerRecord.equals(old.readerRecord),"Historical retirement changed");
            require(!s.store.hasTranscriptHistory(next),"Fresh owner inherited retired transcript");
            sealPdfPage(s,next,mode==1?"Texto sintetico distinto.":"Texto sintetico de prueba.");
            if(mode>=10)sealPdfPage(s,next,mode==11?"Segunda pagina alterada.":"Segunda pagina sintetica.",2);
            if(mode==1||mode==2||mode==6||mode==7||mode==11){pdfHistoricalStatus(s,next,ProductPreparedHistory.UNRESOLVED,0);denyPdfText(s,next);return;}
            pdfHistoricalStatus(s,next,ProductPreparedHistory.VERIFIED,mode==10?2:1);
            require(next.page==(mode==5||mode==8?1:2),"Historical anchor status moved graphic page");
            denyRestoredPreparedDeltas(s,next);
            s.mutations.progress(s.state().revision,UUID.randomUUID(),next.id,next.incarnation,1,"text",pdfText(3),2);
            require(new JSONObject(s.live(next.id).readerRecord).getJSONObject("text").getJSONObject("anchor").getInt("offset")==3,"Fresh exact proof did not unlock text");
            denied(()->s.store.transcript2().metadata(twoPageOwner(s,old)));
        }
    }
    private static Book seedMissingPdfText(Session s,byte[] raw,int offset)throws Exception{
        Selected fixture=new Selected("legacy.pdf",raw,false,"pdf");Book base=fixture.book;
        JSONObject history=pdfText(offset);
        JSONObject metadata=new JSONObject(base.legacyMetadata).put("entryId",base.id.toString()).put("incarnation",base.incarnation.toString()).put("title",base.title).put("format",base.format).put("pdfKey",UUID.randomUUID().toString());
        Book old=new Book(base.id,base.incarnation,base.title,base.format,base.aliases,base.collections,1,new JSONObject().put("text",history).toString(),metadata.toString(),base.refs);
        LegacyExport export=new LegacyExport(Collections.singletonList(old));
        JSONObject shelf=new JSONObject().put("books",new JSONArray().put(metadata)).put("bookIndex",0);
        byte[] inventory=utf8(new JSONObject().put("bookhaven-lab-state",shelf.toString()).put("bookhaven-lab-state-recovery-v1",JSONObject.NULL).put("bookhaven.reader.v2",new JSONObject().put("entry:"+old.id,history).toString()).put("bookhaven.comic.reader.v1",JSONObject.NULL));
        ProductMigrationJournal journal=s.store.productMigrationJournal();LogicalRepository repository=new LogicalRepository(s.store,s.blobs,(t,o,m)->{throw new IOException("No native copy claim");});
        ProductCatalogMigration migration=new ProductCatalogMigration(s.store,s.blobs,repository,journal);String browser=CatalogTranscriptStore.digest(inventory);
        migration.begin(browser,EXPECT,export);journal.saveInventory(export.digest,inventory);migration.stage(export.digest,old.refs.get("source").id,()->new ByteArrayInputStream(raw));
        migration.cutover(export.digest,new ProductCatalogMigration.NativeCutoverGuard(){
            public boolean browserFrozenAndCurrent(String digest){return browser.equals(digest);}
            public boolean completeDerivedProof(String digest,String expectation)throws IOException{
                try{State state=s.store.read();journal.inventory(digest).verifyLive(state);return export.digest.equals(digest)&&EXPECT.equals(expectation)&&state.books.get(old.id).readerRecord.equals(old.readerRecord);}catch(JSONException e){throw new IOException(e);}
            }
            public boolean authorized(){return true;}
        });
        return s.live(old.id);
    }
    private static void missingPdfHistory(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"pdf-missing-history-");byte[] raw=twoPagePdf();
        try(Session s=new Session(root,false)){
            Book old=seedMissingPdfText(s,raw,2);require(!s.store.hasTranscriptHistory(old),"Missing-history fixture has old cache");
            remove(s,old);Selected fresh=s.admission.issuePdf("fresh.pdf",raw);Book next=s.importSelected(fresh).book;restored(old,fresh,next);
            sealPdfPage(s,next,"Texto sintetico de prueba.");
            pdfHistoricalStatus(s,next,ProductPreparedHistory.UNRESOLVED,0);denyPdfText(s,next);
            s.mutations.progress(s.state().revision,UUID.randomUUID(),next.id,next.incarnation,2,"graphic",pdfGraphic(),2);
            require(s.live(next.id).page==2&&ReaderDelta.canonical(new JSONObject(s.live(next.id).readerRecord).get("text")).equals(ReaderDelta.canonical(new JSONObject(old.readerRecord).get("text"))),"Missing old witness altered text");
        }
    }
    private static byte[] utf8(JSONObject object){return object.toString().getBytes(StandardCharsets.UTF_8);}
    private static JSONObject legacyTxtStructure()throws JSONException{
        JSONArray blocks=new JSONArray();int cursor=0;String[] text=new String(RAW,StandardCharsets.UTF_8).split("\\n\\n");
        for(int i=0;i<text.length;i++){
            blocks.put(new JSONObject().put("id","b"+i).put("kind","paragraph").put("text",text[i]).put("sourcePage",JSONObject.NULL).put("chapter",JSONObject.NULL).put("offset",cursor).put("sourceRef",JSONObject.NULL));cursor+=text[i].length()+2;
        }
        return new JSONObject().put("version",1).put("format","txt").put("blocks",blocks).put("chapters",new JSONArray()).put("length",cursor);
    }
    private static final class LegacyTxtSeed{
        final Book book;final byte[] envelope;final JSONObject oldMetadata;
        LegacyTxtSeed()throws Exception{this(false);}
        LegacyTxtSeed(boolean wrongOwner)throws Exception{this("txt",RAW,legacyTxtStructure(),wrongOwner);}
        LegacyTxtSeed(String format,byte[] original,JSONObject structure,boolean wrongOwner)throws Exception{
            SourceProof raw=SourceProof.read(new ByteArrayInputStream(original),original.length,()->false);String title="Migrated QA "+format.toUpperCase(Locale.ROOT);UUID entry=UUID.randomUUID(),inc=UUID.randomUUID(),key=UUID.randomUUID();
            oldMetadata=new JSONObject().put("entryId",entry.toString()).put("incarnation",inc.toString()).put("title",title).put("format",format).put("contentHash",raw.rawSha).put("textKey",key.toString());
            byte[] payload=utf8(new JSONObject().put("content",new String(RAW,StandardCharsets.UTF_8)).put("structure",structure));
            byte[] descriptor=utf8(new JSONObject().put("version",2).put("representation","legacy-derived-v2").put("entryId",(wrongOwner?UUID.randomUUID():entry).toString()).put("incarnation",inc.toString()).put("format",format).put("historicalHash",raw.rawSha).put("profile","semantic-text").put("legacyKey",key.toString()).put("size",payload.length).put("sha",CatalogTranscriptStore.digest(payload)));
            ByteArrayOutputStream out=new ByteArrayOutputStream();DataOutputStream wire=new DataOutputStream(out);wire.writeInt(0x42484c32);wire.writeInt(descriptor.length);wire.write(descriptor);wire.write(payload);wire.flush();envelope=out.toByteArray();
            Ref source=new Ref(UUID.randomUUID(),CatalogTranscriptStore.digest(envelope),ProductLegacyDerivedV2.KIND,envelope.length);
            book=new Book(entry,inc,title,format,Arrays.asList(raw.rawSha,key.toString()),Collections.emptyList(),0,"{}",oldMetadata.toString(),Collections.singletonMap("source",source));
        }
    }
    private static void seedLegacyTxt(Session s,LegacyTxtSeed... seeds)throws Exception{
        List<Book> books=new ArrayList<>();JSONArray shelfBooks=new JSONArray();for(LegacyTxtSeed seed:seeds){books.add(seed.book);shelfBooks.put(seed.oldMetadata);}
        LegacyExport export=new LegacyExport(books);
        JSONObject shelf=new JSONObject().put("books",shelfBooks).put("bookIndex",0);
        byte[] inventory=utf8(new JSONObject().put("bookhaven-lab-state",shelf.toString()).put("bookhaven-lab-state-recovery-v1",JSONObject.NULL).put("bookhaven.reader.v2",JSONObject.NULL).put("bookhaven.comic.reader.v1",JSONObject.NULL));
        ProductMigrationJournal journal=s.store.productMigrationJournal();LogicalRepository repository=new LogicalRepository(s.store,s.blobs,(t,o,m)->{throw new IOException("No native copy claim");});
        ProductCatalogMigration migration=new ProductCatalogMigration(s.store,s.blobs,repository,journal);String browser=CatalogTranscriptStore.digest(inventory);
        migration.begin(browser,EXPECT,export);journal.saveInventory(export.digest,inventory);for(LegacyTxtSeed seed:seeds)migration.stage(export.digest,seed.book.refs.get("source").id,()->new ByteArrayInputStream(seed.envelope));
        migration.cutover(export.digest,new ProductCatalogMigration.NativeCutoverGuard(){
            public boolean browserFrozenAndCurrent(String digest){return browser.equals(digest);}
            public boolean completeDerivedProof(String digest,String expectation)throws IOException{
                try{journal.inventory(digest).verifyLive(s.store.read());return export.digest.equals(digest)&&EXPECT.equals(expectation);}catch(JSONException e){throw new IOException(e);}
            }
            public boolean authorized(){return true;}
        });
    }
    private static void assertDerivedRestored(Session s,Book old,Selected raw,Book next,Receipt removed)throws Exception{
        require(next.id.equals(raw.book.id)&&next.incarnation.equals(raw.book.incarnation)&&!old.id.equals(next.id)&&!old.incarnation.equals(next.incarnation),"Derived restore reused owner");
        Ref newRef=next.refs.get("source"),oldRef=old.refs.get("source");require(next.representation==Representation.LEGACY_DERIVED_V2&&old.format.equals(next.format)&&!newRef.id.equals(oldRef.id)&&!newRef.id.equals(raw.book.refs.get("source").id)&&!newRef.sha.equals(oldRef.sha),"Derived replacement media identity/proof");
        JSONObject oldHeader=s.blobs.verifyProductDerived(old).descriptor,newHeader=s.blobs.verifyProductDerived(next).descriptor;
        require(oldHeader.getString("sha").equals(newHeader.getString("sha"))&&oldHeader.getLong("size")==newHeader.getLong("size")&&oldHeader.getString("historicalHash").equals(newHeader.getString("historicalHash")),"Derived payload changed");
        require(old.page==next.page&&old.readerRecord.equals(next.readerRecord)&&old.collections.equals(next.collections)&&old.aliases.equals(next.aliases)&&old.legacyMetadata.equals(next.legacyMetadata),"Latest legacy reader lost");
        Book retired=s.state().retired.get(old.id);require(retired!=null&&removed.digest.equals(Codec.digestBooks(Collections.singletonMap(retired.id,retired)))&&s.blobs.verify(oldRef),"Old derived bytes/removal changed");
    }
    private static void expectDerivedDenial(Checked action,String message)throws Exception{
        try{action.run();throw new AssertionError("Generic derived mutation accepted");}
        catch(IOException expected){require(message.equals(expected.getMessage()),"Unexpected derived denial: "+expected.getMessage());}
    }
    private static void denyGenericDerivedSourceRewrite(Session s,Book old)throws Exception{
        State before=s.state();Ref source=old.refs.get("source");Ref changed=new Ref(UUID.randomUUID(),source.sha,source.kind,source.size);
        Book replacement=new Book(old.id,old.incarnation,old.title,old.format,old.aliases,old.collections,old.page,old.readerRecord,old.legacyMetadata,Collections.singletonMap("source",changed));
        Map<UUID,Book> live=new LinkedHashMap<>(before.books);live.put(old.id,replacement);State attempted=before.next(before.mode,before.exportDigest,live,before.pending);
        expectDerivedDenial(()->s.store.compareAndSet(before.revision,attempted),"Derived ACTIVE source requires typed transition");
        require(s.state().revision==before.revision&&s.live(old.id).refs.equals(old.refs),"Generic derived source changed authority");
    }
    private static State retireDerivedRow(State before,Book row)throws IOException{
        Map<UUID,Book> live=new LinkedHashMap<>(before.books),retired=new LinkedHashMap<>(before.retired);live.remove(row.id);retired.put(row.id,row);
        return new State(before.revision+1,before.mode,before.exportDigest,live,before.pending,retired);
    }
    private static void denyDerivedRetirement(Session s,Book old)throws Exception{
        State before=s.state();String digest=Codec.digestBooks(Collections.singletonMap(old.id,old));Ref source=old.refs.get("source");
        Book fabricated=new Book(UUID.randomUUID(),UUID.randomUUID(),old.title,old.format,old.aliases,old.collections,old.page,old.readerRecord,old.legacyMetadata,Collections.singletonMap("source",new Ref(UUID.randomUUID(),source.sha,source.kind,source.size)));
        State invented=retireDerivedRow(before,fabricated);Receipt inventedReceipt=new Receipt(UUID.randomUUID(),fabricated.id,fabricated.incarnation,before.revision,Codec.digestBooks(Collections.singletonMap(fabricated.id,fabricated)),"remove");
        expectDerivedDenial(()->s.store.compareAndSet(before.revision,invented),"Derived retirement requires prior live owner");
        expectDerivedDenial(()->s.store.compareAndSetReceipt(before.revision,invented,inventedReceipt),"Derived removal receipt requires new live retirement");
        Book alteredSource=new Book(old.id,old.incarnation,old.title,old.format,old.aliases,old.collections,old.page,old.readerRecord,old.legacyMetadata,Collections.singletonMap("source",new Ref(UUID.randomUUID(),source.sha,source.kind,source.size)));
        Book alteredRow=new Book(old.id,old.incarnation,old.title,old.format,old.aliases,old.collections,old.page+1,old.readerRecord,old.legacyMetadata,old.refs);
        for(Book changed:Arrays.asList(alteredSource,alteredRow)){
            State attempt=retireDerivedRow(before,changed);Receipt forged=new Receipt(UUID.randomUUID(),old.id,old.incarnation,before.revision,Codec.digestBooks(Collections.singletonMap(changed.id,changed)),"remove");
            expectDerivedDenial(()->s.store.compareAndSetReceipt(before.revision,attempt,forged),"Derived retirement changed live owner");
            require(s.store.receipt(forged.op)==null,"Changed derived row issued receipt");
        }
        State exact=retireDerivedRow(before,old);expectDerivedDenial(()->s.store.compareAndSet(before.revision,exact),"Derived retirement requires exact removal receipt");
        for(Receipt wrong:Arrays.asList(new Receipt(UUID.randomUUID(),old.id,old.incarnation,before.revision,String.join("",Collections.nCopies(64,"f")),"remove"),new Receipt(UUID.randomUUID(),old.id,old.incarnation,before.revision,digest,"page"),new Receipt(UUID.randomUUID(),old.id,UUID.randomUUID(),before.revision,digest,"remove"),new Receipt(UUID.randomUUID(),old.id,old.incarnation,before.revision+1,digest,"remove"))){
            expectDerivedDenial(()->s.store.compareAndSetReceipt(before.revision,exact,wrong),"Derived retirement requires exact removal receipt");require(s.store.receipt(wrong.op)==null,"Incorrect removal receipt persisted");
        }
        State after=s.state();require(after.revision==before.revision&&after.pending.isEmpty()&&after.retired.isEmpty()&&s.store.receipt(inventedReceipt.op)==null,"Generic retirement changed authority");
        require(digest.equals(Codec.digestBooks(Collections.singletonMap(old.id,s.live(old.id)))),"Derived live row changed");
    }
    private static void denySecondDerivedRemoval(Session s,Book retired,Receipt original)throws Exception{
        State before=s.state();String digest=Codec.digestBooks(Collections.singletonMap(retired.id,retired));
        Receipt forged=new Receipt(UUID.randomUUID(),retired.id,retired.incarnation,before.revision,digest,"remove");
        State unchanged=before.next(before.mode,before.exportDigest,before.books,before.pending);
        expectDerivedDenial(()->s.store.compareAndSetReceipt(before.revision,unchanged,forged),"Derived removal receipt requires new live retirement");
        State after=s.state();require(after.revision==before.revision&&after.retired.containsKey(retired.id)&&s.store.receipt(forged.op)==null,"Second derived removal changed authority");
        require(digest.equals(Codec.digestBooks(Collections.singletonMap(retired.id,after.retired.get(retired.id)))),"Second derived receipt changed retired row");
        if(original==null)denied(()->s.store.removalForOwner(retired.id,retired.incarnation));else{require(s.store.removalForOwner(retired.id,retired.incarnation).matches(original),"Actual removal receipt changed");}
    }
    private static void denyGenericDerivedInsert(Session s,Book old)throws Exception{
        State before=s.state();Ref original=old.refs.get("source"),ref=new Ref(UUID.randomUUID(),original.sha,original.kind,original.size);
        Book fabricated=new Book(UUID.randomUUID(),UUID.randomUUID(),old.title,old.format,old.aliases,old.collections,old.page,old.readerRecord,old.legacyMetadata,Collections.singletonMap("source",ref));
        UUID op=UUID.randomUUID();State pending=before.next(before.mode,before.exportDigest,before.books,Collections.singletonMap(op,fabricated));
        expectDerivedDenial(()->s.store.compareAndSet(before.revision,pending),"Derived ACTIVE insertion requires typed begin");
        Map<UUID,Book> live=new LinkedHashMap<>(before.books);live.put(fabricated.id,fabricated);State direct=before.next(before.mode,before.exportDigest,live,Collections.emptyMap());
        expectDerivedDenial(()->s.store.compareAndSet(before.revision,direct),"Derived ACTIVE insertion requires typed begin");
        State after=s.state();require(after.revision==before.revision&&after.pending.isEmpty()&&after.books.isEmpty()&&s.store.restore(op)==null,"Generic derived insert changed authority");
    }
    private static void denyGenericDerivedPublication(Session s,State pending,RestoreRecord intent,Book staged)throws Exception{
        Map<UUID,Book> live=new LinkedHashMap<>(pending.books);live.put(staged.id,staged);State published=pending.next(pending.mode,pending.exportDigest,live,Collections.emptyMap());
        String why="Derived TXT pending requires typed transition";
        expectDerivedDenial(()->s.store.compareAndSet(pending.revision,published),why);
        Receipt forged=new Receipt(UUID.randomUUID(),staged.id,staged.incarnation,pending.revision,Codec.digestBooks(Collections.singletonMap(staged.id,staged)),"page");
        expectDerivedDenial(()->s.store.compareAndSetReceipt(pending.revision,published,forged),why);
        State unrelated=pending.next(pending.mode,pending.exportDigest,pending.books,pending.pending);
        expectDerivedDenial(()->s.store.compareAndSet(pending.revision,unrelated),why);
        State after=s.state();Book row=after.pending.get(intent.op);RestoreRecord still=s.store.restore(intent.op);
        require(after.revision==pending.revision&&row!=null&&after.books.isEmpty()&&still!=null&&!still.done&&still.same(intent)&&s.store.receipt(forged.op)==null,"Generic derived publication changed authority");
        require(Codec.digestBooks(Collections.singletonMap(row.id,row)).equals(Codec.digestBooks(Collections.singletonMap(staged.id,staged))),"Generic derived mutation changed pending row");
    }
    private static void assertDerivedDuplicate(Session s,Book live,Selected incoming,Book root)throws Exception{
        State before=s.state();String rows=Codec.digestBooks(before.books),retired=Codec.digestBooks(before.retired);
        ProductCatalogMutations.ImportResult result=s.importSelected(incoming);
        ProductDerivedTxtRestore.Duplicate proof=result.derivedDuplicate;
        require(result.duplicate&&result.derived==null&&proof!=null&&result.book.id.equals(live.id)&&result.book.incarnation.equals(live.incarnation),"Derived duplicate ACK owner");
        require(proof.operation.equals(incoming.op)&&proof.rootEntry.equals(root.id)&&proof.rootIncarnation.equals(root.incarnation)&&proof.rawSha.equals(incoming.book.refs.get("source").sha)&&proof.rawSize==incoming.bytes.length,"Derived duplicate raw/root ACK");
        require(proof.graphic==("cbz".equals(live.format)||"epub".equals(live.format)&&!new JSONObject(live.legacyMetadata).isNull("comicKey")),"Derived duplicate ACK profile");
        State after=s.state();
        require(before.revision==after.revision&&rows.equals(Codec.digestBooks(after.books))&&retired.equals(Codec.digestBooks(after.retired))&&after.pending.isEmpty(),"Derived duplicate changed rows/revision");
        require(incoming.consumed&&incoming.closed&&!s.blobs.verify(incoming.book.refs.get("source"))&&s.store.receipt(incoming.op)==null&&s.store.restore(incoming.op)==null,"Derived duplicate created authority or reused admission");
    }
    private static void denyBusyDerivedDuplicate(Session s,Book live,Selected incoming)throws Exception{
        long revision=s.state().revision;Ref ref=live.refs.get("source");
        UUID handle=s.authority.openDerived(revision,live.id,live.incarnation,ref.id);
        try{
            denied(()->s.importSelected(incoming));require(s.state().revision==revision&&!incoming.consumed&&incoming.closed,"Busy derived duplicate consumed source or changed revision");
            ProductCatalogWindow w=s.authority.readWindow("derived",handle,revision,0,3);
            require(Arrays.equals(w.payload(),new byte[]{0x42,0x48,0x4c}),"Busy duplicate revoked existing reader");s.authority.retireWindow(w);
        }finally{s.authority.closeOriginal(handle);}
    }
    private static void denyForgedDerivedDuplicate(Session s,Selected incoming)throws Exception{
        incoming.bytes[0]^=1;State before=s.state();String rows=Codec.digestBooks(before.books);
        denied(()->s.importSelected(incoming));require(s.state().revision==before.revision&&s.state().pending.isEmpty()&&rows.equals(Codec.digestBooks(s.state().books)),"Forged raw duplicate changed authority");
        require(!s.blobs.verify(incoming.book.refs.get("source")),"Forged raw duplicate ingested");
    }
    private static void derivedDuplicateAmbiguity(Path parent,int mode)throws Exception{
        Path root=Files.createTempDirectory(parent,"derived-duplicate-ambiguity-");LegacyTxtSeed first=new LegacyTxtSeed();
        try(Session s=new Session(root,false)){
            if(mode==0){first.oldMetadata.remove("contentHash");seedLegacyTxt(s,first);}
            else{LegacyTxtSeed other=new LegacyTxtSeed();seedLegacyTxt(s,first,other);if(mode==2)remove(s,s.live(other.book.id));}
            long revision=s.state().revision;String rows=Codec.digestBooks(s.state().books);
            denied(()->s.importSelected(s.admission.issue("ambiguous-duplicate.txt",RAW,false)));
            require(s.state().revision==revision&&rows.equals(Codec.digestBooks(s.state().books))&&s.state().pending.isEmpty(),"Unproven derived duplicate changed authority");
        }
    }
    private static void derivedDifferentBytes(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"derived-different-bytes-");LegacyTxtSeed seed=new LegacyTxtSeed();
        try(Session s=new Session(root,false)){
            seedLegacyTxt(s,seed);byte[] different=RAW.clone();different[0]^=1;
            Selected incoming=s.admission.issue("distinct.txt",different,false);ProductCatalogMutations.ImportResult result=s.importSelected(incoming);
            require(!result.duplicate&&result.derivedDuplicate==null&&result.book.representation==Representation.ORIGINAL&&s.state().books.size()==2,"Different raw bytes incorrectly deduplicated");
        }
    }
    /** RED under current product: same migrated TXT synthetic raw SHA is rejected on reimport. */
    private static void derivedTxtTimeline(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"derived-txt-restore-");LegacyTxtSeed seed=new LegacyTxtSeed();Book latest;Receipt latestRemoval;Selected recovery;
        try(Session s=new Session(root,false)){
            seedLegacyTxt(s,seed);denyGenericDerivedSourceRewrite(s,s.live(seed.book.id));Book old=advance(s,s.live(seed.book.id),1);
            denyBusyDerivedDuplicate(s,old,s.admission.issue("busy.txt",RAW,false));denyForgedDerivedDuplicate(s,s.admission.issue("forged.txt",RAW,false));
            assertDerivedDuplicate(s,old,s.admission.issue("duplicate-root.txt",RAW,false),seed.book);denyDerivedRetirement(s,old);Receipt removed=remove(s,old);denySecondDerivedRemoval(s,old,removed);denyGenericDerivedInsert(s,old);
            Selected altered=s.admission.issue("altered.txt",RAW,false);altered.bytes[0]^=1;long rev=s.state().revision;denied(()->s.importSelected(altered));require(s.state().revision==rev&&s.state().pending.isEmpty(),"Altered raw changed authority");
            Selected first=s.admission.issue("renamed.txt",RAW,false);Book next=s.importSelected(first).book;assertDerivedRestored(s,old,first,next,removed);
            assertDerivedDuplicate(s,next,s.admission.issue("duplicate-rebound.txt",RAW,false),seed.book);
            latest=advance(s,next,2);latestRemoval=remove(s,latest);
            Selected interrupted=s.admission.issue("abandoned-derived.txt",RAW,false);s.fault.afterCommit=true;denied(()->s.importSelected(interrupted));State incomplete=s.state();
            require(incomplete.pending.containsKey(interrupted.op)&&!s.blobs.verify(incomplete.pending.get(interrupted.op).refs.get("source")),"Expected derived admission committed before copy crash");
            Book abandoned=incomplete.pending.get(interrupted.op);denyGenericDerivedPublication(s,incomplete,s.store.restore(interrupted.op),abandoned);denied(()->s.store.abandonProductRestore(incomplete.revision,interrupted.op,abandoned));
            s.mutations.abandonIncomplete(incomplete.revision,interrupted.op);require(s.store.restorationForRemoval(latestRemoval.op)==null,"Abandoned derived intent consumed latest history");
            denied(()->s.store.abandonedImportRetry(s.state().retired.get(abandoned.id),s.state().revision));denySecondDerivedRemoval(s,s.state().retired.get(abandoned.id),null);
            recovery=s.admission.issue("cold-derived.txt",RAW,false);
            s.fault.beforeRows=2;denied(()->s.importSelected(recovery));require(s.state().pending.containsKey(recovery.op),"Expected typed derived recovery intent");
        }
        try(Session s=new Session(root,false)){
            State pending=s.state();RestoreRecord intent=s.store.restore(recovery.op);Book staged=pending.pending.get(recovery.op);denyGenericDerivedPublication(s,pending,intent,staged);
            LogicalRepository generic=new LogicalRepository(s.store,s.blobs,(t,o,m)->{throw new IOException("No raw claim");});denied(()->generic.commitRestore(intent));
            Map<UUID,Book> live=new LinkedHashMap<>(pending.books);live.put(staged.id,staged);
            denied(()->s.store.compareAndSetRestore(pending.revision,pending.next(pending.mode,pending.exportDigest,live,Collections.emptyMap()),intent.completed()));
            Book next=s.mutations.recoverComplete(s.state().revision,recovery.op);assertDerivedRestored(s,latest,recovery,next,latestRemoval);
            require(s.store.restorationForRemoval(latestRemoval.op).done&&s.state().pending.isEmpty(),"Derived recovery receipt not consumed exactly once");
            assertDerivedDuplicate(s,next,s.admission.issue("duplicate-after-abandon.txt",RAW,false),seed.book);
        }
    }
    private static void deniedDerivedRoot(Path parent,int mode)throws Exception{
        Path root=Files.createTempDirectory(parent,"deny-derived-root-");LegacyTxtSeed first=new LegacyTxtSeed(mode==2);
        try(Session s=new Session(root,false)){
            if(mode==2){denied(()->seedLegacyTxt(s,first));require(s.state().mode==Mode.SHADOW,"Wrong envelope owner activated");return;}
            if(mode==0)first.oldMetadata.remove("contentHash"); // inventory lacks raw origin; no inferred alias
            if(mode==1){LegacyTxtSeed second=new LegacyTxtSeed();seedLegacyTxt(s,first,second);remove(s,s.live(second.book.id));}else seedLegacyTxt(s,first);
            remove(s,s.live(first.book.id));long revision=s.state().revision;denied(()->s.importSelected(s.admission.issue("denied-root.txt",RAW,false)));
            require(s.state().revision==revision&&s.state().pending.isEmpty()&&s.state().books.isEmpty(),"Unproven derived root changed authority");
        }
    }
    private static void zipEntry(ZipOutputStream zip,String name,String value)throws IOException{
        byte[] bytes=value.getBytes(StandardCharsets.UTF_8);CRC32 crc=new CRC32();crc.update(bytes);ZipEntry entry=new ZipEntry(name);
        entry.setMethod(ZipEntry.STORED);entry.setSize(bytes.length);entry.setCompressedSize(bytes.length);entry.setCrc(crc.getValue());entry.setTime(315532800000L);zip.putNextEntry(entry);zip.write(bytes);zip.closeEntry();
    }
    private static byte[] epubFixture()throws IOException{
        ByteArrayOutputStream raw=new ByteArrayOutputStream();try(ZipOutputStream zip=new ZipOutputStream(raw)){
            zipEntry(zip,"mimetype","application/epub+zip");
            zipEntry(zip,"META-INF/container.xml","<container version='1.0' xmlns='urn:oasis:names:tc:opendocument:xmlns:container'><rootfiles><rootfile full-path='OEBPS/content.opf' media-type='application/oebps-package+xml'/></rootfiles></container>");
            zipEntry(zip,"OEBPS/content.opf","<package xmlns='http://www.idpf.org/2007/opf' version='3.0' unique-identifier='id'><metadata xmlns:dc='http://purl.org/dc/elements/1.1/'><dc:title>Migrated QA EPUB</dc:title><dc:identifier id='id'>qa-reflow</dc:identifier><dc:language>es</dc:language></metadata><manifest><item id='c1' href='c1.xhtml' media-type='application/xhtml+xml'/><item id='c2' href='c2.xhtml' media-type='application/xhtml+xml'/><item id='c3' href='c3.xhtml' media-type='application/xhtml+xml'/></manifest><spine><itemref idref='c1'/><itemref idref='c2'/><itemref idref='c3'/></spine></package>");
            String[] paragraphs=new String(RAW,StandardCharsets.UTF_8).split("\\n\\n");
            for(int i=0;i<paragraphs.length;i++)zipEntry(zip,"OEBPS/c"+(i+1)+".xhtml","<html xmlns='http://www.w3.org/1999/xhtml'><head><title>QA</title></head><body><p>"+paragraphs[i]+"</p></body></html>");
        }return raw.toByteArray();
    }
    private static JSONObject legacyEpubStructure(String unsafeRef)throws JSONException{
        JSONObject doc=legacyTxtStructure().put("format","epub");JSONArray blocks=doc.getJSONArray("blocks");
        for(int i=0;i<blocks.length();i++)blocks.getJSONObject(i).put("sourceRef",i==0&&unsafeRef!=null?unsafeRef:"OEBPS/c"+(i+1)+".xhtml");return doc;
    }
    private static Book advanceEpub(Session s,Book b,int position)throws Exception{
        Book advanced=advance(s,b,position);JSONObject prior=new JSONObject(advanced.readerRecord).getJSONObject("text");
        JSONArray notes=prior.optJSONArray("notes");if(notes==null)notes=new JSONArray();notes.put(new JSONObject().put("block","b"+position).put("start",0).put("end",position+1).put("text","Nota QA "+position).put("created",position));prior.put("notes",notes).put("audio",anchor(position));
        s.mutations.progress(s.state().revision,UUID.randomUUID(),advanced.id,advanced.incarnation,position,"text",prior,1200);return s.live(advanced.id);
    }
    private static void derivedEpubTimeline(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"derived-epub-restore-");byte[] raw=epubFixture();Path rawFile=root.resolve("qa-source.epub");Files.write(rawFile,raw,StandardOpenOption.CREATE_NEW);ProductOriginalPolicy.validate(rawFile,"epub",()->false);
        LegacyTxtSeed seed=new LegacyTxtSeed("epub",raw,legacyEpubStructure(null),false);Book latest;Receipt removed;Selected retry;
        try(Session s=new Session(root,false)){
            seedLegacyTxt(s,seed);Book old=advanceEpub(s,s.live(seed.book.id),1);
            assertDerivedDuplicate(s,old,s.admission.issueEpub("duplicate-root.epub",raw),seed.book);Receipt first=remove(s,old);
            Selected altered=s.admission.issueEpub("altered.epub",raw);altered.bytes[0]^=1;long revision=s.state().revision;denied(()->s.importSelected(altered));require(s.state().revision==revision&&s.state().pending.isEmpty(),"Altered EPUB changed authority");
            Selected selected=s.admission.issueEpub("renamed.epub",raw);Book next=s.importSelected(selected).book;assertDerivedRestored(s,old,selected,next,first);
            assertDerivedDuplicate(s,next,s.admission.issueEpub("duplicate-rebound.epub",raw),seed.book);
            // Keep the old annotation prefix while advancing the second cycle.
            JSONObject text=new JSONObject(next.readerRecord).getJSONObject("text");JSONArray marks=text.getJSONArray("marks");marks.put(anchor(2));text.put("marks",marks).put("anchor",anchor(2));
            s.mutations.progress(s.state().revision,UUID.randomUUID(),next.id,next.incarnation,2,"text",text,1200);
            s.mutations.move(s.state().revision,next.id,next.incarnation,Collections.singletonList(new JSONObject().put("id","qa2").put("title","Coleccion QA 2").toString()));
            latest=s.live(next.id);removed=remove(s,latest);retry=s.admission.issueEpub("cold.epub",raw);s.fault.beforeRows=2;denied(()->s.importSelected(retry));
        }
        try(Session s=new Session(root,false)){
            State pending=s.state();RestoreRecord intent=s.store.restore(retry.op);Book staged=pending.pending.get(retry.op);denyGenericDerivedPublication(s,pending,intent,staged);
            Book next=s.mutations.recoverComplete(pending.revision,retry.op);assertDerivedRestored(s,latest,retry,next,removed);
            require(new JSONObject(next.readerRecord).getJSONObject("text").getJSONArray("notes").length()==1,"EPUB annotation not retained");
        }
    }
    private static ProductCatalogMutations.ImportResult nativeEpubRestore(Session s,Path root,byte[] raw,boolean tamper,Runnable afterExtract)throws Exception{
        try(ProductEpubCoverNativeTest.Admission admission=new ProductEpubCoverNativeTest.Admission(root,tamper,afterExtract)){
            ProductCatalogMutations mutations=new ProductCatalogMutations(s.authority,admission,()->{});
            return mutations.importOriginal(s.state().revision,"saf",admission.issue(raw),1);
        }
    }
    private static void verifyRestoredEpub(Session s,Book old,ProductCatalogMutations.ImportResult result,long revision,String outcome,String imageSha)throws Exception{
        Book live=result.book;require(result.derived!=null&&!result.duplicate&&result.embedded!=null&&outcome.equals(result.embedded.status),"Embedded EPUB outcome");
        require(old.readerRecord.equals(live.readerRecord)&&old.collections.equals(live.collections)&&old.aliases.equals(live.aliases)&&old.title.equals(live.title)&&old.page==live.page,"Embedded EPUB changed historical reader");
        require(!old.id.equals(live.id)&&!old.incarnation.equals(live.incarnation)&&!old.refs.get("source").id.equals(live.refs.get("source").id),"Embedded EPUB owner reused");
        require(s.state().retired.get(old.id).refs.equals(old.refs)&&s.state().retired.get(old.id).legacyMetadata.equals(old.legacyMetadata),"Retired EPUB cover changed");
        for(Ref oldRef:old.refs.values())require(s.blobs.verify(oldRef),"Retired EPUB media lost");
        if("COMMITTED".equals(outcome)){
            Ref cover=live.refs.get("coverFront");Receipt r=result.embedded.receipt;
            require(live.refs.size()==2&&cover.equals(result.embedded.ref)&&"image/jpeg".equals(cover.kind)&&s.blobs.verify(cover)&&imageSha.equals(result.embedded.imageSha),"Embedded EPUB normalized image proof");
            for(Ref oldRef:old.refs.values())require(!oldRef.id.equals(cover.id),"Embedded EPUB reused old ref");
            require("embedded".equals(new JSONObject(live.legacyMetadata).getString("coverFrontKind"))&&s.state().revision==revision+3&&r.before==revision+2&&s.store.receipt(r.op).matches(r),"Embedded EPUB separate receipt");
        }else{
            require(live.refs.size()==1&&s.state().revision==revision+2&&!new JSONObject(live.legacyMetadata).has("coverFront")&&!new JSONObject(live.legacyMetadata).has("coverBack"),"Missing cover affected restored source");
        }
    }
    private static void epubEmbeddedTimeline(Path parent,int mode)throws Exception{
        Path root=Files.createTempDirectory(parent,"embedded-epub-restore-");byte[] raw=ProductEpubCoverNativeTest.fixture(mode<=4?mode:1);
        LegacyTxtSeed seed=new LegacyTxtSeed("epub",raw,legacyEpubStructure(null),false);
        try(Session s=new Session(root,false)){
            seedLegacyTxt(s,seed);Book old=advanceEpub(s,s.live(seed.book.id),1);
            old=assignCover(s,assignCover(s,old,"coverFront",0xff123456),"coverBack",0xffabcdef);
            remove(s,old);long revision=s.state().revision;
            if(mode==6)s.fault.beforeRows=3;
            ProductCatalogMutations.ImportResult result=nativeEpubRestore(s,root,raw,mode==5,()->{if(mode==7)s.fault.afterCommit=true;});
            String status=mode==2?"NONE":mode<=1||mode==7?"COMMITTED":"UNAVAILABLE";
            String imageSha=mode==0?ProductEpubCoverNativeTest.LEGACY_SHA:ProductEpubCoverNativeTest.MODERN_SHA;
            verifyRestoredEpub(s,old,result,revision,status,imageSha);
            Book live=result.book;long noOp=s.state().revision;String digest=Codec.digestBooks(s.state().books);
            ProductCatalogMutations.ImportResult duplicate=nativeEpubRestore(s,root,raw,false,()->{throw new AssertionError("Duplicate tried cover extraction");});
            require(duplicate.duplicate&&duplicate.embedded==null&&s.state().revision==noOp&&Codec.digestBooks(s.state().books).equals(digest),"Embedded EPUB duplicate mutated covers");
            if(mode==1){
                remove(s,live);long second=s.state().revision;
                ProductCatalogMutations.ImportResult again=nativeEpubRestore(s,root,raw,false,()->{});
                verifyRestoredEpub(s,live,again,second,"COMMITTED",imageSha);
            }
        }
    }
    private static void denyDerivedEpub(Path parent,String unsafe,boolean wrongOwner)throws Exception{
        Path root=Files.createTempDirectory(parent,"deny-derived-epub-");byte[] raw=epubFixture();LegacyTxtSeed seed=new LegacyTxtSeed("epub",raw,legacyEpubStructure(unsafe),wrongOwner);
        try(Session s=new Session(root,false)){
            if(wrongOwner){denied(()->seedLegacyTxt(s,seed));require(s.state().mode==Mode.SHADOW,"Wrong EPUB owner activated");return;}
            seedLegacyTxt(s,seed);remove(s,s.live(seed.book.id));long revision=s.state().revision;denied(()->s.importSelected(s.admission.issueEpub("unsafe.epub",raw)));
            require(s.state().revision==revision&&s.state().pending.isEmpty()&&s.state().books.isEmpty(),"Unsafe EPUB sourceRef changed authority");
        }
    }
    private static String sparseDigest(long length,long middle)throws Exception{
        MessageDigest hash=MessageDigest.getInstance("SHA-256");byte[] buffer=new byte[64*1024];
        for(long at=0;at<length;){int n=(int)Math.min(length-at,buffer.length);Arrays.fill(buffer,(byte)0);
            if(at==0)buffer[0]=0x41;if(at<=middle&&middle<at+n)buffer[(int)(middle-at)]=0x55;if(at<=length-1&&length-1<at+n)buffer[(int)(length-1-at)]=0x7e;hash.update(buffer,0,n);at+=n;}
        StringBuilder hex=new StringBuilder();for(byte b:hash.digest())hex.append(String.format(Locale.ROOT,"%02x",b&255));return hex.toString();
    }
    private static void expectRangeDenial(Checked action,String message)throws Exception{
        try{action.run();throw new AssertionError("Unsafe range accepted");}catch(IOException expected){require(message.equals(expected.getMessage()),"Unexpected range denial: "+expected.getMessage());}
    }
    /** Direct bounded streaming proof: sparse fixture, NOT a claim to large graphic runtime. */
    private static void largeDerivedProof(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"large-derived-proof-");Path file=root.resolve("sparse-proof.bin");long size=SourceProof.SOURCE_LIMIT+17L,middle=size/2;
        try(RandomAccessFile out=new RandomAccessFile(file.toFile(),"rw")){out.setLength(size);out.seek(0);out.write(0x41);out.seek(middle);out.write(0x55);out.seek(size-1);out.write(0x7e);}
        String sha=sparseDigest(size,middle);FileChannel raw=FileChannel.open(file,StandardOpenOption.READ);int[] releases={0};
        expectRangeDenial(()->new VerifiedRangeReader(raw,()->releases[0]++,sha,size,()->false),"Source size");
        require(!raw.isOpen()&&releases[0]==1,"Raw failed-cap reader leaked its lease/channel");
        try(InputStream in=Files.newInputStream(file)){SourceProof proof=SourceProof.readVerifiedDerived(in,size,()->false);require(proof.size==size&&sha.equals(proof.rawSha),"Large derived bounded digest mismatch");}
        InputStream forbidden=new InputStream(){public int read(){throw new AssertionError("Oversize proof read data");}};
        expectRangeDenial(()->SourceProof.readVerifiedDerived(forbidden,ProductLegacyDerivedV2.MAX_SIZE+1,()->false),"Source limit");
        expectRangeDenial(()->SourceProof.read(forbidden,SourceProof.SOURCE_LIMIT+1L,()->false),"Source limit");
        try(InputStream in=Files.newInputStream(file)){expectRangeDenial(()->SourceProof.readVerifiedDerived(in,size,()->true),"Source owner revoked");}
        try(RandomAccessFile in=new RandomAccessFile(file.toFile(),"r")){require(in.read()==0x41,"Sparse first marker");in.seek(middle);require(in.read()==0x55,"Sparse middle marker");in.seek(size-1);require(in.read()==0x7e,"Sparse final marker");}
        // Exact disposable test file only, no recursive deletion; no media/catalog data is involved.
        Files.delete(file);
        System.out.println("PASS derived-only source proof above 120MiB; raw denied; streaming SHA exact (not large graphic runtime)");
    }
    private static void verifyTypedRange(Session s,Book book,byte[] bytes)throws Exception{
        long revision=s.state().revision;Ref ref=book.refs.get("source");
        denied(()->s.authority.openDerived(revision,UUID.randomUUID(),book.incarnation,ref.id));
        denied(()->s.authority.openDerived(revision,book.id,UUID.randomUUID(),ref.id));
        denied(()->s.authority.openDerived(revision,book.id,book.incarnation,UUID.randomUUID()));
        denied(()->s.authority.openOriginal(revision,book.id,book.incarnation,ref.id));
        Book wrong=new Book(UUID.randomUUID(),book.incarnation,book.title,book.format,book.aliases,book.collections,book.page,book.readerRecord,book.legacyMetadata,book.refs);
        denied(()->s.blobs.verifyDerivedRead(wrong));denied(()->s.blobs.openVerifiedDerivedRead(null));
        UUID handle=s.authority.openDerived(revision,book.id,book.incarnation,ref.id);
        for(int offset:new int[]{0,bytes.length/2,bytes.length-3}){
            ProductCatalogWindow w=s.authority.readWindow("derived",handle,revision,offset,3);require(Arrays.equals(w.payload(),Arrays.copyOfRange(bytes,offset,offset+3)),"Typed derived range bytes changed");
            require(s.authority.deliverWindow(w,()->{}),"Current typed window denied");
        }
        denied(()->s.authority.readWindow("derived",handle,revision,0,ProductCatalogWindow.MAX_WINDOW+1));denied(()->s.authority.readWindow("derived",handle,revision,bytes.length,1));
        s.authority.closeOriginal(handle);denied(()->s.authority.readWindow("derived",handle,revision,0,1));
        UUID cancel=s.authority.openDerived(revision,book.id,book.incarnation,ref.id);ProductCatalogWindow pending=s.authority.readWindow("derived",cancel,revision,0,3);
        s.authority.revokeDocument();require(!s.authority.deliverWindow(pending,()->{throw new AssertionError("Revoked derived window delivered");}),"Revoked derived window accepted");
        denied(()->s.authority.readWindow("derived",cancel,revision,0,1));
    }
    private static void derivedRangeOwnerContract(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"typed-derived-range-");LegacyTxtSeed seed=new LegacyTxtSeed();
        try(Session s=new Session(root,false)){seedLegacyTxt(s,seed);verifyTypedRange(s,s.live(seed.book.id),seed.envelope);}
        System.out.println("PASS actual small BHL2 owner-bound range first/middle/last, close/revoke, wrong owner/ref/bounds denied");
    }
    private static byte[] png(int color)throws IOException{
        Bitmap bitmap=Bitmap.createBitmap(100,150,Bitmap.Config.ARGB_8888);try{bitmap.eraseColor(color);ByteArrayOutputStream out=new ByteArrayOutputStream();require(bitmap.compress(Bitmap.CompressFormat.PNG,100,out),"Synthetic comic PNG unavailable");return out.toByteArray();}finally{bitmap.recycle();}
    }
    private static void zipBytes(ZipOutputStream zip,String name,byte[] bytes)throws IOException{
        CRC32 crc=new CRC32();crc.update(bytes);ZipEntry entry=new ZipEntry(name);entry.setMethod(ZipEntry.STORED);entry.setSize(bytes.length);entry.setCompressedSize(bytes.length);entry.setCrc(crc.getValue());entry.setTime(315532800000L);zip.putNextEntry(entry);zip.write(bytes);zip.closeEntry();
    }
    private static final class LegacyCbzSeed{
        final Book book;final JSONObject legacy,withoutCover;final byte[] raw,envelope,cover;final byte[][] pages;
        LegacyCbzSeed(boolean wrongHeader,boolean wrongPage,boolean wrongReader)throws Exception{this("cbz",wrongHeader,wrongPage,wrongReader,0);}
        LegacyCbzSeed(String format,boolean wrongHeader,boolean wrongPage,boolean wrongReader,int keyMode)throws Exception{
            if("cbr".equals(format)){pages=new byte[][]{Arrays.copyOfRange(CBR_RAW,532,843),Arrays.copyOfRange(CBR_RAW,177,489)};raw=CBR_RAW.clone();}
            else{pages=new byte[][]{png(0xff123456),png(0xff987654)};ByteArrayOutputStream archive=new ByteArrayOutputStream();try(ZipOutputStream zip=new ZipOutputStream(archive)){
                if("epub".equals(format))fixedEpubPackage(zip);
                zipBytes(zip,"pages/2.png",pages[1]);zipBytes(zip,"pages/1.png",pages[0]);
            }raw=archive.toByteArray();}
            cover=jpeg(0xff123456);String rawSha=CatalogTranscriptStore.digest(raw);UUID entry=UUID.randomUUID(),inc=UUID.randomUUID(),key=UUID.randomUUID(),coverKey=UUID.randomUUID();
            withoutCover=new JSONObject().put("entryId",entry.toString()).put("incarnation",inc.toString()).put("title","Migrated QA "+format.toUpperCase(Locale.ROOT)).put("format",format).put("contentHash",rawSha).put("comicKey",key.toString()).put("metadata",new JSONObject().put("pages",2).put("direction","rtl")).put("legacyShelfProgress",new JSONObject().put("position",0).put("bookmark",1).put("pdfPage",JSONObject.NULL));
            if(keyMode==1)withoutCover.put("textKey",UUID.randomUUID().toString());
            if(keyMode==2)withoutCover.put("comicKey",UUID.randomUUID().toString());
            if(keyMode==3)withoutCover.put("contentHash","sha256-chunks-v1:850:"+rawSha);
            legacy=new JSONObject(withoutCover.toString()).put("coverFront",coverKey.toString()).put("coverFrontKind","embedded").put("coverFrontColor","#123456");
            JSONArray rows=new JSONArray();long offset=0;for(int i=0;i<pages.length;i++){
                String pageSha=wrongPage&&i==0?String.join("",Collections.nCopies(64,"f")):CatalogTranscriptStore.digest(pages[i]);rows.put(new JSONObject().put("ordinal",i+1).put("name","pages/"+(i+1)+".png").put("width",100).put("height",150).put("mime","image/png").put("offset",offset).put("size",pages[i].length).put("sha",pageSha));offset+=pages[i].length;
            }
            byte[] descriptor=utf8(new JSONObject().put("version",2).put("representation","legacy-derived-v2").put("entryId",(wrongHeader?UUID.randomUUID():entry).toString()).put("incarnation",inc.toString()).put("format",format).put("historicalHash",keyMode==3?withoutCover.getString("contentHash"):rawSha).put("profile","decoded-pages").put("legacyKey",key.toString()).put("pages",rows));
            ByteArrayOutputStream out=new ByteArrayOutputStream();DataOutputStream wire=new DataOutputStream(out);wire.writeInt(0x42484c32);wire.writeInt(descriptor.length);wire.write(descriptor);for(byte[] page:pages)wire.write(page);wire.flush();envelope=out.toByteArray();
            Map<String,Ref> refs=new TreeMap<>();refs.put("source",new Ref(UUID.randomUUID(),CatalogTranscriptStore.digest(envelope),ProductLegacyDerivedV2.KIND,envelope.length));refs.put("coverFront",new Ref(UUID.randomUUID(),CatalogTranscriptStore.digest(cover),"image/jpeg",cover.length));
            String reader=wrongReader?new JSONObject().put("graphic",graphic(2,"rtl")).toString():"{}";
            book=new Book(entry,inc,"Migrated QA "+format.toUpperCase(Locale.ROOT),format,keyMode==3?Arrays.asList(rawSha,withoutCover.getString("contentHash"),key.toString()):Arrays.asList(rawSha,key.toString()),Collections.emptyList(),0,reader,legacy.toString(),refs);
        }
    }
    private static void fixedEpubPackage(ZipOutputStream zip)throws Exception{
        zipEntry(zip,"mimetype","application/epub+zip");
        zipEntry(zip,"META-INF/container.xml","<container xmlns=\"urn:oasis:names:tc:opendocument:xmlns:container\"><rootfiles><rootfile full-path=\"content.opf\"/></rootfiles></container>");
        zipEntry(zip,"content.opf","<package xmlns=\"http://www.idpf.org/2007/opf\" version=\"3.0\"><metadata><meta property=\"rendition:layout\">pre-paginated</meta></metadata><manifest><item id=\"one\" href=\"pages/1.png\" media-type=\"image/png\"/><item id=\"two\" href=\"pages/2.png\" media-type=\"image/png\"/><item id=\"cover\" href=\"different.png\" media-type=\"image/png\" properties=\"cover-image\"/></manifest><spine><itemref idref=\"one\"/><itemref idref=\"two\"/></spine></package>");
        zipBytes(zip,"different.png",png(0xffaabbcc)); // baseline graphical cover is first spine page, not OPF cover
    }
    private static JSONObject graphic(int index,String mode)throws JSONException{return new JSONObject().put("index",index).put("mode",mode).put("double",false).put("brightness",.9).put("margin",false);}
    private static void seedLegacyCbz(Session s,LegacyCbzSeed seed)throws Exception{
        LegacyExport export=new LegacyExport(Collections.singletonList(seed.book));JSONObject shelf=new JSONObject().put("books",new JSONArray().put(seed.legacy)).put("bookIndex",0);
        byte[] inventory=utf8(new JSONObject().put("bookhaven-lab-state",shelf.toString()).put("bookhaven-lab-state-recovery-v1",JSONObject.NULL).put("bookhaven.reader.v2",JSONObject.NULL).put("bookhaven.comic.reader.v1",JSONObject.NULL));
        ProductMigrationJournal journal=s.store.productMigrationJournal();LogicalRepository repository=new LogicalRepository(s.store,s.blobs,(t,o,m)->{throw new IOException("No native copy claim");});
        ProductCatalogMigration migration=new ProductCatalogMigration(s.store,s.blobs,repository,journal);String browser=CatalogTranscriptStore.digest(inventory);
        migration.begin(browser,EXPECT,export);journal.saveInventory(export.digest,inventory);migration.stage(export.digest,seed.book.refs.get("source").id,()->new ByteArrayInputStream(seed.envelope));migration.stage(export.digest,seed.book.refs.get("coverFront").id,()->new ByteArrayInputStream(seed.cover));
        migration.cutover(export.digest,new ProductCatalogMigration.NativeCutoverGuard(){
            public boolean browserFrozenAndCurrent(String digest){return browser.equals(digest);}
            public boolean completeDerivedProof(String digest,String expectation)throws IOException{try{journal.inventory(digest).verifyLive(s.store.read());return export.digest.equals(digest)&&EXPECT.equals(expectation);}catch(JSONException e){throw new IOException(e);}}
            public boolean authorized(){return true;}
        });
    }
    private static Book advanceCbz(Session s,Book book,int index,String mode)throws Exception{
        s.mutations.progress(s.state().revision,UUID.randomUUID(),book.id,book.incarnation,0,"graphic",graphic(index,mode),2);
        s.mutations.move(s.state().revision,book.id,book.incarnation,Collections.singletonList(new JSONObject().put("id","cbz"+index).put("title","Coleccion QA "+index).toString()));return s.live(book.id);
    }
    private static void verifyCbzPages(Session s,Book book,LegacyCbzSeed seed)throws Exception{
        NativeBlobPort.DerivedReadPermit permit=s.blobs.verifyDerivedRead(book);ProductLegacyDerivedV2.Header verified=permit.header();JSONArray rows=verified.descriptor.getJSONArray("pages");require(rows.length()==2&&verified.descriptor.getString("format").equals(seed.book.format),"Derived graphic page count/profile changed");
        try(VerifiedRangeReader reader=s.blobs.openVerifiedDerivedRead(permit)){
            for(int i=0;i<rows.length();i++){JSONObject page=rows.getJSONObject(i);byte[] actual=new byte[page.getInt("size")];try(InputStream in=reader.range(verified.payloadOffset+page.getLong("offset"),actual.length)){new DataInputStream(in).readFully(actual);}
                require(page.getInt("ordinal")==i+1&&page.getString("name").equals("pages/"+(i+1)+".png")&&page.getInt("width")==100&&page.getInt("height")==150&&"image/png".equals(page.getString("mime"))&&Arrays.equals(seed.pages[i],actual),"CBZ ordered decoded page proof changed");}
        }
    }
    private static void assertCbzRestored(Session s,Book old,Selected raw,Book next,Receipt removed,LegacyCbzSeed seed)throws Exception{
        require(next.id.equals(raw.book.id)&&next.incarnation.equals(raw.book.incarnation)&&!old.id.equals(next.id)&&next.refs.size()==1&&next.representation==Representation.LEGACY_DERIVED_V2,"CBZ owner/source profile changed");
        Ref ref=next.refs.get("source");require(!ref.id.equals(old.refs.get("source").id)&&!ref.id.equals(raw.book.refs.get("source").id)&&!ref.sha.equals(old.refs.get("source").sha),"CBZ old ref reused");
        require(next.legacyMetadata.equals(seed.withoutCover.toString())&&old.readerRecord.equals(next.readerRecord)&&old.collections.equals(next.collections)&&old.aliases.equals(next.aliases)&&next.page==0,"CBZ latest graphic/collection/metadata changed");
        Book retired=s.state().retired.get(old.id);require(removed.digest.equals(Codec.digestBooks(Collections.singletonMap(retired.id,retired)))&&retired.refs.equals(old.refs),"CBZ retired receipt changed");
        for(Ref oldRef:retired.refs.values())require(s.blobs.verify(oldRef),"CBZ immutable old media changed");verifyCbzPages(s,next,seed);
    }
    private static Selected issueCbz(Session s,String name,byte[] raw)throws Exception{Selected value=new Selected(name,raw,false,"cbz");s.admission.receipts.put(value.receipt,value);return value;}
    private static void derivedCbzTimeline(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"derived-cbz-restore-");LegacyCbzSeed seed=new LegacyCbzSeed(false,false,false);Path rawFile=root.resolve("qa-source.cbz");Files.write(rawFile,seed.raw,StandardOpenOption.CREATE_NEW);ProductOriginalPolicy.validate(rawFile,"cbz",()->false);Book latest;Receipt latestRemoval;Selected retry;
        try(Session s=new Session(root,false)){
            seedLegacyCbz(s,seed);Book old=advanceCbz(s,s.live(seed.book.id),1,"rtl");
            assertDerivedDuplicate(s,old,issueCbz(s,"duplicate-root.cbz",seed.raw),seed.book);denyDerivedRetirement(s,old);Receipt first=remove(s,old);
            Selected changed=issueCbz(s,"altered.cbz",seed.raw);changed.bytes[0]^=1;long rev=s.state().revision;denied(()->s.importSelected(changed));require(s.state().revision==rev,"Changed CBZ raw altered authority");
            Selected one=issueCbz(s,"renamed.cbz",seed.raw);Book next=s.importSelected(one).book;assertCbzRestored(s,old,one,next,first,seed);
            latest=advanceCbz(s,assignCover(s,assignCover(s,next,"coverFront",0xff123456),"coverBack",0xffabcdef),0,"vertical");
            assertDerivedDuplicate(s,latest,issueCbz(s,"duplicate-covered.cbz",seed.raw),seed.book);latestRemoval=remove(s,latest);
            Selected interrupted=issueCbz(s,"stream-interrupted.cbz",seed.raw);s.fault.mediaChunk=true;denied(()->s.importSelected(interrupted));State pending=s.state();require(pending.pending.containsKey(interrupted.op)&&!s.blobs.verify(pending.pending.get(interrupted.op).refs.get("source")),"Expected incomplete CBZ ingest");
            verifyCbzPages(s,latest,seed); // reopening exact old generation proves prior streaming lease released
            s.mutations.abandonIncomplete(pending.revision,interrupted.op);require(s.store.restorationForRemoval(latestRemoval.op)==null,"Abandoned CBZ consumed removal");
            retry=issueCbz(s,"cold.cbz",seed.raw);s.fault.beforeRows=2;denied(()->s.importSelected(retry));require(s.state().pending.containsKey(retry.op),"Expected cold CBZ intent");
        }
        try(Session s=new Session(root,false)){
            State pending=s.state();denyGenericDerivedPublication(s,pending,s.store.restore(retry.op),pending.pending.get(retry.op));
            Book next=s.mutations.recoverComplete(pending.revision,retry.op);assertCbzRestored(s,latest,retry,next,latestRemoval,seed);
            assertDerivedDuplicate(s,next,issueCbz(s,"duplicate-after-abandon.cbz",seed.raw),seed.book);
            Receipt sourceOnlyRemoval=remove(s,next);Selected sourceOnly=issueCbz(s,"source-only.cbz",seed.raw);Book restored=s.importSelected(sourceOnly).book;assertCbzRestored(s,next,sourceOnly,restored,sourceOnlyRemoval,seed);
        }
    }
    private static void assertGraphicEpubResult(ProductCatalogMutations.ImportResult result){
        require(result.derived!=null&&result.derived.graphic&&result.embedded==null&&!result.duplicate,"Graphical EPUB source-only typed result");
    }
    private static void denyGraphicEpubText(Session s,Book book)throws Exception{
        long rev=s.state().revision;String before=book.readerRecord;
        denied(()->s.mutations.progress(rev,UUID.randomUUID(),book.id,book.incarnation,0,"text",new JSONObject().put("anchor",anchor(0)),2));
        denied(()->s.mutations.progress(rev,UUID.randomUUID(),book.id,book.incarnation,1,"page",JSONObject.NULL,2));
        require(s.state().revision==rev&&s.live(book.id).readerRecord.equals(before),"Graphical EPUB accepted incompatible reader");
    }
    private static void graphicalEpubTimeline(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"derived-graphic-epub-");LegacyCbzSeed seed=new LegacyCbzSeed("epub",false,false,false,0);
        Path rawFile=root.resolve("qa-source.epub");Files.write(rawFile,seed.raw,StandardOpenOption.CREATE_NEW);require(ProductOriginalPolicy.validate(rawFile,"epub",()->false)==2,"Fixed EPUB source page proof");
        Book latest;Receipt latestRemoval;Selected retry;
        try(Session s=new Session(root,false)){
            seedLegacyCbz(s,seed);Book old=advanceCbz(s,s.live(seed.book.id),1,"rtl");verifyCbzPages(s,old,seed);denyGraphicEpubText(s,old);
            assertDerivedDuplicate(s,old,s.admission.issueEpub("duplicate-root.epub",seed.raw),seed.book);
            Receipt first=remove(s,old);Selected one=s.admission.issueEpub("renamed-fixed.epub",seed.raw);
            ProductCatalogMutations.ImportResult restored=s.importSelected(one);assertGraphicEpubResult(restored);Book next=restored.book;assertCbzRestored(s,old,one,next,first,seed);
            require(ProductCatalogPort.bookProjection(next).getJSONObject("summary").getString("derivedProfile").equals("decoded-pages"),"Graphical EPUB projection profile");
            denyGraphicEpubText(s,next);latest=advanceCbz(s,assignCover(s,next,"coverFront",0xff112233),0,"vertical");
            assertDerivedDuplicate(s,latest,s.admission.issueEpub("duplicate-covered.epub",seed.raw),seed.book);latestRemoval=remove(s,latest);
            Selected interrupted=s.admission.issueEpub("interrupted-fixed.epub",seed.raw);s.fault.mediaChunk=true;denied(()->s.importSelected(interrupted));
            State pending=s.state();require(pending.pending.containsKey(interrupted.op)&&!s.blobs.verify(pending.pending.get(interrupted.op).refs.get("source")),"Expected incomplete graphic EPUB");
            s.mutations.abandonIncomplete(pending.revision,interrupted.op);
            require(s.store.restorationForRemoval(latestRemoval.op)==null,"Abandoned EPUB consumed removal");
            retry=s.admission.issueEpub("cold-fixed.epub",seed.raw);s.fault.beforeRows=2;denied(()->s.importSelected(retry));
        }
        try(Session s=new Session(root,false)){
            State pending=s.state();denyGenericDerivedPublication(s,pending,s.store.restore(retry.op),pending.pending.get(retry.op));
            Book next=s.mutations.recoverComplete(pending.revision,retry.op);assertCbzRestored(s,latest,retry,next,latestRemoval,seed);
            denyGraphicEpubText(s,next);assertDerivedDuplicate(s,next,s.admission.issueEpub("duplicate-cold.epub",seed.raw),seed.book);
        }
    }
    private static void denyGraphicalEpub(Path parent,int mode)throws Exception{
        Path root=Files.createTempDirectory(parent,"deny-graphic-epub-");LegacyCbzSeed seed=new LegacyCbzSeed("epub",mode==0,mode==1,mode==2,mode==3?1:mode==4?2:0);
        try(Session s=new Session(root,false)){
            if(mode<2){denied(()->seedLegacyCbz(s,seed));require(s.state().mode==Mode.SHADOW,"Wrong graphic EPUB header/page activated");return;}
            if(mode==5)seed.legacy.put("textKey",UUID.randomUUID().toString()); // ambiguous immutable inventory only
            seedLegacyCbz(s,seed);Book old=s.live(seed.book.id);long revision=s.state().revision;
            if(mode==3||mode==4){long readRevision=revision;denied(()->s.authority.openDerived(readRevision,old.id,old.incarnation,old.refs.get("source").id));}
            denied(()->s.importSelected(s.admission.issueEpub("denied-fixed.epub",seed.raw)));
            require(s.state().revision==revision&&s.state().pending.isEmpty(),"Unverified graphical EPUB duplicate changed state");
            remove(s,old);revision=s.state().revision;denied(()->s.importSelected(s.admission.issueEpub("denied-rebind.epub",seed.raw)));
            require(s.state().revision==revision&&s.state().books.isEmpty()&&s.state().pending.isEmpty(),"Unverified graphical EPUB rebind changed state");
        }
    }
    private static void denyDerivedCbz(Path parent,int mode)throws Exception{
        Path root=Files.createTempDirectory(parent,"deny-derived-cbz-");LegacyCbzSeed seed=new LegacyCbzSeed(mode==0,mode==1,mode==2);
        try(Session s=new Session(root,false)){
            if(mode<2){denied(()->seedLegacyCbz(s,seed));require(s.state().mode==Mode.SHADOW,"Bad CBZ header/page activated");return;}
            seedLegacyCbz(s,seed);remove(s,s.live(seed.book.id));long revision=s.state().revision;denied(()->s.importSelected(issueCbz(s,"bad-reader.cbz",seed.raw)));require(s.state().revision==revision&&s.state().pending.isEmpty(),"Invalid CBZ graphic record reattached");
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
    /** Exact public synthetic RAR4 from game-fixtures.py; this contract supplies its
     * known decoded pages at the one-use native boundary. No JNI runtime claim. */
    private static final byte[] CBR_RAW=Base64.getDecoder().decode("UmFyIRoHAM+QcwAADQAAAAAAAAC43HQAgC0ARQAAAEUAAAADen3rogAAAAAUMA0ApIEAAENvbWljSW5mby54bWw8Q29taWNJbmZvPjxUaXRsZT5RQSBSQVI0PC9UaXRsZT48U2VyaWVzPkZpeHR1cmU8L1Nlcmllcz48L0NvbWljSW5mbz5D2XQAgCsAOAEAADgBAAADlJrOoAAAAAAUMAsApIEAAHBhZ2VzLzIucG5niVBORw0KGgoAAAANSUhEUgAAAGQAAACWCAIAAACn2roRAAAA/0lEQVR4nO3QQQkAIADAQEP4Non9c1lBX0M4WIBxY+6ly0Z+8FGwYMHKgwULVh4sWLDyYMGClQcLFqw8WLBg5cGCBSsPFixYebBgwcqDBQtWHixYsPJgwYKVBwsWrDxYsGDlwYIFKw8WLFh5sGDByoMFC1YeLFiw8mDBgpUHCxasPFiwYOXBggUrDxYsWHmwYMHKgwULVh4sWLDyYMGClQcLFqw8WLBg5cGCBSsPFixYebBgwcqDBQtWHixYsPJgwYKVBwsWrDxYsGDlwYIFKw8WLFh5sGDByoMFC1YeLFiw8mDBgpUHCxasPFiwYOXBggUrDxYsWHmwYMHKg/XQAVabLsgAbvUfAAAAAElFTkSuQmCCck10AIArADcBAAA3AQAAAw2Sx1IAAAAAFDALAKSBAABwYWdlcy8xLnBuZ4lQTkcNChoKAAAADUlIRFIAAABkAAAAlggCAAAAp9q6EQAAAP5JREFUeJzt0EEJACAAwECTmM6wxrKCvoZwsADjxlxbl4384KNgwYKVBwsWrDxYsGDlwYIFKw8WLFh5sGDByoMFC1YeLFiw8mDBgpUHCxasPFiwYOXBggUrDxYsWHmwYMHKgwULVh4sWLDyYMGClQcLFqw8WLBg5cGCBSsPFixYebBgwcqDBQtWHixYsPJgwYKVBwsWrDxYsGDlwYIFKw8WLFh5sGDByoMFC1YeLFiw8mDBgpUHCxasPFiwYOXBggUrDxYsWHmwYMHKgwULVh4sWLDyYMGClQcLFqw8WLBg5cGCBSsPFixYebBgwcqDBQtWHixYsPJgwYKVB+uhA5YGjFZ2Z8IuAAAAAElFTkSuQmCCBLB7AAAHAA==");
    private static final class CbrSelected implements ProductCatalogMutations.ClaimedCbr{
        final UUID op=UUID.randomUUID(),receipt=UUID.randomUUID();final Book book;final Path packed;final CbrPack.Built built;
        final Set<UUID> consumed=new HashSet<>();final boolean incomplete,wrongRaw,wrongOwner;boolean closed;
        CbrSelected(Path root,String title,int mode)throws Exception{
            Path stage=Files.createTempDirectory(root,"cbr-claim-");
            require(CatalogTranscriptStore.digest(CBR_RAW).equals("ea39ef567139853449f2f9723beff8be452b04f0c9ed1e786e4753c9b3fc2a26"),"Exact RAR fixture drift");
            Ref raw=new Ref(UUID.randomUUID(),CatalogTranscriptStore.digest(CBR_RAW),"cbr",CBR_RAW.length);
            List<CbrPack.StagedPage> pages=new ArrayList<>();
            pages.add(cbrPage(stage,"pages/1.png",532,311,"37eed28940b433845816a745f20a0145b5c98790c756412040a4a542059896cd"));
            pages.add(cbrPage(stage,"pages/2.png",177,312,"209b2260737cdcae9ec5d2eceab778fce55c13c4892261d08416064286c44fbc"));
            if(mode==2)Collections.reverse(pages);
            if(mode>=8&&mode<=10){CbrPack.StagedPage first=pages.get(0);CbrPack.Page p=first.page;pages.set(0,new CbrPack.StagedPage(first.path,mode==9?"different.png":p.name,mode==8?"image/jpeg":p.mime,mode==10?101:p.width,p.height,p.size,p.sha));}
            packed=stage.resolve("packed.bin");built=CbrPack.build(packed,new CbrPack.Source(raw.sha,raw.size),pages);
            if(mode==7)try(RandomAccessFile file=new RandomAccessFile(packed.toFile(),"rw")){file.seek(48);file.write(0);}
            Ref prototype=new Ref(UUID.randomUUID(),built.packSha,CbrPack.KIND,built.index.packSize);
            Ref pack=new Ref(cbrPackIdentity(raw,prototype),prototype.sha,prototype.kind,prototype.size);
            Map<String,Ref> refs=new LinkedHashMap<>();refs.put("source",raw);refs.put("comicPages",pack);
            JSONObject metadata=new JSONObject().put("contentHash",raw.sha).put("cbrIndexSha",mode==3?EXPORT:built.index.digest)
                .put("cbrPageCount",mode==4?3:built.index.pages.size()).put("metadata",new JSONObject().put("author","QA synthetic"));
            book=new Book(UUID.randomUUID(),UUID.randomUUID(),title,"cbr",Collections.singletonList("synthetic-alias"),Collections.emptyList(),0,"{}",metadata.toString(),refs);
            incomplete=mode==1;wrongRaw=mode==5;wrongOwner=mode==6;
        }
        public Book book(){return book;}public UUID operation(){return op;}
        public MediaLab.Source consume(UUID id)throws IOException{
            if(closed||!consumed.add(id))throw new IOException("CBR claim replay");
            if(id.equals(book.refs.get("source").id)){if(incomplete)throw new IOException("CBR source interrupted");byte[] raw=CBR_RAW.clone();if(wrongRaw)raw[raw.length-1]^=1;return ()->new ByteArrayInputStream(raw);}
            if(id.equals(book.refs.get("comicPages").id))return ()->Files.newInputStream(packed);
            throw new IOException("CBR unknown media");
        }
        public void verifyPack(Book pending)throws IOException{
            if(closed||wrongOwner||!pending.id.equals(book.id)||!pending.incarnation.equals(book.incarnation)||!pending.refs.equals(book.refs))throw new IOException("CBR claim owner");
            Ref raw=pending.refs.get("source"),pack=pending.refs.get("comicPages");
            try{
                JSONObject metadata=new JSONObject(pending.legacyMetadata);
                CbrPack.Built actual=CbrPack.recover(packed,new CbrPack.Source(raw.sha,raw.size),pack.sha,metadata.getString("cbrIndexSha"));
                if(actual.index.pages.size()!=metadata.getInt("cbrPageCount"))throw new IOException("CBR claim count");
            }catch(JSONException e){throw new IOException("CBR claim metadata",e);}
        }
        @Override public CbrPack.Index proveDerivedPack(Book admitted)throws IOException{
            Ref raw=admitted.refs.get("source"),pack=admitted.refs.get("comicPages");
            if(closed||wrongOwner||!consumed.contains(raw.id)||!admitted.id.equals(book.id)||!admitted.incarnation.equals(book.incarnation)||!admitted.refs.equals(book.refs))throw new IOException("Derived CBR claim owner");
            try{
                JSONObject metadata=new JSONObject(admitted.legacyMetadata);
                try(InputStream stream=consume(pack.id).open()){
                    CbrPack.Index index=CbrPack.verifyPrepared(stream,built,new CbrPack.Source(raw.sha,raw.size),pack.sha,metadata.getString("cbrIndexSha"),pack.size,()->!closed);
                    if(index.pages.size()!=metadata.getInt("cbrPageCount"))throw new IOException("Derived CBR claim count");return index;
                }
            }catch(JSONException e){throw new IOException("Derived CBR claim metadata",e);}
        }
        public void close(){closed=true;}
    }
    private static CbrPack.StagedPage cbrPage(Path stage,String name,int offset,int count,String hash)throws Exception{
        byte[] data=Arrays.copyOfRange(CBR_RAW,offset,offset+count);
        require(CatalogTranscriptStore.digest(data).equals(hash),"Exact decoded fixture drift");
        Bitmap picture=android.graphics.BitmapFactory.decodeByteArray(data,0,data.length);
        require(picture!=null&&picture.getWidth()==100&&picture.getHeight()==150,"Native bitmap fixture decode");picture.recycle();
        Path path=Files.createTempFile(stage,"page-",".png");Files.write(path,data);
        return new CbrPack.StagedPage(path,name,"image/png",100,150,count,hash);
    }
    private static CbrSelected issueCbr(Session s,Path root,String name,int mode)throws Exception{
        CbrSelected claim=new CbrSelected(root,name,mode);s.admission.receipts.put(claim.receipt,claim);return claim;
    }
    private static ProductCatalogMutations.ImportResult importCbr(Session s,CbrSelected claim)throws IOException{
        return s.mutations.importOriginal(s.state().revision,"saf",claim.receipt,1);
    }
    private static Book advanceCbr(Session s,Book b,int index,String mode)throws Exception{
        JSONObject graphic=new JSONObject().put("index",index).put("mode",mode).put("brightness",.75).put("double",false);
        s.mutations.progress(s.state().revision,UUID.randomUUID(),b.id,b.incarnation,0,"graphic",graphic,2);
        s.mutations.move(s.state().revision,b.id,b.incarnation,Collections.singletonList(new JSONObject().put("id","cbr"+index).put("title","QA CBR "+index).toString()));
        return s.live(b.id);
    }
    private static void assertCbrRestored(Session s,Book old,CbrSelected claim,Book live,Receipt removal)throws Exception{
        require(!old.id.equals(live.id)&&!old.incarnation.equals(live.incarnation)&&live.refs.equals(claim.book.refs),"Fresh CBR owner/ref mismatch");
        require(!old.refs.get("source").id.equals(live.refs.get("source").id)&&!old.refs.get("comicPages").id.equals(live.refs.get("comicPages").id),"Reused CBR media");
        require(ProductCbrRestore.sameRestored(old,live)&&ProductCbrRestore.same(old,s.state().retired.get(old.id)),"CBR old row/history changed");
        require(s.store.restorationForRemoval(removal.op).done,"CBR removal not consumed");
        new ProductCbrRestore(s.blobs,()->true).verifyDurable(live);
        for(Ref ref:old.refs.values())require(s.blobs.verify(ref),"CBR retired immutable media lost");
    }
    private static void denyCbrGenericPending(Session s,State pending,UUID op)throws Exception{
        Book b=pending.pending.get(op);Map<UUID,Book> live=new LinkedHashMap<>(pending.books);live.put(b.id,b);
        State fake=pending.next(Mode.ACTIVE,pending.exportDigest,live,Collections.emptyMap());
        denied(()->s.store.compareAndSet(pending.revision,fake));
        Receipt receipt=new Receipt(UUID.randomUUID(),b.id,b.incarnation,pending.revision,ProductCbrRestore.digest(b),"cbr-import");
        denied(()->s.store.compareAndSetReceipt(pending.revision,fake,receipt));
        RestoreRecord intent=s.store.restore(op);if(intent!=null)denied(()->s.store.compareAndSetRestore(pending.revision,fake,intent.completed()));
        require(s.state().revision==pending.revision&&s.state().pending.containsKey(op)&&s.store.receipt(receipt.op)==null,"CBR forged publication changed authority");
    }
    private static void denyCbrGenericLive(Session s,Book b)throws Exception{
        State old=s.state();Map<UUID,Book> live=new LinkedHashMap<>(old.books),retired=new LinkedHashMap<>(old.retired);live.remove(b.id);retired.put(b.id,b);
        State fake=new State(old.revision+1,old.mode,old.exportDigest,live,old.pending,retired);
        denied(()->s.store.compareAndSet(old.revision,fake));
        Receipt bad=new Receipt(UUID.randomUUID(),b.id,b.incarnation,old.revision,EXPORT,"remove");
        denied(()->s.store.compareAndSetReceipt(old.revision,fake,bad));
        Receipt forged=new Receipt(UUID.randomUUID(),b.id,b.incarnation,old.revision,ProductCbrRestore.digest(b),"cbr-import");
        denied(()->s.store.compareAndSetReceipt(old.revision,old.next(old.mode,old.exportDigest,old.books,old.pending),forged));
        Map<String,Ref> refs=new LinkedHashMap<>(b.refs);Ref pack=refs.get("comicPages");refs.put("comicPages",new Ref(UUID.randomUUID(),pack.sha,pack.kind,pack.size));
        Book changed=new Book(b.id,b.incarnation,b.title,b.format,b.aliases,b.collections,b.page,b.readerRecord,b.legacyMetadata,refs);
        live.put(b.id,changed);denied(()->s.store.compareAndSet(old.revision,old.next(old.mode,old.exportDigest,live,old.pending)));
        live.remove(b.id);retired.put(b.id,changed);State alteredRetired=new State(old.revision+1,old.mode,old.exportDigest,live,old.pending,retired);
        Receipt wrongRow=new Receipt(UUID.randomUUID(),b.id,b.incarnation,old.revision,ProductCbrRestore.digest(changed),"remove");
        denied(()->s.store.compareAndSetReceipt(old.revision,alteredRetired,wrongRow));
        require(s.state().revision==old.revision&&ProductCbrRestore.same(b,s.live(b.id)),"CBR generic mutation leaked");
    }
    private static void denyCbrRetiredReceipt(Session s,Book retired)throws Exception{
        State state=s.state();Receipt duplicate=new Receipt(UUID.randomUUID(),retired.id,retired.incarnation,state.revision,ProductCbrRestore.digest(retired),"remove");
        denied(()->s.store.compareAndSetReceipt(state.revision,state.next(state.mode,state.exportDigest,state.books,state.pending),duplicate));
        require(s.store.receipt(duplicate.op)==null&&s.state().revision==state.revision,"Duplicate CBR removal fabricated");
    }
    private static void cbrTimeline(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"typed-cbr-original-");
        Book latest,abandoned;Receipt first,second;CbrSelected retry;
        try(Session s=new Session(root,true)){
            CbrSelected claim=issueCbr(s,root,"first.cbr",0);State empty=s.state();
            denied(()->s.store.compareAndSet(empty.revision,empty.next(empty.mode,empty.exportDigest,Collections.singletonMap(claim.book.id,claim.book),empty.pending)));
            denied(()->s.store.compareAndSet(empty.revision,empty.next(empty.mode,empty.exportDigest,empty.books,Collections.singletonMap(claim.op,claim.book))));
            Receipt forged=new Receipt(claim.op,claim.book.id,claim.book.incarnation,empty.revision,ProductCbrRestore.digest(claim.book),"cbr-import");
            denied(()->s.store.compareAndSetReceipt(empty.revision,empty.next(empty.mode,empty.exportDigest,Collections.singletonMap(claim.book.id,claim.book),empty.pending),forged));
            State phantom=new State(empty.revision+1,empty.mode,empty.exportDigest,empty.books,empty.pending,Collections.singletonMap(claim.book.id,claim.book));
            denied(()->s.store.compareAndSet(empty.revision,phantom));
            require(s.state().revision==empty.revision&&s.store.receipt(claim.op)==null,"CBR phantom receipt committed");
            ProductCbrRestore.Witness proof=new ProductCbrRestore(s.blobs,()->true).begin(empty,claim.op,claim.book,null,claim);
            Book different=claim.book.move(Collections.singletonList("captured wrong row"));
            State wrongPending=empty.next(empty.mode,empty.exportDigest,empty.books,Collections.singletonMap(claim.op,different));
            denied(()->s.store.compareAndSetProductCbr(empty.revision,wrongPending,null,null,null,proof,ProductCbrRestore.Purpose.NEW_BEGIN));
            require(s.state().revision==empty.revision,"Cross-row CBR witness accepted");
            Book old=advanceCbr(s,importCbr(s,claim).book,1,"rtl");old=assignCover(s,old,"coverFront",0xff123456);
            denyCbrGenericLive(s,old);first=remove(s,old);denyCbrRetiredReceipt(s,old);
            for(int mode=2;mode<=4;mode++){CbrSelected bad=issueCbr(s,root,"mismatch.cbr",mode);long rev=s.state().revision;denied(()->importCbr(s,bad));require(s.state().revision==rev,"Wrong CBR pack/index/count changed catalog");}
            CbrSelected wrongOwner=issueCbr(s,root,"wrong-owner.cbr",6);long rev=s.state().revision;
            denied(()->importCbr(s,wrongOwner));require(s.state().revision==rev,"Wrong CBR owner changed catalog");
            CbrSelected changed=issueCbr(s,root,"wrong-raw.cbr",5);denied(()->importCbr(s,changed));
            State rawPending=s.state();require(rawPending.pending.containsKey(changed.op)&&!s.blobs.verify(changed.book.refs.get("source")),"Changed raw published");
            s.mutations.abandonIncomplete(rawPending.revision,changed.op);require(s.store.restorationForRemoval(first.op)==null,"Changed raw consumed removal");
            CbrSelected next=issueCbr(s,root,"renamed.cbr",0);Book restored=importCbr(s,next).book;assertCbrRestored(s,old,next,restored,first);
            latest=advanceCbr(s,assignCover(s,restored,"coverBack",0xffabcdef),0,"vertical");second=remove(s,latest);
            CbrSelected abort=issueCbr(s,root,"abort.cbr",1);denied(()->importCbr(s,abort));State pending=s.state();abandoned=pending.pending.get(abort.op);
            require(abandoned!=null&&s.blobs.verify(abandoned.refs.get("comicPages"))&&!s.blobs.verify(abandoned.refs.get("source")),"Expected staged pack only");
            denyCbrGenericPending(s,pending,abort.op);denied(()->s.mutations.recoverComplete(pending.revision,abort.op));
            s.fault.beforeCommit=true;denied(()->s.mutations.abandonIncomplete(pending.revision,abort.op));
            require(s.state().revision==pending.revision&&s.store.restore(abort.op)!=null,"CBR archive fault leaked");
            s.mutations.abandonIncomplete(pending.revision,abort.op);denyCbrRetiredReceipt(s,abandoned);
            require(s.store.restorationForRemoval(second.op)==null&&s.store.abandonedImportRetry(abandoned,s.state().revision),"CBR abandoned receipt unavailable");
            retry=issueCbr(s,root,"cold.cbr",0);s.fault.beforeRows=2;denied(()->importCbr(s,retry));
            require(s.state().pending.containsKey(retry.op),"CBR cold pending missing");
        }
        try(Session s=new Session(root,false)){
            State pending=s.state();denyCbrGenericPending(s,pending,retry.op);
            denied(()->s.mutations.abandonIncomplete(pending.revision,retry.op));
            Book live=s.mutations.recoverComplete(pending.revision,retry.op);assertCbrRestored(s,latest,retry,live,second);
            require(s.store.restorationForRemoval(first.op).done&&ProductCbrRestore.same(abandoned,s.state().retired.get(abandoned.id)),"CBR history evidence changed");
            State before=s.state();ProductCatalogMutations.ImportResult duplicate=importCbr(s,issueCbr(s,root,"duplicate.cbr",0));
            require(duplicate.duplicate&&duplicate.book.id.equals(live.id)&&s.state().revision==before.revision&&ProductCbrRestore.same(live,s.live(live.id)),"CBR duplicate changed authority");
        }
    }
    /** Model the exact previously generated random pack identifier using only a
     * disposable SQLite seed; subsequent removal/rebind uses real product APIs. */
    private static void oldRandomCbrTimeline(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"original-cbr-random-pack-");Book original,legacy;UUID operation;
        try(Session s=new Session(root,true)){
            CbrSelected claim=issueCbr(s,root,"old-format.cbr",0);original=importCbr(s,claim).book;operation=claim.op;
            Ref pack=original.refs.get("comicPages"),random=new Ref(UUID.randomUUID(),pack.sha,pack.kind,pack.size);
            s.blobs.ingest(random,()->Files.newInputStream(claim.packed));require(s.blobs.verify(random),"Legacy random pack fixture absent");
            Map<String,Ref> refs=new LinkedHashMap<>(original.refs);refs.put("comicPages",random);
            legacy=new Book(original.id,original.incarnation,original.title,original.format,original.aliases,original.collections,original.page,original.readerRecord,original.legacyMetadata,refs);
        }
        try(SQLiteDatabase db=SQLiteDatabase.openDatabase(root.resolve("logical-normalized-product.sqlite").toString(),null,SQLiteDatabase.OPEN_READWRITE)){
            Ref pack=legacy.refs.get("comicPages");db.beginTransaction();
            try{
                db.execSQL("INSERT INTO media(media_id,sha256,kind,size) VALUES(?,?,?,?)",new Object[]{pack.id.toString(),pack.sha,pack.kind,pack.size});
                db.execSQL("UPDATE refs SET media_id=? WHERE entry_id=? AND slot='comicPages'",new Object[]{pack.id.toString(),legacy.id.toString()});
                db.execSQL("UPDATE reader_receipts SET digest=? WHERE op_id=?",new Object[]{ProductCbrRestore.digest(legacy),operation.toString()});
                db.setTransactionSuccessful();
            }finally{db.endTransaction();}
        }
        try(Session s=new Session(root,false)){
            Book old=advanceCbr(s,s.live(legacy.id),1,"rtl");require(old.refs.equals(legacy.refs),"Legacy random pack not loaded");
            Receipt removal=remove(s,old);CbrSelected fresh=issueCbr(s,root,"new-pack-id.cbr",0);
            assertCbrRestored(s,old,fresh,importCbr(s,fresh).book,removal);
        }
    }
    private static void wrongCbrDigestTimeline(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"bad-cbr-removal-digest-");Receipt removal;Book old;UUID op;long rev;
        try(Session s=new Session(root,true)){
            old=advanceCbr(s,importCbr(s,issueCbr(s,root,"before.cbr",0)).book,1,"rtl");removal=remove(s,old);
            CbrSelected claim=issueCbr(s,root,"pending.cbr",0);op=claim.op;s.fault.beforeRows=2;denied(()->importCbr(s,claim));rev=s.state().revision;
            require(s.blobs.verify(claim.book.refs.get("source"))&&s.blobs.verify(claim.book.refs.get("comicPages")),"Expected complete cold pending pack");
        }
        try(SQLiteDatabase db=SQLiteDatabase.openDatabase(root.resolve("logical-normalized-product.sqlite").toString(),null,SQLiteDatabase.OPEN_READWRITE)){
            db.execSQL("UPDATE removal_receipts SET digest=? WHERE op_id=?",new Object[]{EXPORT,removal.op.toString()});
        }
        try(Session s=new Session(root,false)){
            denied(()->s.mutations.recoverComplete(rev,op));State state=s.state();
            require(state.revision==rev&&state.pending.containsKey(op)&&state.books.isEmpty()&&ProductCbrRestore.same(old,state.retired.get(old.id)),"Wrong CBR removal digest published");
        }
    }
    private static void denyCbrMigrationBypass(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"cbr-migration-bypass-");
        try(Session s=new Session(root,false)){
            CbrSelected claim=issueCbr(s,root,"forged-migration.cbr",0);Book b=claim.book;
            State empty=s.store.read(),forgedShadow=new State(empty.revision+1,Mode.SHADOW,EXPORT,Collections.singletonMap(b.id,b),Collections.emptyMap());
            denied(()->s.store.compareAndSet(empty.revision,forgedShadow));
            State shadow=new State(empty.revision+1,Mode.SHADOW,EXPORT,Collections.emptyMap(),Collections.emptyMap());
            s.store.compareAndSet(empty.revision,shadow);
            State fakePending=new State(shadow.revision+1,Mode.ACTIVE,EXPORT,shadow.books,Collections.singletonMap(claim.op,b));
            denied(()->s.store.compareAndSet(shadow.revision,fakePending));
            State fakeRetired=new State(shadow.revision+1,Mode.ACTIVE,EXPORT,shadow.books,shadow.pending,Collections.singletonMap(b.id,b));
            Receipt forged=new Receipt(UUID.randomUUID(),b.id,b.incarnation,shadow.revision,ProductCbrRestore.digest(b),"remove");
            denied(()->s.store.compareAndSet(shadow.revision,fakeRetired));
            denied(()->s.store.compareAndSetReceipt(shadow.revision,fakeRetired,forged));
            State unchanged=s.store.read();require(unchanged.mode==Mode.SHADOW&&unchanged.revision==shadow.revision&&unchanged.books.isEmpty()&&unchanged.pending.isEmpty()&&unchanged.retired.isEmpty(),"CBR migration bypass changed authority");
            require(s.store.receipt(forged.op)==null&&s.store.restore(claim.op)==null,"CBR migration forged receipt/intent");
            s.store.compareAndSet(shadow.revision,shadow.next(Mode.ACTIVE,EXPORT,shadow.books,shadow.pending));
            require(s.store.read().mode==Mode.ACTIVE,"Legitimate empty migration broken");
        }
        Path derived=Files.createTempDirectory(parent,"cbr-legacy-derived-migration-");LegacyCbzSeed seed=new LegacyCbzSeed("cbr",false,false,false,0);
        try(Session s=new Session(derived,false)){
            seedLegacyCbz(s,seed);Book live=s.live(seed.book.id);
            require(live.representation==Representation.LEGACY_DERIVED_V2&&live.refs.equals(seed.book.refs),"Legitimate derived CBR cutover broken");
            verifyTypedRange(s,live,seed.envelope);
        }
    }
    private static void assertDerivedCbrDuplicate(Session s,Book live,CbrSelected claim,Book root)throws Exception{
        State before=s.state();String rows=Codec.digestBooks(before.books),retired=Codec.digestBooks(before.retired);
        ProductCatalogMutations.ImportResult result=importCbr(s,claim);ProductDerivedTxtRestore.Duplicate proof=result.derivedDuplicate;
        require(result.duplicate&&result.derived==null&&proof!=null&&proof.graphic&&proof.operation.equals(claim.op)&&proof.rootEntry.equals(root.id)
            &&proof.rootIncarnation.equals(root.incarnation)&&proof.rawSha.equals(claim.book.refs.get("source").sha)&&proof.rawSize==CBR_RAW.length,"Derived CBR duplicate native proof");
        require(ProductCbrRestore.same(live,result.book)&&s.state().revision==before.revision&&rows.equals(Codec.digestBooks(s.state().books))
            &&retired.equals(Codec.digestBooks(s.state().retired))&&s.state().pending.isEmpty(),"Derived CBR duplicate changed authority");
        assertNoCbrAdmissionWrite(s,claim);require(s.store.receipt(claim.op)==null&&s.store.restore(claim.op)==null,"Derived CBR duplicate wrote receipt");
    }
    private static void assertNoCbrAdmissionWrite(Session s,CbrSelected claim)throws Exception{
        require(claim.closed&&claim.consumed.size()==2,"Native CBR raw/pack not consumed once");
        for(Ref ref:claim.book.refs.values())require(!s.blobs.verify(ref),"Derived CBR admission media improperly persisted");
    }
    private static void assertDerivedCbrRestored(Session s,Book old,CbrSelected claim,Book next,Receipt removed,LegacyCbzSeed seed)throws Exception{
        require(next.id.equals(claim.book.id)&&next.incarnation.equals(claim.book.incarnation)&&!next.id.equals(old.id)&&next.refs.size()==1
            &&next.representation==Representation.LEGACY_DERIVED_V2&&ProductDerivedTxtRestore.sameRestored(old,next),"Derived CBR latest owner/history changed");
        Ref source=next.refs.get("source");require(!source.equals(old.refs.get("source"))&&!source.id.equals(old.refs.get("source").id),"Derived CBR old ref reused");
        for(Ref ref:claim.book.refs.values())require(!source.id.equals(ref.id),"Derived CBR reused admitted raw/pack ID");
        require(ProductCbrRestore.same(old,s.state().retired.get(old.id))&&s.store.restorationForRemoval(removed.op).done,"Derived CBR retired removal changed");
        for(Ref ref:old.refs.values())require(s.blobs.verify(ref),"Derived CBR retired media changed");
        assertNoCbrAdmissionWrite(s,claim);verifyCbzPages(s,next,seed);
    }
    private static void denyNativeCbrVariants(Session s,Path root)throws Exception{
        for(int mode=2;mode<=10;mode++){
            CbrSelected invalid=issueCbr(s,root,"bad-cbr-"+mode+".cbr",mode);State before=s.state();
            denied(()->importCbr(s,invalid));
            require(invalid.closed&&s.state().revision==before.revision&&Codec.digestBooks(before.books).equals(Codec.digestBooks(s.state().books))
                &&Codec.digestBooks(before.retired).equals(Codec.digestBooks(s.state().retired))&&s.state().pending.isEmpty(),"Derived CBR invalid admission mutated authority");
        }
    }
    private static void denyBusyCbrDuplicate(Session s,Path root,Book live)throws Exception{
        long rev=s.state().revision;UUID handle=s.authority.openDerived(rev,live.id,live.incarnation,live.refs.get("source").id);
        CbrSelected busy=issueCbr(s,root,"busy.cbr",0);denied(()->importCbr(s,busy));
        ProductCatalogWindow window=s.authority.readWindow("derived",handle,rev,0,8);
        require(s.authority.deliverWindow(window,()->{})&&s.state().revision==rev&&busy.consumed.isEmpty(),"Busy CBR duplicate revoked reader or consumed raw");
        s.authority.closeOriginal(handle);
    }
    private static void derivedCbrTimeline(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"typed-derived-cbr-");LegacyCbzSeed seed=new LegacyCbzSeed("cbr",false,false,false,0);
        Book latest,abandoned;Receipt first,latestRemoval;CbrSelected retry;
        try(Session s=new Session(root,false)){
            seedLegacyCbz(s,seed);Book old=advanceCbz(s,s.live(seed.book.id),1,"rtl");
            denyBusyCbrDuplicate(s,root,old);denyNativeCbrVariants(s,root);
            assertDerivedCbrDuplicate(s,old,issueCbr(s,root,"duplicate-root.cbr",0),seed.book);denyDerivedRetirement(s,old);first=remove(s,old);
            denyNativeCbrVariants(s,root);
            CbrSelected claim=issueCbr(s,root,"renamed.cbr",0);ProductCatalogMutations.ImportResult result=importCbr(s,claim);
            require(!result.duplicate&&result.derived!=null&&result.derived.graphic&&result.derived.record.op.equals(claim.op)
                &&result.derived.rawSha.equals(claim.book.refs.get("source").sha)&&result.embedded==null,"Derived CBR rebind native ACK");
            Book next=result.book;assertDerivedCbrRestored(s,old,claim,next,first,seed);
            latest=advanceCbz(s,assignCover(s,assignCover(s,next,"coverFront",0xff123456),"coverBack",0xffabcdef),0,"vertical");
            assertDerivedCbrDuplicate(s,latest,issueCbr(s,root,"duplicate-rebound.cbr",0),seed.book);latestRemoval=remove(s,latest);
            CbrSelected interrupted=issueCbr(s,root,"interrupted.cbr",0);s.fault.mediaChunk=true;denied(()->importCbr(s,interrupted));
            State pending=s.state();abandoned=pending.pending.get(interrupted.op);require(abandoned!=null&&!s.blobs.verify(abandoned.refs.get("source")),"Derived CBR incomplete stream not retained");
            denyGenericDerivedPublication(s,pending,s.store.restore(interrupted.op),abandoned);verifyCbzPages(s,latest,seed);
            s.mutations.abandonIncomplete(pending.revision,interrupted.op);require(s.store.restorationForRemoval(latestRemoval.op)==null,"Derived CBR abandoned removal consumed");
            retry=issueCbr(s,root,"cold.cbr",0);s.fault.beforeRows=2;denied(()->importCbr(s,retry));require(s.state().pending.containsKey(retry.op),"Derived CBR cold intent missing");
        }
        try(Session s=new Session(root,false)){
            State pending=s.state();denyGenericDerivedPublication(s,pending,s.store.restore(retry.op),pending.pending.get(retry.op));
            Book next=s.mutations.recoverComplete(pending.revision,retry.op);assertDerivedCbrRestored(s,latest,retry,next,latestRemoval,seed);
            require(s.store.restorationForRemoval(first.op).done&&ProductCbrRestore.same(abandoned,s.state().retired.get(abandoned.id)),"Derived CBR abandoned ancestry changed");
            assertDerivedCbrDuplicate(s,next,issueCbr(s,root,"duplicate-cold.cbr",0),seed.book);
        }
    }
    private static void denyDerivedCbrRoot(Path parent,int keyMode)throws Exception{
        Path root=Files.createTempDirectory(parent,"deny-derived-cbr-root-");LegacyCbzSeed seed=new LegacyCbzSeed("cbr",false,false,false,keyMode);
        try(Session s=new Session(root,false)){
            seedLegacyCbz(s,seed);Book old=s.live(seed.book.id);long live=s.state().revision;
            denied(()->importCbr(s,issueCbr(s,root,"bad-root-duplicate.cbr",0)));require(s.state().revision==live,"Invalid CBR root duplicated");
            remove(s,old);long rev=s.state().revision;denied(()->importCbr(s,issueCbr(s,root,"bad-root-restore.cbr",0)));
            require(s.state().revision==rev&&s.state().books.isEmpty()&&s.state().pending.isEmpty(),"Invalid CBR root restored");
        }
    }
    private static Book assertOriginalCbrCover(Session s,ProductCatalogMutations.ImportResult result,long before)throws Exception{
        Book live=result.book;ProductCatalogMutations.OriginalCbrCover proof=result.originalCbrCover;
        require(!result.duplicate&&proof!=null&&proof.sourceRevision==before+2&&"COMMITTED".equals(proof.cover.status)&&s.state().revision==before+3,"Original CBR cover +3 proof");
        Receipt receipt=proof.cover.receipt;Ref ref=live.refs.get("coverFront");JSONObject metadata=new JSONObject(live.legacyMetadata);
        require(ref!=null&&ref.equals(proof.cover.ref)&&receipt!=null&&receipt.before==before+2&&receipt.after==before+3&&receipt.entry.equals(live.id)&&receipt.incarnation.equals(live.incarnation)
            &&!receipt.op.equals(proof.sourceOp)&&s.store.receipt(receipt.op).matches(receipt)&&receipt.digest.equals(ProductCbrRestore.digest(live)),"Original CBR embedded receipt row");
        require("37eed28940b433845816a745f20a0145b5c98790c756412040a4a542059896cd".equals(proof.cover.imageSha)&&"embedded".equals(metadata.getString("coverFrontKind"))&&"#1e64c8".equals(metadata.getString("coverFrontColor"))
            &&ref.kind.equals("image/jpeg")&&ref.size<=350*1024&&s.blobs.verify(ref)&&!live.refs.containsKey("coverBack"),"Original CBR cover actual first page");
        try(InputStream stream=s.blobs.range(ref,0,ref.size)){
            Bitmap bitmap=android.graphics.BitmapFactory.decodeStream(stream);require(bitmap!=null&&bitmap.getWidth()==480&&bitmap.getHeight()==660,"Native CBR normalized JPEG shape");
            try{int pixel=bitmap.getPixel(240,330);require(Math.abs((pixel>>16&255)-30)<=3&&Math.abs((pixel>>8&255)-100)<=3&&Math.abs((pixel&255)-200)<=3,"Native CBR JPEG color");}finally{bitmap.recycle();}
        }
        new ProductCbrRestore(s.blobs,()->true).verifyDurable(live);return live;
    }
    private static void originalCbrCoverFault(Path parent,boolean afterCommit)throws Exception{
        Path root=Files.createTempDirectory(parent,afterCommit?"cbr-cover-after-":"cbr-cover-before-");
        try(Session s=new Session(root,true);ProductCbrMetadataNativeTest.Admission nativeAdmission=new ProductCbrMetadataNativeTest.Admission(root,CBR_RAW)){
            ProductCatalogMutations nativeMutations=new ProductCatalogMutations(s.authority,nativeAdmission,()->{});
            long before=s.state().revision;if(afterCommit)s.fault.afterCommitAt=3;else s.fault.beforeRows=3;
            ProductCatalogMutations.ImportResult result=nativeMutations.importOriginal(before,"saf",nativeAdmission.issue("saf","fault.cbr",Collections.emptyList()),1);
            Book live=result.book;
            if(afterCommit){assertOriginalCbrCover(s,result,before);}
            else{
                require(result.originalCbrCover!=null&&"UNAVAILABLE".equals(result.originalCbrCover.cover.status)&&result.originalCbrCover.cover.receipt==null&&s.state().revision==before+2
                    &&live.refs.size()==2&&s.store.receipt(result.originalCbrCover.sourceOp)!=null,"Cover rollback did not preserve original source");
                new ProductCbrRestore(s.blobs,()->true).verifyDurable(live);
            }
            long noOp=s.state().revision;ProductCatalogMutations.ImportResult duplicate=nativeMutations.importOriginal(noOp,"saf",nativeAdmission.issue("saf","duplicate-fault.cbr",Collections.emptyList()),1);
            require(duplicate.duplicate&&duplicate.originalCbrCover==null&&s.state().revision==noOp&&ProductCbrRestore.same(live,duplicate.book),"Original CBR duplicate retried cover");
        }
    }
    private static void cbrMetadataTimeline(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"original-cbr-metadata-");ProductCbrMetadataNativeTest.display(root,CBR_RAW);
        try(Session s=new Session(root,true);ProductCbrMetadataNativeTest.Admission nativeAdmission=new ProductCbrMetadataNativeTest.Admission(root,CBR_RAW)){
            ProductCatalogMutations nativeMutations=new ProductCatalogMutations(s.authority,nativeAdmission,()->{});
            long beforeImport=s.state().revision;ProductCatalogMutations.ImportResult freshResult=nativeMutations.importOriginal(beforeImport,"saf",nativeAdmission.issue("saf","first-file.cbr",Collections.emptyList()),1);Book fresh=assertOriginalCbrCover(s,freshResult,beforeImport);
            JSONObject metadata=new JSONObject(fresh.legacyMetadata).getJSONObject("metadata"),collection=new JSONObject(fresh.collections.get(0));
            require(fresh.title.equals("QA RAR4")&&metadata.getString("series").equals("Fixture")&&metadata.getInt("pages")==2&&metadata.getString("author").isEmpty()&&metadata.getString("direction").equals("ltr"),"Native metadata lost");
            require(fresh.collections.size()==1&&collection.getString("id").equals("series:Fixture")&&collection.getString("title").equals("Fixture"),"Effective native series path lost");
            JSONObject projection=ProductCatalogPort.bookProjection(fresh);require(projection.getString("title").equals("QA RAR4")&&projection.getJSONObject("summary").getJSONObject("metadata").getString("series").equals("Fixture"),"ComicInfo projection lost");
            Book custom=assignCover(s,fresh,"coverFront",0xffabcdef);Ref manual=custom.refs.get("coverFront");
            nativeMutations.progress(s.state().revision,UUID.randomUUID(),fresh.id,fresh.incarnation,0,"graphic",graphic(1,"rtl"),2);
            List<String> chosen=Collections.singletonList(new JSONObject().put("id","chosen-after-import").put("title","Chosen after import").toString());
            nativeMutations.move(s.state().revision,fresh.id,fresh.incarnation,chosen);Book latest=s.live(fresh.id);
            require(latest.collections.equals(chosen)&&!latest.collections.equals(fresh.collections)&&latest.refs.get("coverFront").equals(manual),"Native metadata custom move/cover not committed");State before=s.state();
            ProductCatalogMutations.ImportResult duplicate=nativeMutations.importOriginal(before.revision,"saf",nativeAdmission.issue("saf","different-name.cbr",Collections.emptyList()),1);
            require(duplicate.duplicate&&duplicate.originalCbrCover==null&&ProductCbrRestore.same(latest,duplicate.book)&&s.state().revision==before.revision,"ComicInfo duplicate changed historical metadata/cover");
            Receipt removed=remove(s,latest);long restoring=s.state().revision;ProductCatalogMutations.ImportResult restoredResult=nativeMutations.importOriginal(restoring,"saf",nativeAdmission.issue("saf","same-source-new-name.cbr",Collections.emptyList()),1);Book restored=assertOriginalCbrCover(s,restoredResult,restoring);
            Map<String,Ref> sourceOnly=new LinkedHashMap<>(restored.refs);sourceOnly.remove("coverFront");Book restoredSource=new Book(restored.id,restored.incarnation,restored.title,restored.format,restored.aliases,restored.collections,restored.page,restored.readerRecord,retiredCoverMetadata(restored),sourceOnly);
            require(restored.collections.equals(chosen)&&ProductCbrRestore.sameRestored(latest,restoredSource)&&s.store.restorationForRemoval(removed.op).done&&ProductCbrRestore.same(latest,s.state().retired.get(latest.id)),"ComicInfo reimport changed old metadata/history/custom move");
            require(!restored.refs.get("coverFront").id.equals(manual.id)&&!restored.refs.get("coverFront").id.equals(fresh.refs.get("coverFront").id)&&s.blobs.verify(manual),"Original CBR reused/lost old cover");
        }
    }
    private static ProductCatalogPort progressPort(Session s,Path root,ProductCatalogMutations mutations,ProductCatalogPort.NativePageProof proof){
        LogicalRepository repo=new LogicalRepository(s.store,s.blobs,(t,o,m)->{throw new IOException("Synthetic direct claim denied");});
        ProductCatalogMigration migration=new ProductCatalogMigration(s.store,s.blobs,repo,s.authority.journal());
        ProductCatalogPort port=new ProductCatalogPort(s.authority,migration,root.resolve("progress-stage"));
        port.enableMutations(mutations,proof);return port;
    }
    private static ProductCatalogPort originalCbrProgressPort(Session s,Path root,ProductCatalogMutations mutations,ProductCbrReader reader){
        return progressPort(s,root,mutations,b->ProductCatalogHost.originalCbrPageCount(s.authority,reader,b,s.state().revision));
    }
    private static JSONArray cbrProgressArgs(long revision,UUID op,UUID entry,UUID incarnation,int index)throws JSONException{
        return new JSONArray().put(revision).put(op.toString()).put(entry.toString()).put(incarnation.toString()).put(0).put(new JSONObject().put("kind","graphic").put("delta",graphic(index,"ltr")));
    }
    private static JSONObject cbrReaderRecord(ProductCatalogPort port,long revision,UUID entry,UUID incarnation)throws Exception{
        JSONObject answer=(JSONObject)port.invoke("catalogReaderRecord",new JSONArray().put(revision).put(entry.toString()).put(incarnation.toString()));
        require(answer.getInt("page")==0,"CBR physical page field changed");return new JSONObject(answer.getString("readerRecord"));
    }
    private static void assertCbrProgressPage(ProductCbrReader reader,UUID handle,long revision,int ordinal)throws Exception{
        JSONObject row=reader.list(handle,0).getJSONArray("rows").getJSONObject(ordinal);
        JSONObject selected=reader.select(handle,ordinal,revision);int size=selected.getInt("size");
        ProductCatalogWindow window=reader.read(UUID.fromString(selected.getString("handle")),revision,0,size);
        require(window.length()==size&&CatalogTranscriptStore.digest(window.payload()).equals(row.getString("sha")),"CBR live page witness");
        require(reader.deliver(window,()->{}),"CBR live delivery witness");
    }
    private static void originalCbrProgressTimeline(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"original-cbr-progress-");UUID entry,incarnation;long revision;
        try(Session s=new Session(root,true);ProductCbrMetadataNativeTest.Admission admission=new ProductCbrMetadataNativeTest.Admission(root,CBR_RAW);ProductCbrReader reader=new ProductCbrReader(s.authority)){
            ProductCatalogMutations mutations=new ProductCatalogMutations(s.authority,admission,reader::invalidate);
            Book book=mutations.importOriginal(s.state().revision,"saf",admission.issue("saf","progress.cbr",Collections.emptyList()),1).book;
            entry=book.id;incarnation=book.incarnation;long before=s.state().revision;ProductCatalogPort port=originalCbrProgressPort(s,root,mutations,reader);
            require(!cbrReaderRecord(port,before,entry,incarnation).has("graphic"),"Fresh CBR unexpectedly had progress");
            Ref raw=book.refs.get("source"),pack=book.refs.get("comicPages");JSONObject metadata=new JSONObject(book.legacyMetadata);
            JSONObject opened=reader.open(before,entry,incarnation,raw.id);UUID originalHandle=UUID.fromString(opened.getString("handle"));
            assertCbrProgressPage(reader,originalHandle,before,0);
            // Witness the precise denial the old count proof hit while the reader held its generation.
            try(CbrPackLease unexpected=s.blobs.openCbrPack(pack,new CbrPack.Source(raw.sha,raw.size),metadata.getString("cbrIndexSha"),s.authority::documentCurrent)){
                throw new AssertionError("Concurrent CBR proof unexpectedly acquired generation");
            }catch(IOException overlap){require("Local generation busy".equals(overlap.getMessage()),"Wrong pre-fix overlap denial");}
            UUID op=UUID.randomUUID();JSONObject receipt=(JSONObject)port.invoke("catalogProgress",cbrProgressArgs(before,op,entry,incarnation,1));revision=receipt.getLong("revision");
            denied(()->reader.list(originalHandle,0));
            JSONObject rebound=reader.open(revision,entry,incarnation,raw.id);UUID reboundHandle=UUID.fromString(rebound.getString("handle"));
            require(!originalHandle.equals(reboundHandle)&&rebound.getLong("revision")==revision,"CBR reader did not rebind");
            assertCbrProgressPage(reader,reboundHandle,revision,1);
            require(revision==before+1&&s.store.receipt(op)!=null&&cbrReaderRecord(port,revision,entry,incarnation).getJSONObject("graphic").getInt("index")==1,"CBR progress receipt or record missing");
            UUID wrong=UUID.randomUUID(),out=UUID.randomUUID(),stale=UUID.randomUUID();
            denied(()->port.invoke("catalogProgress",cbrProgressArgs(revision,wrong,entry,UUID.randomUUID(),0)));
            require(reader.list(reboundHandle,0).getJSONArray("rows").length()==2,"Wrong owner retired current reader");
            denied(()->port.invoke("catalogProgress",cbrProgressArgs(revision,out,entry,incarnation,2)));
            denied(()->port.invoke("catalogProgress",cbrProgressArgs(before,stale,entry,incarnation,0)));
            require(s.state().revision==revision&&s.store.receipt(wrong)==null&&s.store.receipt(out)==null&&s.store.receipt(stale)==null&&cbrReaderRecord(port,revision,entry,incarnation).getJSONObject("graphic").getInt("index")==1,"Denied CBR progress changed state");
        }
        try(Session s=new Session(root,false);ProductCbrReader reader=new ProductCbrReader(s.authority)){
            ProductCatalogPort port=originalCbrProgressPort(s,root,s.mutations,reader);
            require(s.state().revision==revision&&cbrReaderRecord(port,revision,entry,incarnation).getJSONObject("graphic").getInt("index")==1,"Cold CBR progress missing");
        }
        System.out.println("PASS ProductOriginalCbrProgress: live reader overlap reproduced, exact port receipt, revoked/rebound handle, denial and cold record");
    }
    private static ProductCatalogPort rangeProgressPort(Session s,Path root){
        return progressPort(s,root,s.mutations,b->ProductCatalogHost.independentRangePageCount(s.authority,b,s.state().revision));
    }
    private static void witnessRangeProgressPage(Session s,String purpose,UUID handle,long revision,byte[] expected)throws Exception{
        ProductCatalogWindow window=s.authority.readWindow(purpose,handle,revision,0,16);
        require(Arrays.equals(window.payload(),Arrays.copyOf(expected,16))&&s.authority.deliverWindow(window,()->{}),"Range progress page witness");
    }
    private static void rangeProgressTimeline(Path parent,String format,boolean derived)throws Exception{
        Path root=Files.createTempDirectory(parent,"range-progress-");LegacyCbzSeed seed=new LegacyCbzSeed(format,false,false,false,0);
        UUID entry,incarnation;long revision;String purpose=derived?"derived":"original";byte[] bytes=derived?seed.envelope:seed.raw;
        try(Session s=new Session(root,!derived)){
            Book book;
            if(derived){seedLegacyCbz(s,seed);book=s.live(seed.book.id);}
            else book=s.importSelected("cbz".equals(format)?s.admission.issueCbz("progress.cbz",seed.raw):s.admission.issueEpub("progress.epub",seed.raw)).book;
            Ref ref=book.refs.get("source");entry=book.id;incarnation=book.incarnation;long before=s.state().revision;
            ProductCatalogPort port=rangeProgressPort(s,root);
            UUID handle=derived?s.authority.openDerived(before,entry,incarnation,ref.id):s.authority.openOriginal(before,entry,incarnation,ref.id);
            witnessRangeProgressPage(s,purpose,handle,before,bytes);
            try{if(derived)s.blobs.verifyProductDerived(book);else s.blobs.productOriginalPageProof(ref);throw new AssertionError("Concurrent range proof unexpectedly acquired generation");}
            catch(IOException overlap){require("Local generation busy".equals(overlap.getMessage()),"Wrong range overlap denial");}
            UUID op=UUID.randomUUID();JSONObject receipt=(JSONObject)port.invoke("catalogProgress",cbrProgressArgs(before,op,entry,incarnation,1));revision=receipt.getLong("revision");
            require(revision==before+1&&s.store.receipt(op)!=null&&cbrReaderRecord(port,revision,entry,incarnation).getJSONObject("graphic").getInt("index")==1,"Range progress receipt/record missing");
            denied(()->s.authority.readWindow(purpose,handle,before,0,16));
            UUID rebound=derived?s.authority.openDerived(revision,entry,incarnation,ref.id):s.authority.openOriginal(revision,entry,incarnation,ref.id);
            require(!handle.equals(rebound),"Range handle reused");witnessRangeProgressPage(s,purpose,rebound,revision,bytes);
            UUID wrong=UUID.randomUUID();denied(()->port.invoke("catalogProgress",cbrProgressArgs(revision,wrong,entry,UUID.randomUUID(),0)));
            require(s.state().revision==revision&&s.store.receipt(wrong)==null&&cbrReaderRecord(port,revision,entry,incarnation).getJSONObject("graphic").getInt("index")==1,"Wrong range owner mutated state");
            witnessRangeProgressPage(s,purpose,rebound,revision,bytes);
        }
        try(Session s=new Session(root,false)){
            require(s.state().revision==revision&&cbrReaderRecord(rangeProgressPort(s,root),revision,entry,incarnation).getJSONObject("graphic").getInt("index")==1,"Cold range progress missing");
        }
        System.out.println("PASS ProductRangeProgress: "+format+" "+purpose+" live overlap, receipt, rebind and cold record");
    }
    private static void assertForwardLegacy(Book migrated)throws Exception{
        JSONObject record=new JSONObject(migrated.readerRecord).getJSONObject("text");
        JSONObject collection=new JSONObject(migrated.collections.get(0));
        require(migrated.representation==Representation.LEGACY_DERIVED_V2&&migrated.page==1&&record.getJSONObject("anchor").getString("block").equals("b1")&&record.getJSONArray("marks").length()==1&&migrated.collections.size()==1&&collection.getString("id").equals("qa1"),"Migrated book native progress/collection missing");
    }
    private static void forwardRecoveryTimeline(Path parent)throws Exception{
        Path root=Files.createTempDirectory(parent,"forward-authority-recovery-");LegacyTxtSeed seed=new LegacyTxtSeed();
        LegacyExport legacyExport=new LegacyExport(Collections.singletonList(seed.book));UUID addedId,pendingOp,pendingId;long interruptedRevision,recoveredRevision;String priorDigest,pendingDigest;
        try(Session s=new Session(root,false)){
            seedLegacyTxt(s,seed);require(s.state().mode==Mode.ACTIVE&&s.state().exportDigest.equals(legacyExport.digest),"Native cutover absent");
            // Legacy seed has empty reading state at cutover; establish its native postcutover progress before recovery.
            Book migrated=advance(s,s.live(seed.book.id),1);assertForwardLegacy(migrated);
            byte[] newBytes="Libro agregado despues del corte.\n\nSegundo parrafo propio.\n\nTercer parrafo propio.".getBytes(StandardCharsets.UTF_8);
            Book added=s.importSelected(s.admission.issue("Added after cutover.txt",newBytes,false)).book;addedId=added.id;
            ProductCatalogPort port=progressPort(s,root,s.mutations,b->1200);UUID progressOp=UUID.randomUUID();
            JSONObject record=new JSONObject().put("anchor",anchor(1)).put("marks",new JSONArray().put(anchor(1))).put("notes",new JSONArray());
            long before=s.state().revision;JSONObject ack=(JSONObject)port.invoke("catalogProgress",new JSONArray().put(before).put(progressOp.toString()).put(added.id.toString()).put(added.incarnation.toString()).put(2).put(new JSONObject().put("kind","text").put("delta",record)));
            require(ack.getLong("revision")==before+1&&s.store.receipt(progressOp)!=null,"Postcutover reader receipt missing");
            String collection=new JSONObject().put("id","forward-qa").put("title","Forward QA").toString();
            port.invoke("catalogMove",new JSONArray().put(s.state().revision).put(added.id.toString()).put(added.incarnation.toString()).put(new JSONArray().put(collection)));
            Book latest=s.live(added.id);
            require(latest.page==2&&new JSONObject(latest.readerRecord).getJSONObject("text").getJSONArray("marks").length()==1&&latest.collections.equals(Collections.singletonList(collection))&&latest.title.equals(added.title)&&latest.legacyMetadata.equals(added.legacyMetadata)&&s.blobs.verify(latest.refs.get("source")),"New postcutover book state missing");
            priorDigest=Codec.digestBooks(s.state().books);require(s.state().books.size()==2,"Expected legacy and added book");
            Selected pending=s.admission.issue("Interrupted new import.txt","Otro archivo sintetico nuevo, fuente completa.".getBytes(StandardCharsets.UTF_8),false);pendingOp=pending.op;pendingId=pending.book.id;
            s.fault.beforeRows=2;denied(()->s.importSelected(pending));State interrupted=s.state();interruptedRevision=interrupted.revision;
            require(interrupted.mode==Mode.ACTIVE&&interrupted.pending.size()==1&&interrupted.pending.get(pendingOp)!=null&&s.blobs.verify(interrupted.pending.get(pendingOp).refs.get("source"))&&priorDigest.equals(Codec.digestBooks(interrupted.books)),"Interrupted fresh import changed live catalog or lost complete witness");
            pendingDigest=Codec.digestBooks(Collections.singletonMap(pendingId,interrupted.pending.get(pendingOp)));
        }
        try(Session s=new Session(root,false)){
            State before=s.state();require(before.mode==Mode.ACTIVE&&before.revision==interruptedRevision&&before.exportDigest.equals(legacyExport.digest)&&before.pending.size()==1&&priorDigest.equals(Codec.digestBooks(before.books)),"Cold native authority or prior books changed");
            require(pendingDigest.equals(Codec.digestBooks(Collections.singletonMap(pendingId,before.pending.get(pendingOp)))),"Cold pending identity or metadata changed");
            ProductCatalogPort port=progressPort(s,root,s.mutations,b->1200);JSONObject status=(JSONObject)port.invoke("catalogStatus",new JSONArray());
            require(status.getString("mode").equals("ACTIVE")&&status.getJSONArray("pendingOperations").getString(0).equals(pendingOp.toString()),"Exact recovery status absent");
            denied(()->port.invoke("catalogRecoverComplete",new JSONArray().put(interruptedRevision-1).put(pendingOp.toString())));
            denied(()->port.invoke("catalogRecoverComplete",new JSONArray().put(interruptedRevision).put(UUID.randomUUID().toString())));
            denied(()->port.invoke("catalogAbandonIncomplete",new JSONArray().put(interruptedRevision).put(pendingOp.toString())));
            require(s.state().revision==interruptedRevision&&priorDigest.equals(Codec.digestBooks(s.state().books)),"Denied recovery changed state");
            JSONObject receipt=(JSONObject)port.invoke("catalogRecoverComplete",new JSONArray().put(interruptedRevision).put(pendingOp.toString()));recoveredRevision=receipt.getLong("revision");State after=s.state();
            Map<UUID,Book> prior=new LinkedHashMap<>(after.books);Book completed=prior.remove(pendingId);
            require(recoveredRevision==interruptedRevision+1&&after.pending.isEmpty()&&after.mode==Mode.ACTIVE&&completed!=null&&s.blobs.verify(completed.refs.get("source"))&&pendingDigest.equals(Codec.digestBooks(Collections.singletonMap(pendingId,completed)))&&priorDigest.equals(Codec.digestBooks(prior)),"Forward recovery lost or changed exact pending/book state");
            denied(()->port.invoke("catalogRecoverComplete",new JSONArray().put(interruptedRevision).put(pendingOp.toString())));
            denied(()->port.invoke("catalogRecoverComplete",new JSONArray().put(recoveredRevision).put(pendingOp.toString())));
            ProductMigrationJournal journal=s.store.productMigrationJournal();ProductMigrationJournal.Witness w=journal.read();
            LogicalRepository repo=new LogicalRepository(s.store,s.blobs,(t,o,m)->{throw new IOException("Synthetic direct claim denied");});ProductCatalogMigration migration=new ProductCatalogMigration(s.store,s.blobs,repo,journal);
            denied(()->migration.begin(w.browser,w.expectations,legacyExport));
            require(journal.read().phase.equals("ACTIVE")&&s.state().revision==recoveredRevision,"Reverse activation changed native authority");
        }
        try(Session s=new Session(root,false)){
            State cold=s.state();Map<UUID,Book> prior=new LinkedHashMap<>(cold.books);Book completed=prior.remove(pendingId);
            require(cold.mode==Mode.ACTIVE&&cold.revision==recoveredRevision&&cold.exportDigest.equals(legacyExport.digest)&&cold.pending.isEmpty()&&completed!=null&&s.blobs.verify(completed.refs.get("source"))&&pendingDigest.equals(Codec.digestBooks(Collections.singletonMap(pendingId,completed)))&&priorDigest.equals(Codec.digestBooks(prior))&&s.store.productMigrationJournal().read().phase.equals("ACTIVE"),"Forward recovery cold state mismatch");
            assertForwardLegacy(prior.get(seed.book.id));Book added=prior.get(addedId);require(added.page==2&&added.collections.size()==1&&new JSONObject(added.readerRecord).getJSONObject("text").getJSONArray("marks").length()==1&&s.blobs.verify(added.refs.get("source"))&&s.blobs.verify(prior.get(seed.book.id).refs.get("source")),"Cold postcutover progress or media lost");
        }
        System.out.println("PASS ProductForwardRecovery: legacy cutover, new native book/progress/collection, interrupted import, exact cold recovery, ACTIVE retained");
    }
    public static void main(String[] args)throws Exception{
        require(args.length==1&&args[0].startsWith("/data/local/tmp/bh-legacy-history-"),"Disposable Android root required");
        largeDerivedProof(Paths.get(args[0]));derivedRangeOwnerContract(Paths.get(args[0]));restoreTimeline(Paths.get(args[0]));coverTimeline(Paths.get(args[0]));cacheOnlyPdfTimeline(Paths.get(args[0]));for(int mode=0;mode<12;mode++)preparedPdfTimeline(Paths.get(args[0]),mode);missingPdfHistory(Paths.get(args[0]));derivedTxtTimeline(Paths.get(args[0]));derivedEpubTimeline(Paths.get(args[0]));ProductEpubCoverNativeTest.extraction(Paths.get(args[0]));for(int mode=0;mode<8;mode++)epubEmbeddedTimeline(Paths.get(args[0]),mode);derivedCbzTimeline(Paths.get(args[0]));graphicalEpubTimeline(Paths.get(args[0]));for(int mode=0;mode<6;mode++)denyGraphicalEpub(Paths.get(args[0]),mode);for(int mode=0;mode<3;mode++)denyDerivedCbz(Paths.get(args[0]),mode);denyDerivedEpub(Paths.get(args[0]),"../outside.xhtml",false);denyDerivedEpub(Paths.get(args[0]),"https://external.invalid/a.xhtml",false);denyDerivedEpub(Paths.get(args[0]),null,true);derivedDifferentBytes(Paths.get(args[0]));for(int mode=0;mode<3;mode++)derivedDuplicateAmbiguity(Paths.get(args[0]),mode);for(int mode=0;mode<3;mode++)deniedDerivedRoot(Paths.get(args[0]),mode);ambiguousTimeline(Paths.get(args[0]));wrongDigestTimeline(Paths.get(args[0]));denyCbrMigrationBypass(Paths.get(args[0]));cbrTimeline(Paths.get(args[0]));oldRandomCbrTimeline(Paths.get(args[0]));wrongCbrDigestTimeline(Paths.get(args[0]));cbrMetadataTimeline(Paths.get(args[0]));originalCbrProgressTimeline(Paths.get(args[0]));forwardRecoveryTimeline(Paths.get(args[0]));for(String format:Arrays.asList("cbz","epub","cbr"))rangeProgressTimeline(Paths.get(args[0]),format,true);for(String format:Arrays.asList("cbz","epub"))rangeProgressTimeline(Paths.get(args[0]),format,false);ProductCbrMetadataNativeTest.coverClaims(Paths.get(args[0]),CBR_RAW);originalCbrCoverFault(Paths.get(args[0]),false);originalCbrCoverFault(Paths.get(args[0]),true);System.out.println("PASS ProductOriginalCbrCover: exact verified first page, separate receipt, no duplicate mutation, fault reconciliation");System.out.println("PASS ProductCbrMetadata: exact pinned ComicInfo, native receipt, local series, safe fallback and historical dedupe/reimport");derivedCbrTimeline(Paths.get(args[0]));for(int mode=1;mode<=3;mode++)denyDerivedCbrRoot(Paths.get(args[0]),mode);System.out.println("PASS ProductDerivedCbrStorage: exact RAR4+native prepared pack, migrated root, no-op, typed restore, cold archive (JNI not exercised)");System.out.println("PASS ProductOriginalCbrStorage: synthetic native admission, actual SQLite/vault, exact ordered pack, latest reader, generic CAS denials and cold recovery (JNI not exercised)");
        System.out.println("PASS ProductSingleSourceRestore: actual SQLite/vault; two cycles, exact latest reader, abandon/cold retry and typed recovery");
    }
}
