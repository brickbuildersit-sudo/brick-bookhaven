package lab.bookhaven.logical;
import lab.bookhaven.MediaLab;
import lab.bookhaven.AndroidCatalog;
import lab.bookhaven.GenerationLease;
import lab.bookhaven.GcIntent;
import lab.bookhaven.LogicalOperationLock;
import java.io.*;
import java.nio.channels.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Existing native MediaLab source-file authority. Deliberately refuses unsupported
 * derived asset profiles until their proper typed bounds/storage are implemented.
 */
public final class NativeBlobPort implements Blobs {
    private final Path root;private final AndroidCatalog db;private final MediaLab engine;
    private final MediaLab.Fault fault;private final boolean derived;private final boolean leaseProtection;private final java.util.function.BooleanSupplier cancelled;
    public NativeBlobPort(Path root,AndroidCatalog db)throws IOException{this(root,db,null,p->{},()->false);}
    public NativeBlobPort(Path root,AndroidCatalog db,MediaLab.ProfilePolicy policy,MediaLab.Fault fault,java.util.function.BooleanSupplier cancelled)throws IOException{
        this(root,db,policy,fault,cancelled,false);
    }
    public NativeBlobPort(Path root,AndroidCatalog db,MediaLab.ProfilePolicy policy,MediaLab.Fault fault,java.util.function.BooleanSupplier cancelled,boolean leaseProtection)throws IOException{
        this.root=root;this.db=db;this.derived=policy!=null;this.cancelled=cancelled;this.leaseProtection=leaseProtection;this.fault=fault;
        engine=new MediaLab(root,db,AndroidCatalog::forceDirectory,fault,AndroidCatalog::availableSpace,policy);
    }
    private void supported(Ref ref)throws IOException{if(!Arrays.asList("pdf","epub","cbz","cbr","txt").contains(ref.kind)&&!derived)throw new IOException("Derived media profile not enabled");}
    private static boolean exact(MediaLab.Entry e,Ref r){return e!=null&&e.id.equals(r.id)&&e.hash.equals(r.sha)&&e.format.equals(r.kind)&&e.size==r.size;}
    @Override public boolean verify(Ref ref)throws IOException{supported(ref);return engine.verifyEntry(ref.id,ref.kind,ref.sha,ref.size);}
    @Override public void ingest(Ref ref,MediaLab.Source source)throws IOException{
        supported(ref);Map<UUID,String> recovered=engine.recover();MediaLab.Entry existing=db.entry(ref.id);
        if(existing!=null){if(!exact(existing,ref))throw new IOException("Conflicting native media identity");if(!verify(ref))throw new IOException("Explicit repair required");return;}
        // Explicit replay of the same expected hash can abandon a proven incomplete intent, never delete bytes.
        MediaLab.locked(root,()->{
            for(MediaLab.Intent i:db.pending())if(i.entry.equals(ref.id)){
                if(!i.hash.equals(ref.sha)||!i.format.equals(ref.kind)||i.size!=ref.size||i.prior!=null||!"quarantined-incomplete".equals(recovered.get(i.generation)))throw new IOException("Ambiguous prior source intent");
                db.abandon(i);
            }
            return null;
        });
        MediaLab.Entry added=engine.importNew(ref.id,ref.kind,ref.sha,ref.size,source,cancelled);
        if(!exact(added,ref))throw new IOException("Native receipt mismatch");
    }
    @Override public void repair(Ref ref,MediaLab.Source source)throws IOException{
        supported(ref);if(!exact(db.entry(ref.id),ref))throw new IOException("No exact stored identity");
        if(!exact(engine.repair(ref.id,source,cancelled),ref))throw new IOException("Repair receipt mismatch");
    }
    /** Only called after exact retired owner and no live/pending refs under logical lock. */
    boolean collectRetired(CollectionWitness witness)throws IOException{
        Ref ref=witness.ref;Receipt receipt=witness.receipt;
        LogicalOperationLock.assertHeld(root,witness.lockToken);
        if(!leaseProtection||!"remove".equals(receipt.kind))throw new IOException("GC profile denied");
        supported(ref);
        return MediaLab.locked(root,()->{
            MediaLab.Entry current=db.entry(ref.id);if(!exact(current,ref))throw new IOException("GC exact media missing");
            GcIntent intent=new GcIntent(receipt.op,receipt.entry,receipt.incarnation,receipt.after,receipt.digest,current);
            try(GenerationLease exclusive=GenerationLease.acquire(root,current.generation,false)){
                return collectGeneration(intent);
            }
        });
    }
    private boolean exactExistingFile(Path file,String hash,long size)throws IOException{
        if(Files.notExists(file,LinkOption.NOFOLLOW_LINKS))return false;
        if(!Files.isRegularFile(file,LinkOption.NOFOLLOW_LINKS)||Files.size(file)!=size)throw new IOException("GC file mismatch");
        try(InputStream input=Files.newInputStream(file,LinkOption.NOFOLLOW_LINKS)){
            MessageDigest md=MessageDigest.getInstance("SHA-256");byte[] buf=new byte[MediaLab.BUFFER];int n;long bytes=0;
            while((n=input.read(buf))!=-1){if(n==0||n>size-bytes)throw new IOException("GC byte bounds");bytes+=n;md.update(buf,0,n);}
            StringBuilder hex=new StringBuilder();for(byte b:md.digest())hex.append(String.format(Locale.ROOT,"%02x",b&255));
            if(bytes!=size||!hash.equals(hex.toString()))throw new IOException("GC content mismatch");
            return true;
        }catch(java.security.NoSuchAlgorithmException impossible){throw new IOException(impossible);}
    }
    private boolean collectGeneration(GcIntent intent)throws IOException{
        Path directory=root.resolve("media"),file=directory.resolve(intent.generation+".bin");
        boolean present=exactExistingFile(file,intent.hash,intent.size);String phase=db.prepareGc(intent,present);
        if("done".equals(phase)){if(present)throw new IOException("GC resurrection");return true;}
        if(!"prepared".equals(phase))throw new IOException("GC phase denied");
        fault.hit("gc-prepared");
        if(present)Files.delete(file); // only exact hashed immutable generation, no directory traversal
        fault.hit("gc-unlinked");
        AndroidCatalog.forceDirectory(directory);
        fault.hit("gc-synced");
        db.completeGc(intent);fault.hit("gc-done");return true;
    }
    /** Lab fault injection only. Move exact original bytes to evidence, never delete them. */
    void quarantineForRepairTest(Ref ref)throws IOException{
        LogicalOperationLock.assertHeld(root);if(!leaseProtection||!"pdf".equals(ref.kind))throw new IOException("Repair fault profile denied");
        MediaLab.locked(root,()->{
            MediaLab.Entry e=db.entry(ref.id);if(!exact(e,ref)||db.intentionallyCollected(e))throw new IOException("Repair fault source mismatch");
            try(GenerationLease lease=GenerationLease.acquire(root,e.generation,false)){
                Path media=root.resolve("media"),evidence=root.resolve("repair-evidence");Files.createDirectories(evidence);
                if(!Files.isDirectory(evidence,LinkOption.NOFOLLOW_LINKS))throw new IOException("Repair evidence path");
                Path source=media.resolve(e.generation+".bin"),target=evidence.resolve(e.generation+".bin");
                if(!exactExistingFile(source,ref.sha,ref.size)||!Files.notExists(target,LinkOption.NOFOLLOW_LINKS))throw new IOException("Repair evidence collision");
                Files.move(source,target,StandardCopyOption.ATOMIC_MOVE);
                AndroidCatalog.forceDirectory(media);AndroidCatalog.forceDirectory(evidence);return null;
            }
        });
    }
    int productOriginalPageProof(Ref ref)throws IOException{
        supported(ref);if(!leaseProtection||!Arrays.asList("cbz","epub").contains(ref.kind))throw new IOException("Original page profile");
        return MediaLab.locked(root,()->{
            MediaLab.Entry e=db.entry(ref.id);if(!exact(e,ref)||db.intentionallyCollected(e))throw new IOException("Original generation");
            Path file=root.resolve("media").resolve(e.generation+".bin");
            try(GenerationLease lease=GenerationLease.acquire(root,e.generation,true)){
                if(!exactExistingFile(file,ref.sha,ref.size))throw new IOException("Original immutable source");
                return ProductOriginalPolicy.validate(file,ref.kind,cancelled);
            }
        });
    }
    /** Product v2 legacy source binds its own descriptor to exact catalog owner and historical alias. */
    ProductLegacyDerivedV2.Header verifyProductDerived(Book book)throws IOException{
        Ref ref=book.refs.get("source");if(book.representation!=Representation.LEGACY_DERIVED_V2||!ProductLegacyDerivedV2.KIND.equals(ref.kind)||!leaseProtection)throw new IOException("Derived owner profile");
        return MediaLab.locked(root,()->{
            MediaLab.Entry e=db.entry(ref.id);if(!exact(e,ref)||db.intentionallyCollected(e))throw new IOException("Derived generation");
            Path file=root.resolve("media").resolve(e.generation+".bin");
            try(GenerationLease lease=GenerationLease.acquire(root,e.generation,true)){
                if(!exactExistingFile(file,ref.sha,ref.size))throw new IOException("Derived immutable source");
                ProductLegacyDerivedV2.Header header=ProductLegacyDerivedV2.validate(file,cancelled);ProductLegacyDerivedV2.bind(header,book);return header;
            }
        });
    }
    /** Explicit long-lived verified lease for the bounded experimental source profile.
     * No caller can use this path without generation lease protection enabled. */
    static final class DerivedReadPermit{
        final Ref ref;final UUID entry,incarnation;private final String descriptor;private final long payloadOffset;
        private DerivedReadPermit(Book book,ProductLegacyDerivedV2.Header header){ref=book.refs.get("source");entry=book.id;incarnation=book.incarnation;descriptor=header.descriptor.toString();payloadOffset=header.payloadOffset;}
        ProductLegacyDerivedV2.Header header()throws IOException{
            try{return new ProductLegacyDerivedV2.Header(new org.json.JSONObject(descriptor),payloadOffset);}catch(org.json.JSONException e){throw new IOException("Verified derived descriptor unavailable",e);}
        }
        boolean matches(UUID entry,UUID incarnation,Ref source){return this.entry.equals(entry)&&this.incarnation.equals(incarnation)&&ref.equals(source);}
    }
    DerivedReadPermit verifyDerivedRead(Book book)throws IOException{
        return new DerivedReadPermit(book,verifyProductDerived(book));
    }
    VerifiedRangeReader openVerifiedDerivedRead(DerivedReadPermit permit)throws IOException{
        if(permit==null||!ProductLegacyDerivedV2.KIND.equals(permit.ref.kind))throw new IOException("Derived read permit required");
        return openVerifiedRead(permit.ref,permit);
    }
    VerifiedRangeReader openVerifiedRead(Ref ref)throws IOException{return openVerifiedRead(ref,null);}
    private VerifiedRangeReader openVerifiedRead(Ref ref,DerivedReadPermit permit)throws IOException{
        supported(ref);if(!leaseProtection)throw new IOException("Verified generation lease required");
        return MediaLab.locked(root,()->{
            MediaLab.Entry e=db.entry(ref.id);if(!exact(e,ref)||db.intentionallyCollected(e))throw new IOException("No exact readable media");
            Path p=root.resolve("media").resolve(e.generation+".bin");
            if(!Files.isRegularFile(p,LinkOption.NOFOLLOW_LINKS)||Files.size(p)!=ref.size)throw new IOException("Missing file");
            GenerationLease lease=GenerationLease.acquire(root,e.generation,true);
            FileChannel ch;try{ch=FileChannel.open(p,StandardOpenOption.READ,LinkOption.NOFOLLOW_LINKS);}catch(IOException|RuntimeException failure){lease.close();throw failure;}
            return permit==null?new VerifiedRangeReader(ch,lease,ref.sha,ref.size,cancelled):VerifiedRangeReader.forDerived(ch,lease,permit,cancelled);
        });
    }
    /** Same generation vault authority; physical PDF proof and range lease are native-only. */
    CatalogPdfLease openTranscriptPdf(Ref ref,SourceRangeSession.Owner owner,String fingerprint,java.util.function.BooleanSupplier taskCancelled)throws IOException{
        supported(ref);if(!leaseProtection||!"pdf".equals(ref.kind)||!owner.media.equals(ref.id))throw new IOException("Transcript source profile");
        return MediaLab.locked(root,()->{
            MediaLab.Entry e=db.entry(ref.id);if(!exact(e,ref)||db.intentionallyCollected(e))throw new IOException("No exact transcript source");
            Path media=root.resolve("media"),file=media.resolve(e.generation+".bin");
            if(!Files.isRegularFile(file,LinkOption.NOFOLLOW_LINKS)||Files.size(file)!=ref.size)throw new IOException("Transcript source unavailable");
            GenerationLease lease=GenerationLease.acquire(root,e.generation,true);
            return CatalogPdfLease.prove(media,file,lease,owner,ref.sha,ref.size,fingerprint,()->cancelled.getAsBoolean()||taskCancelled.getAsBoolean());
        });
    }
    /** Exact native pack generation; caller supplies immutable trusted source/index witness. */
    CbrPackLease openCbrPack(Ref ref,CbrPack.Source source,String indexSha,java.util.function.BooleanSupplier current)throws IOException{
        supported(ref);if(!leaseProtection||!ProfileLimits.CBR_PACK_KIND.equals(ref.kind))throw new IOException("Pack lease profile");
        return MediaLab.locked(root,()->{
            MediaLab.Entry entry=db.entry(ref.id);if(!exact(entry,ref)||db.intentionallyCollected(entry))throw new IOException("Missing pack generation");
            Path file=root.resolve("media").resolve(entry.generation+".bin");
            if(!Files.isRegularFile(file,LinkOption.NOFOLLOW_LINKS)||Files.size(file)!=ref.size)throw new IOException("Pack file changed");
            GenerationLease lease=GenerationLease.acquire(root,entry.generation,true);
            FileChannel channel;
            try{channel=FileChannel.open(file,StandardOpenOption.READ,LinkOption.NOFOLLOW_LINKS);}catch(IOException|RuntimeException failure){lease.close();throw failure;}
            return new CbrPackLease(channel,lease,source,indexSha,ref.size,()->!cancelled.getAsBoolean()&&current.getAsBoolean());
        });
    }
    private static InputStream boundedRange(InputStream in,long length,GenerationLease lease){
                return new FilterInputStream(in){long remaining=length;boolean closed;
                    @Override public synchronized void close()throws IOException{if(closed)return;closed=true;try{super.close();}finally{if(lease!=null)lease.close();}}
                    @Override public int read()throws IOException{if(remaining==0)return -1;int v=super.read();if(v<0)throw new EOFException();remaining--;return v;}
                    @Override public int read(byte[] out,int off,int len)throws IOException{if(len==0)return 0;if(remaining==0)return -1;int n=super.read(out,off,(int)Math.min(remaining,len));if(n<0)throw new EOFException();remaining-=n;return n;}
                };
    }
    private static void verifyChannel(FileChannel ch,Ref ref)throws IOException,java.security.NoSuchAlgorithmException{
                MessageDigest md=MessageDigest.getInstance("SHA-256");java.nio.ByteBuffer b=java.nio.ByteBuffer.allocate(MediaLab.BUFFER);
                while(ch.read(b)!=-1){b.flip();md.update(b);b.clear();}
                StringBuilder sha=new StringBuilder();for(byte v:md.digest())sha.append(String.format(Locale.ROOT,"%02x",v&255));
                if(!ref.sha.equals(sha.toString())||ch.size()!=ref.size)throw new IOException("Hash changed");
    }
    @Override public InputStream range(Ref ref,long start,long length)throws IOException{
        supported(ref);if(start<0||length<1||length>MAX_RANGE||start>ref.size-length)throw new IOException("Range bounds");
        // Verified immutable generation under the same lock. No GC/deletion exists, so opened fd stays valid.
        return MediaLab.locked(root,()->{
            MediaLab.Entry e=db.entry(ref.id);if(!exact(e,ref)||db.intentionallyCollected(e))throw new IOException("No exact readable media");
            Path p=root.resolve("media").resolve(e.generation+".bin");
            if(!Files.isRegularFile(p,LinkOption.NOFOLLOW_LINKS)||Files.size(p)!=ref.size)throw new IOException("Missing file");
            GenerationLease lease=leaseProtection?GenerationLease.acquire(root,e.generation,true):null;
            FileChannel ch;try{ch=FileChannel.open(p,StandardOpenOption.READ,LinkOption.NOFOLLOW_LINKS);}catch(Exception failure){if(lease!=null)lease.close();throw failure;}
            try{
                verifyChannel(ch,ref);
                ch.position(start);InputStream in=Channels.newInputStream(ch);
                return boundedRange(in,length,lease);
            }catch(Exception failure){try{ch.close();}finally{if(lease!=null)lease.close();}throw new IOException("Range unavailable",failure);}
        });
    }
}
