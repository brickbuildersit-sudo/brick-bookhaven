package lab.bookhaven.logical;

import java.io.*;
import java.util.*;
import java.util.function.BooleanSupplier;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Native owner shared by original-media and transcript ports. A new instance is bound to one document. */
public final class ProductCatalogAuthority implements AutoCloseable {
    private final NormalizedStateStore store;
    private final NativeBlobPort blobs;
    private final ProductMigrationJournal journal;
    private final UUID navigation;
    private final BooleanSupplier hostCurrent;
    private final Object delivery=new Object();
    private volatile boolean revoked;
    private volatile OpenSource opened;
    private static final class OpenSource {
        final UUID handle=UUID.randomUUID();
        final String purpose,slot;
        final SourceRangeSession.Owner owner;
        final Book book;final Ref ref;final SourceRangeSession session;
        final java.util.concurrent.atomic.AtomicReference<ProductCatalogWindow> pending=new java.util.concurrent.atomic.AtomicReference<>();
        OpenSource(String purpose,String slot,SourceRangeSession.Owner owner,Book book,Ref ref,SourceRangeSession session){this.purpose=purpose;this.slot=slot;this.owner=owner;this.book=book;this.ref=ref;this.session=session;}
    }
    public ProductCatalogAuthority(NormalizedStateStore store,NativeBlobPort blobs,ProductMigrationJournal journal,UUID navigation,BooleanSupplier hostCurrent){
        this.store=Objects.requireNonNull(store);this.blobs=Objects.requireNonNull(blobs);this.journal=Objects.requireNonNull(journal);this.navigation=Objects.requireNonNull(navigation);this.hostCurrent=Objects.requireNonNull(hostCurrent);
    }
    private boolean live(){return !revoked&&hostCurrent.getAsBoolean();}
    boolean documentCurrent(){return live();}
    void requireIdleDerivedProof()throws IOException{
        synchronized(delivery){check();if(opened!=null)throw new IOException("Derived duplicate proof busy");}
    }
    private void check()throws IOException{if(!live())throw new IOException("Catalog document revoked");}
    public State status()throws IOException{check();State state=store.read();journal.reconcile(state);check();return state;}
    NormalizedStateStore nativeStore(){return store;}
    NativeBlobPort blobPort(){return blobs;}
    ProductMigrationJournal journal(){return journal;}
    public UUID navigation(){return navigation;}
    private Book match(State s,SourceRangeSession.Owner owner)throws IOException{
        Book book=s.books.get(owner.entry);Ref ref=book==null?null:book.refs.get("source");
        if(!navigation.equals(owner.navigation)||s.revision!=owner.revision||book==null||!book.incarnation.equals(owner.incarnation)||ref==null||!ref.id.equals(owner.media)||!s.pending.isEmpty())throw new IOException("Source owner denied");
        return book;
    }
    Book admit(SourceRangeSession.Owner owner)throws IOException{
        State state=status();if(state.mode!=Mode.ACTIVE)throw new IOException("Native authority inactive");
        Book book=match(state,owner);if(!current(owner,book,book.refs.get("source")))throw new IOException("Source owner stale");return book;
    }
    boolean current(SourceRangeSession.Owner owner,Book book,Ref ref)throws IOException{
        return live()&&navigation.equals(owner.navigation)&&store.sourceOwnerCurrent(owner,book,ref)&&live();
    }
    Book admitShadow(String digest,SourceRangeSession.Owner owner)throws IOException{return admitShadow(digest,owner,false);}
    Book admitShadowReadOnly(String digest,SourceRangeSession.Owner owner)throws IOException{return admitShadow(digest,owner,true);}
    private boolean shadowPhase(ProductMigrationJournal.Witness w,boolean readOnly){return w!=null&&("COPYING".equals(w.phase)||(readOnly&&"SEALED".equals(w.phase)));}
    private Book admitShadow(String digest,SourceRangeSession.Owner owner,boolean readOnly)throws IOException{
        State s=status();ProductMigrationJournal.Witness w=journal.read();
        if(s.mode!=Mode.SHADOW||!shadowPhase(w,readOnly)||!digest.equals(w.export)||!digest.equals(s.exportDigest))throw new IOException("Shadow authority denied");
        Book book=match(s,owner);Ref ref=book.refs.get("source");
        if(!blobs.verify(ref)||!currentShadow(digest,owner,book,ref,readOnly))throw new IOException("Shadow source not verified");return book;
    }
    boolean currentShadow(String digest,SourceRangeSession.Owner owner,Book book,Ref ref)throws IOException{return currentShadow(digest,owner,book,ref,false);}
    boolean currentShadowReadOnly(String digest,SourceRangeSession.Owner owner,Book book,Ref ref)throws IOException{return currentShadow(digest,owner,book,ref,true);}
    private boolean currentShadow(String digest,SourceRangeSession.Owner owner,Book book,Ref ref,boolean readOnly)throws IOException{
        if(!live())return false;State s=store.read();ProductMigrationJournal.Witness w=journal.read();
        if(s.mode!=Mode.SHADOW||!shadowPhase(w,readOnly)||!digest.equals(w.export)||!digest.equals(s.exportDigest))return false;
        Book actual=match(s,owner);return actual.legacyMetadata.equals(book.legacyMetadata)&&actual.refs.get("source").equals(ref)&&live();
    }
    /** Called only on the serial storage queue. Exact original source; no derived/pack masquerade. */
    public UUID openOriginal(long revision,UUID entry,UUID incarnation,UUID media)throws IOException{return openTyped("original",revision,entry,incarnation,media);}
    public UUID openDerived(long revision,UUID entry,UUID incarnation,UUID media)throws IOException{return openTyped("derived",revision,entry,incarnation,media);}
    private UUID openTyped(String purpose,long revision,UUID entry,UUID incarnation,UUID media)throws IOException{
        check();SourceRangeSession.Owner owner=new SourceRangeSession.Owner(navigation,entry,incarnation,media,revision);
        Book book=admit(owner);Ref ref=book.refs.get("source");
        if("original".equals(purpose)){if(book.representation!=Representation.ORIGINAL||"cbr".equals(book.format))throw new IOException("Original reader capability unavailable");}
        else if(!"derived".equals(purpose)||book.representation!=Representation.LEGACY_DERIVED_V2||!ProductLegacyDerivedV2.KIND.equals(ref.kind))throw new IOException("Derived reader capability unavailable");
        NativeBlobPort.DerivedReadPermit permit="derived".equals(purpose)?blobs.verifyDerivedRead(book):null;
        if(permit!=null&&!permit.matches(owner.entry,owner.incarnation,ref))throw new IOException("Derived read permit owner mismatch");
        if(permit!=null&&"epub".equals(book.format))ProductDerivedTxtRestore.verifiedEpubGraphic(book,permit.header().descriptor);
        closeSourceInternal();VerifiedRangeReader reader=permit==null?blobs.openVerifiedRead(ref):blobs.openVerifiedDerivedRead(permit);SourceRangeSession session=new SourceRangeSession(owner,reader,o->current(o,book,ref),System::nanoTime);
        OpenSource next=new OpenSource(purpose,"source",owner,book,ref,session);
        try { synchronized(delivery){check();if(!current(owner,book,ref))throw new IOException("Source revoked");opened=next;}return next.handle; }
        catch(IOException|RuntimeException failure){session.close();throw failure;}
    }
    private boolean coverCurrent(SourceRangeSession.Owner owner,Book book,Ref ref,String role)throws IOException{
        if(!live()||!navigation.equals(owner.navigation))return false;State s=store.read();Book current=s.books.get(book.id);
        return live()&&s.mode==Mode.ACTIVE&&s.revision==owner.revision&&s.pending.isEmpty()&&current!=null&&current.incarnation.equals(book.incarnation)&&ref.equals(current.refs.get(role));
    }
    public static final class CoverLease {
        public final UUID handle;public final Ref ref;CoverLease(UUID handle,Ref ref){this.handle=handle;this.ref=ref;}
    }
    public CoverLease openCover(long revision,UUID entry,UUID incarnation,String role)throws IOException{
        check();if(!Arrays.asList("coverFront","coverBack").contains(role))throw new IOException("Cover role");
        State state=status();Book book=state.books.get(entry);Ref ref=book==null?null:book.refs.get(role);
        if(ref==null||!book.incarnation.equals(incarnation)||!Arrays.asList("image/jpeg","image/png").contains(ref.kind))throw new IOException("Cover source");
        SourceRangeSession.Owner owner=new SourceRangeSession.Owner(navigation,entry,incarnation,ref.id,revision);
        if(!coverCurrent(owner,book,ref,role))throw new IOException("Cover owner denied");
        closeSourceInternal();VerifiedRangeReader reader=blobs.openVerifiedRead(ref);
        SourceRangeSession session=new SourceRangeSession(owner,reader,o->coverCurrent(o,book,ref,role),System::nanoTime);
        OpenSource next=new OpenSource("cover",role,owner,book,ref,session);
        try{synchronized(delivery){check();opened=next;}return new CoverLease(next.handle,ref);}catch(IOException|RuntimeException failure){session.close();throw failure;}
    }
    private boolean openCurrent(OpenSource source)throws IOException{return "cover".equals(source.purpose)?coverCurrent(source.owner,source.book,source.ref,source.slot):current(source.owner,source.book,source.ref);}
    public ProductCatalogWindow readWindow(String purpose,UUID handle,long revision,long offset,int count)throws IOException{
        check();OpenSource source=opened;
        if(source==null||!source.purpose.equals(purpose)||!source.handle.equals(handle)||source.owner.revision!=revision||count<1||count>ProductCatalogWindow.MAX_WINDOW)throw new IOException("Source window denied");
        SourceRangeSession.Grant grant=source.session.issue(source.owner,offset,count);byte[] bytes=new byte[count];int filled=0;
        try(InputStream in=source.session.consume(source.owner,grant.token,offset,count)){
            while(filled<count){int n=in.read(bytes,filled,count-filled);if(n<=0)throw new EOFException("Incomplete source window");filled+=n;}
        }
        if(source!=opened||!openCurrent(source))throw new IOException("Source window revoked");
        ProductCatalogWindow window=new ProductCatalogWindow(purpose,handle,revision,offset,bytes);
        synchronized(delivery){if(!live()||opened!=source||!source.pending.compareAndSet(null,window))throw new IOException("Source delivery busy/revoked");}
        return window;
    }
    /** Linearized delivery with document revoke; queue performs disk reads outside monitor. */
    public boolean deliverWindow(ProductCatalogWindow window,Runnable post){
        synchronized(delivery){OpenSource source=opened;
            if(!live()||source==null||!source.purpose.equals(window.purpose)||!source.handle.equals(window.handle)||source.owner.revision!=window.revision||!source.pending.compareAndSet(window,null))return false;
            // Native host serial queue must revoke this open lease before any catalog revision mutation.
            post.run();return true;
        }
    }
    public void closeOriginal(UUID handle)throws IOException{
        OpenSource source=opened;if(source==null||!source.handle.equals(handle))throw new IOException("Source handle denied");closeSourceInternal();
    }
    /** Revoke before every revision-changing write on the one serialized storage queue. */
    public void invalidateOwnerLeases(Runnable transcriptInvalidation)throws IOException{
        OpenSource source;synchronized(delivery){source=opened;opened=null;if(transcriptInvalidation!=null)transcriptInvalidation.run();}if(source!=null)source.session.close();
    }
    private void closeSourceInternal()throws IOException{
        OpenSource source;synchronized(delivery){source=opened;opened=null;}if(source!=null)source.session.close();
    }
    public void retireWindow(ProductCatalogWindow window){
        synchronized(delivery){OpenSource source=opened;
            if(source!=null&&source.purpose.equals(window.purpose)&&source.handle.equals(window.handle)&&source.owner.revision==window.revision){
                source.pending.compareAndSet(window,null);
            }
        }
    }
    public boolean deliverOtherWindow(Runnable action){
        synchronized(delivery){if(!live())return false;action.run();return true;}
    }
    public void revokeDocument(){synchronized(delivery){revoked=true;}}
    @Override public void close()throws IOException{revokeDocument();closeSourceInternal();}
}
