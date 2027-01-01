package lab.bookhaven.logical;
import android.content.Context;
import java.io.IOException;
import java.nio.file.Path;
import java.util.*;
import java.util.function.BooleanSupplier;
import org.json.*;
import lab.bookhaven.AndroidCatalog;
import static lab.bookhaven.logical.LogicalRepository.*;

/** One actual candidate host: catalog and OCR use the same normalized store and native
 * vault authority. No legacy browser authority fallback after ACTIVE. Explicit package gate. */
public final class ProductCatalogHost implements ProductCatalogTransport {
    private final NormalizedStateStore store;
    private final AndroidCatalog vault;
    private final ProductCatalogAuthority authority;
    private final ProductCatalogPort catalog;
    private final TranscriptPort transcript;
    private final ProductCatalogMigration migration;
    private final ProductCatalogMutations mutations;
    private final NativeBlobPort blobs;
    private final ProductCbrReader cbr;
    public interface NativeEmptyPermit {boolean authorized(UUID document);}
    private NativeEmptyPermit emptyPermit;
    public interface NativeMigrationPermit {boolean authorized(UUID document,String export,String browserDigest);}
    private NativeMigrationPermit migrationPermit;
    /** Host-only explicit authorization for an exact reviewed nonempty synthetic migration. */
    public void permitMigration(NativeMigrationPermit permit){this.migrationPermit=Objects.requireNonNull(permit);}
    public void permitFreshCandidateEmpty(NativeEmptyPermit permit){this.emptyPermit=Objects.requireNonNull(permit);}
    private static String emptyBrowserDigest()throws IOException{
        return CatalogTranscriptStore.digest("bookhaven-empty-browser-inventory-v1".getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }
    private Object activateEmpty(JSONArray args)throws IOException,JSONException{
        if(args.length()!=2||emptyPermit==null||!emptyPermit.authorized(authority.navigation()))throw new IOException("Native empty activation not authorized");
        String export=args.getString(0),browser=args.getString(1);
        State s=authority.status();if(s.mode!=Mode.SHADOW||!s.books.isEmpty()||!s.pending.isEmpty()||!s.retired.isEmpty()||!emptyBrowserDigest().equals(browser)||!export.equals(s.exportDigest))throw new IOException("Fresh empty inventory denied");
        // Main-frame candidate proof confirms actual WebLock+empty old stores; native verifies
        // exact empty shadow and durable transcript witness independently on same database.
        migration.cutover(export,new ProductCatalogMigration.NativeCutoverGuard(){
            public boolean authorized(){return authority.documentCurrent()&&emptyPermit.authorized(authority.navigation());}
            public boolean browserFrozenAndCurrent(String digest)throws IOException{return authorized()&&emptyBrowserDigest().equals(digest)&&browser.equals(digest);}
            public boolean completeDerivedProof(String digest,String expected)throws IOException{return ShadowTranscriptWitness.complete(store.transcript2(),store.read(),digest,expected,book->{throw new IOException("Expected empty proof");});}
        });
        return catalog.invokeUncheckedStatus();
    }
    private Object activateMigration(JSONArray args)throws IOException,JSONException{
        if(args.length()!=2||migrationPermit==null)throw new IOException("Migration native permit missing");
        String export=args.getString(0),browser=args.getString(1);
        if(!export.matches("[a-f0-9]{64}")||!browser.matches("[a-f0-9]{64}")||!migrationPermit.authorized(authority.navigation(),export,browser))throw new IOException("Migration approval denied");
        ProductLegacyHistory history=authority.journal().inventory(export);
        if(history==null)throw new IOException("Legacy raw inventory missing");
        history.verifyLive(store.read());
        migration.cutover(export,new ProductCatalogMigration.NativeCutoverGuard(){
            public boolean authorized(){return authority.documentCurrent()&&migrationPermit.authorized(authority.navigation(),export,browser);}
            public boolean browserFrozenAndCurrent(String digest){return authorized()&&browser.equals(digest);}
            public boolean completeDerivedProof(String digest,String expected)throws IOException{
                State s=store.read();
                return ShadowTranscriptWitness.complete(store.transcript2(),s,digest,expected,book->{
                    Ref ref=book.refs.get("source");SourceRangeSession.Owner owner=new SourceRangeSession.Owner(authority.navigation(),book.id,book.incarnation,ref.id,s.revision);
                    authority.admitShadowReadOnly(digest,owner);String fingerprint=new JSONObject(book.legacyMetadata).getString("contentHash");
                    return blobs.openTranscriptPdf(ref,owner,fingerprint,()->!authority.documentCurrent());
                });
            }
        });
        return catalog.invokeUncheckedStatus();
    }
    private ProductCatalogHost(NormalizedStateStore store,AndroidCatalog vault,ProductCatalogAuthority authority,ProductCatalogPort catalog,TranscriptPort transcript,ProductCatalogMigration migration,ProductCatalogMutations mutations,NativeBlobPort blobs,ProductCbrReader cbr){
        this.store=store;this.vault=vault;this.authority=authority;this.catalog=catalog;this.transcript=transcript;this.migration=migration;this.mutations=mutations;this.blobs=blobs;this.cbr=cbr;
    }
    /** Must be called on host serial storage worker only, not UI. */
    public static ProductCatalogHost create(Context context,UUID navigation,BooleanSupplier current,ProductCatalogMutations.NativeAdmission admission,long transcriptQuota)throws IOException{
        String installed=context.getPackageName();
        if(org.brick.bookhaven.r13.ProductCatalogMode.OFFICIAL.equals(installed)){
            try{
                android.os.Bundle meta=context.getPackageManager().getApplicationInfo(installed,android.content.pm.PackageManager.GET_META_DATA).metaData;
                if(!org.brick.bookhaven.r13.ProductCatalogMode.required(installed,
                    meta==null?null:meta.getString(org.brick.bookhaven.r13.ProductCatalogMode.KEY),
                    meta==null?null:meta.getString(org.brick.bookhaven.r13.ProductCatalogMode.PACKAGE_KEY)))
                    throw new IOException("Product catalog authority denied");
            }catch(android.content.pm.PackageManager.NameNotFoundException|IllegalStateException denied){
                throw new IOException("Product catalog authority denied",denied);
            }
        }else if(!"org.brick.bookhaven.refactorcandidate".equals(installed))throw new IOException("Candidate package denied");
        if(!current.getAsBoolean()||transcriptQuota<1)throw new IOException("Catalog host admission denied");
        Path root=context.getNoBackupFilesDir().getCanonicalFile().toPath().resolve("bookhaven-product-catalog-v5");
        NormalizedStateStore store=NormalizedStateStore.openProduct(root,p->{});
        AndroidCatalog vault=null;TranscriptPort transcript=null;
        try{
            vault=AndroidCatalog.openProduct(root);
            store.enableRemovals();store.enableRestores();store.enableComicIndex();
            ProductMigrationJournal journal=store.productMigrationJournal();
            store.enableTranscript2(transcriptQuota);
            NativeBlobPort blobs=new NativeBlobPort(root,vault,new ProductMediaPolicy(()->!current.getAsBoolean()),p->{},()->!current.getAsBoolean(),true);
            ProductCatalogAuthority authority=new ProductCatalogAuthority(store,blobs,journal,navigation,current);
            LogicalRepository repo=new LogicalRepository(store,blobs,(t,o,m)->{throw new IOException("No claim outside native import");});
            ProductCatalogMigration migration=new ProductCatalogMigration(store,blobs,repo,journal);
            transcript=new TranscriptPort(navigation,blobs,store.transcript2(),new TranscriptPort.Authority(){
                public Book admit(SourceRangeSession.Owner owner)throws IOException{return authority.admit(owner);}
                public boolean current(SourceRangeSession.Owner owner,Book book,Ref ref)throws IOException{return authority.current(owner,book,ref);}
                public String fingerprint(Book book)throws IOException,JSONException{
                    // The actual retained historical fingerprint remains distinct from the raw ref hash.
                    String value=new JSONObject(book.legacyMetadata).getString("contentHash");
                    if(!value.matches("(?:[a-f0-9]{64}|sha256-chunks-v1:[1-9][0-9]{0,8}:[a-f0-9]{64})"))throw new IOException("Source fingerprint required");
                    return value;
                }
                public Book admitShadow(String export,SourceRangeSession.Owner owner)throws IOException{return authority.admitShadow(export,owner);}
                public boolean currentShadow(String export,SourceRangeSession.Owner owner,Book book,Ref ref)throws IOException{return authority.currentShadow(export,owner,book,ref);}
            });
            TranscriptPort t=transcript;ProductCbrReader cbr=new ProductCbrReader(authority);
            ProductCatalogMutations mutations=new ProductCatalogMutations(authority,admission,()->{
                // All mutation calls use the single storage queue; invalidate before commit.
                cbr.invalidate();try{t.invalidateOwnerLeases();}catch(IOException e){throw new IllegalStateException("Transcript lease still live",e);}
            });
            ProductCatalogPort port=new ProductCatalogPort(authority,migration,root.resolve("migration-stage"));
            return new ProductCatalogHost(store,vault,authority,port,transcript,migration,mutations,blobs,cbr);
        }catch(IOException|RuntimeException e){if(transcript!=null)try{transcript.close();}catch(IOException ignored){}if(vault!=null)vault.close();store.close();throw e;}
    }
    public ProductCatalogAuthority authority(){return authority;}
    public ProductCatalogMutations mutations(){return mutations;}
    public void enableCoverAdmission(ProductCatalogMutations.NativeCoverAdmission admission){catalog.enableCoverAdmission(admission);}
    public void enableMutations(){catalog.enableMutations(mutations,this::nativePageCount);}
    private int nativePageCount(Book book)throws IOException{
        try{
            Ref ref=book.refs.get("source");State s=authority.status();
            SourceRangeSession.Owner owner=new SourceRangeSession.Owner(authority.navigation(),book.id,book.incarnation,ref.id,s.revision);
            Book current=authority.admit(owner);
            if("pdf".equals(book.format)){
                try{return transcript.physicalPages(current);}catch(IOException inactive){
                    String fingerprint=new JSONObject(book.legacyMetadata).getString("contentHash");
                    try(CatalogPdfLease lease=blobs.openTranscriptPdf(ref,owner,fingerprint,()->!authority.documentCurrent())){return lease.owner.pages;}
                }
            }
            if(book.representation==Representation.LEGACY_DERIVED_V2)return independentRangePageCount(authority,book,s.revision);
            if("txt".equals(book.format))return 1200; // bounded reflow anchor domain, not physical page claim
            if("cbr".equals(book.format)&&book.representation==Representation.ORIGINAL)return originalCbrPageCount(authority,cbr,book,s.revision);
            if("cbz".equals(book.format)||"epub".equals(book.format))return independentRangePageCount(authority,book,s.revision);
            throw new IOException("Native page proof unavailable for format");
        }catch(JSONException e){throw new IOException("Native page proof",e);}
    }
    static int independentRangePageCount(ProductCatalogAuthority authority,Book book,long revision)throws IOException{
        Ref ref=book.refs.get("source");
        authority.admit(new SourceRangeSession.Owner(authority.navigation(),book.id,book.incarnation,ref.id,revision));
        // Same immutable source may be held by a current range reader. Only after exact
        // admission, retire the source lease before the independent full proof.
        authority.invalidateOwnerLeases(null);
        try{
            if(book.representation==Representation.LEGACY_DERIVED_V2){
                JSONObject descriptor=authority.blobPort().verifyProductDerived(book).descriptor;
                if("decoded-pages".equals(descriptor.getString("profile")))return descriptor.getJSONArray("pages").length();
                if("semantic-text".equals(descriptor.getString("profile")))return 1200;
                throw new IOException("Derived page proof");
            }
            if("cbz".equals(book.format)||"epub".equals(book.format))return authority.blobPort().productOriginalPageProof(ref);
            throw new IOException("Range page proof unavailable for format");
        }catch(JSONException e){throw new IOException("Native page proof",e);}
    }
    static int originalCbrPageCount(ProductCatalogAuthority authority,ProductCbrReader reader,Book book,long revision)throws IOException{
        try{
            Ref ref=book.refs.get("source"),pack=book.refs.get("comicPages");
            JSONObject metadata=new JSONObject(book.legacyMetadata);
            CbrPageSession.Owner owner=new CbrPageSession.Owner(authority.navigation(),book.id,book.incarnation,ref.id,pack.id,revision);
            if(!authority.nativeStore().cbrOwnerCurrent(owner,book,ref,pack))throw new IOException("CBR owner");
            // Serialized host: the current/retired reader may own the same immutable generation.
            // Release it before acquiring the independent page proof; keep non-overlap fail closed.
            reader.close();
            try(CbrPackLease lease=authority.blobPort().openCbrPack(pack,new CbrPack.Source(ref.sha,ref.size),metadata.getString("cbrIndexSha"),authority::documentCurrent)){
                if(lease.index.pages.size()!=metadata.getInt("cbrPageCount"))throw new IOException("CBR count witness");return lease.index.pages.size();
            }
        }catch(JSONException e){throw new IOException("Native page proof",e);}
    }
    /** Explicit separately authorized native freeze+proof callback, never a renderer operation. */
    public void cutover(String export,ProductCatalogMigration.NativeCutoverGuard guard)throws IOException{authority.status();migration.cutover(export,guard);}
    @Override public Object invoke(String op,JSONArray args)throws Exception{
        if("catalogOpenCbr".equals(op)){if(args.length()!=4)throw new IOException("CBR arity");return cbr.open(ProductCatalogPort.integer(args.get(0),ProductCatalogWindow.MAX_SAFE),ProductCatalogPort.uuid(args.get(1)),ProductCatalogPort.uuid(args.get(2)),ProductCatalogPort.uuid(args.get(3)));}
        if("catalogCbrList".equals(op)){if(args.length()!=2)throw new IOException("CBR arity");return cbr.list(ProductCatalogPort.uuid(args.get(0)),(int)ProductCatalogPort.integer(args.get(1),1000));}
        if("catalogCbrPage".equals(op)){if(args.length()!=3)throw new IOException("CBR arity");return cbr.select(ProductCatalogPort.uuid(args.get(0)),(int)ProductCatalogPort.integer(args.get(1),999),ProductCatalogPort.integer(args.get(2),ProductCatalogWindow.MAX_SAFE));}
        if("catalogCloseCbr".equals(op)){if(args.length()!=1)throw new IOException("CBR arity");cbr.close(ProductCatalogPort.uuid(args.get(0)));return true;}
        if("catalogMigrationCommitEmpty".equals(op))return activateEmpty(args);
        if("catalogMigrationCommit".equals(op))return activateMigration(args);
        if(op.startsWith("libraryTranscript2")||"libraryTranscriptMigrationOpen".equals(op))return transcript.invoke(op,args);
        return catalog.invoke(op,args);
    }
    @Override public ProductCatalogWindow readWindow(String purpose,UUID handle,long revision,long offset,int count)throws Exception{
        if("comicPage".equals(purpose))return cbr.read(handle,revision,offset,count);
        if("transcript".equals(purpose)){if(!authority.documentCurrent())throw new IOException("Catalog document revoked");return transcript.readWindow(handle,revision,offset,count);}
        return catalog.readWindow(purpose,handle,revision,offset,count);
    }
    @Override public boolean deliverWindow(ProductCatalogWindow window,Runnable post){
        if("comicPage".equals(window.purpose)){final boolean[] sent={false};return authority.deliverOtherWindow(()->sent[0]=cbr.deliver(window,post))&&sent[0];}
        if(!"transcript".equals(window.purpose))return catalog.deliverWindow(window,post);
        try{return authority.deliverOtherWindow(()->{try{transcript.deliverWindow(window,post);}catch(IOException e){throw new IllegalStateException(e);}});}catch(IllegalStateException e){return false;}
    }
    @Override public Object appendWindow(ProductCatalogWindow window)throws Exception{return catalog.appendWindow(window);}
    @Override public void retireWindow(ProductCatalogWindow window){
        if("comicPage".equals(window.purpose))cbr.retire(window);else if(!"transcript".equals(window.purpose))catalog.retireWindow(window);
        else authority.revokeDocument(); // fail closed until exact transcript retire hook integrated; no stale retry.
    }
    @Override public void revokeDocument(){catalog.revokeDocument();}
    @Override public void close()throws Exception{
        revokeDocument();
        try{transcript.close();}finally{try{cbr.close();}finally{try{catalog.close();}finally{try{vault.close();}finally{store.close();}}}}
    }
}
