package org.brick.bookhaven.r13;

import java.io.*;
import java.nio.channels.FileChannel;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.BooleanSupplier;
import lab.bookhaven.MediaLab;
import lab.bookhaven.logical.CbrPack;
import lab.bookhaven.logical.CbrPackPreparer;
import lab.bookhaven.logical.ProductCatalogMutations;
import lab.bookhaven.logical.ProductSourceProof;
import lab.bookhaven.logical.ProductOriginalPolicy;
import static lab.bookhaven.logical.LogicalRepository.*;

/** One-use native file receipts shared by SAF/Drive and the authoritative catalog queue.
 * Only native acquisition code may issue; renderer sees UUID, origin, generation, never path.
 * The vault independently rechecks exact length, digest and full profile before committing. */
final class ProductNativeAdmission implements ProductCatalogMutations.NativeAdmission,AutoCloseable {
    private static final long TTL=120_000_000_000L;
    private final Map<UUID,Receipt> entries=new ConcurrentHashMap<>();
    private final BooleanSupplier document;private final CbrPackPreparer cbr;
    private final ExecutorService cleanup=Executors.newSingleThreadExecutor();
    private volatile boolean closed;
    ProductNativeAdmission(BooleanSupplier document,CbrPackPreparer cbr){this.document=Objects.requireNonNull(document);this.cbr=Objects.requireNonNull(cbr);}
    private static final class Receipt {
        final UUID id=UUID.randomUUID(),operation=UUID.randomUUID();
        final String origin;final long generation,issued=System.nanoTime();final Book book;final BooleanSupplier current;
        final Map<UUID,File> files;final CbrPackPreparer.Prepared pack;
        Receipt(String origin,long generation,Book book,BooleanSupplier current,Map<UUID,File> files,CbrPackPreparer.Prepared pack){this.origin=origin;this.generation=generation;this.book=book;this.current=current;this.files=files;this.pack=pack;}
        boolean live(){return System.nanoTime()-issued<TTL&&current.getAsBoolean();}
        void discard(){for(File file:files.values())file.delete();if(pack!=null)try{ProductCbrPreparer.deleteStage(pack.file.getParent(),null);}catch(IOException ignored){}}
    }
    private boolean live(){return !closed&&document.getAsBoolean();}
    private static boolean origin(String s){return "saf".equals(s)||"drive".equals(s);}
    private static void requireSource(String origin,long generation,File nativeOwned,long expected,BooleanSupplier guard)throws IOException{
        if(!origin(origin)||generation<1||!guard.getAsBoolean()||expected<=0||nativeOwned.length()!=expected)throw new IOException("Receipt admission denied");
    }
    UUID issue(String origin,long generation,File nativeOwned,String title,String format,long expected,List<String> aliases,List<String> collections,String metadata,BooleanSupplier acquisition)throws Exception{
        Objects.requireNonNull(nativeOwned);Objects.requireNonNull(acquisition);BooleanSupplier guard=()->live()&&acquisition.getAsBoolean();requireSource(origin,generation,nativeOwned,expected,guard);
        if(!Arrays.asList("pdf","txt","cbz","epub","cbr").contains(format))throw new IOException("Native format admission not available");
        ProductSourceProof proof=ProductSourceProof.read(nativeOwned,expected,guard);
        Receipt receipt=prepareReceipt(origin,generation,nativeOwned,title,format,aliases,collections,metadata,guard,proof);boolean retained=false;
        try{synchronized(this){if(!guard.getAsBoolean()||entries.size()>=16)throw new IOException("Native receipt limit");entries.put(receipt.id,receipt);retained=true;}return receipt.id;}
        finally{if(!retained)receipt.discard();}
    }
    private Receipt prepareReceipt(String origin,long generation,File file,String title,String format,List<String> aliases,List<String> collections,String metadata,BooleanSupplier guard,ProductSourceProof proof)throws Exception{
        Ref source=new Ref(UUID.randomUUID(),proof.rawSha,format,proof.size);Map<String,Ref> refs=new LinkedHashMap<>();refs.put("source",source);Map<UUID,File> files=new LinkedHashMap<>();files.put(source.id,file);
        org.json.JSONObject record=new org.json.JSONObject(metadata).put("contentHash",proof.fingerprint);CbrPackPreparer.Prepared prepared=null;
        try{
            if("cbr".equals(format)){try(FileInputStream input=new FileInputStream(file)){prepared=cbr.prepare(input,new CbrPack.Source(proof.rawSha,proof.size),()->!guard.getAsBoolean());}Ref pack=packRef(source,prepared,record);refs.put("comicPages",pack);files.put(pack.id,prepared.file.toFile());ProductCbrMetadata display=ProductCbrMetadata.apply(origin,title,collections,record,prepared);title=display.title;collections=display.collections;}
            if(!guard.getAsBoolean())throw new IOException("Native receipt revoked");
            Book book=new Book(UUID.randomUUID(),UUID.randomUUID(),title,format,aliases,collections,0,"{}",record.toString(),refs);return new Receipt(origin,generation,book,guard,files,prepared);
        }catch(Exception failure){if(prepared!=null)try{ProductCbrPreparer.deleteStage(prepared.file.getParent(),null);}catch(IOException ignored){}throw failure;}
    }
    private static Ref packRef(Ref source,CbrPackPreparer.Prepared prepared,org.json.JSONObject record)throws Exception{
        if(!source.sha.equals(prepared.built.index.source.sha)||source.size!=prepared.built.index.source.size)throw new IOException("CBR prepared metadata source binding");
        record.put("cbrIndexSha",prepared.built.index.digest).put("cbrPageCount",prepared.built.index.pages.size());Ref prototype=new Ref(UUID.randomUUID(),prepared.built.packSha,CbrPack.KIND,prepared.built.index.packSize);return new Ref(cbrPackIdentity(source,prototype),prototype.sha,prototype.kind,prototype.size);
    }
    @Override public ProductCatalogMutations.ClaimedOriginal claim(String origin,UUID id,long generation)throws IOException{
        Receipt receipt=entries.get(id);if(receipt==null||!receipt.origin.equals(origin)||receipt.generation!=generation||!receipt.live()||!entries.remove(id,receipt))throw new IOException("Native receipt denied");if(receipt.pack!=null)return new ClaimedCbr(receipt);return "epub".equals(receipt.book.format)?new ClaimedEpub(receipt):new Claimed(receipt);
    }
    private static class Claimed implements ProductCatalogMutations.ClaimedOriginal {
        final Receipt receipt;private final Set<UUID> consumed=new HashSet<>();private final Map<UUID,InputStream> opened=new HashMap<>();volatile boolean closed;
        Claimed(Receipt receipt){this.receipt=receipt;}
        public Book book(){return receipt.book;}public UUID operation(){return receipt.operation;}
        public synchronized MediaLab.Source consume(UUID media)throws IOException{
            if(closed||!receipt.live()||!receipt.files.containsKey(media)||!consumed.add(media))throw new IOException("Native media receipt denied");return ()->open(media);
        }
        private long size(UUID media)throws IOException{for(Ref ref:receipt.book.refs.values())if(ref.id.equals(media))return ref.size;throw new IOException("Media owner");}
        private synchronized InputStream open(UUID media)throws IOException{
            if(closed||opened.containsKey(media)||!consumed.contains(media)||!receipt.live())throw new IOException("Native receipt replayed");FileInputStream raw=new FileInputStream(receipt.files.get(media));if(raw.getChannel().size()!=size(media)){raw.close();throw new IOException("Source size changed");}
            InputStream stream=RevocableDriveStream.wrap(raw,()->!closed&&receipt.live(),()->{});opened.put(media,stream);return stream;
        }
        synchronized boolean consumedRaw(UUID id){return !closed&&receipt.live()&&consumed.contains(id)&&opened.containsKey(id);}
        public synchronized void close(){if(closed)return;closed=true;try{for(InputStream stream:opened.values())try{stream.close();}catch(IOException ignored){}}finally{receipt.discard();}}
    }
    private static final class ClaimedEpub extends Claimed implements ProductCatalogMutations.ClaimedEpub {
        private boolean attempted;
        ClaimedEpub(Receipt receipt){super(receipt);}
        private File boundRaw(Book owner,UUID restoration,String sha,long size)throws IOException{
            Ref raw=receipt.book.refs.get("source");
            if(!receipt.operation.equals(restoration)||!receipt.book.id.equals(owner.id)||!receipt.book.incarnation.equals(owner.incarnation)||!raw.sha.equals(sha)||raw.size!=size||!consumedRaw(raw.id))throw new IOException("Embedded EPUB raw admission");
            if(owner.representation!=Representation.LEGACY_DERIVED_V2||!"epub".equals(owner.format)||owner.refs.size()!=1)throw new IOException("Embedded EPUB derived owner");
            return receipt.files.get(raw.id);
        }
        private void verifyRaw(File file,String sha,long size)throws IOException{
            ProductSourceProof proof=ProductSourceProof.read(file,size,()->!closed&&receipt.live());
            if(!sha.equals(proof.rawSha)||!receipt.live())throw new IOException("Embedded EPUB raw changed");
        }
        public synchronized ProductCatalogMutations.ClaimedEmbeddedCover extractEmbeddedCover(long revision,Book owner,UUID restoration,String rawSha,long rawSize)throws IOException{
            if(attempted||revision<0)throw new IOException("Embedded EPUB replay");attempted=true;
            File selected=boundRaw(owner,restoration,rawSha,rawSize);verifyRaw(selected,rawSha,rawSize);
            ProductOriginalPolicy.EpubCover image=ProductOriginalPolicy.embeddedEpubCover(selected.toPath(),()->closed||!receipt.live());
            if(image==null){verifyRaw(selected,rawSha,rawSize);return null;}
            return normalizeCover(revision,owner,restoration,rawSha,rawSize,selected,image);
        }
        private ProductCatalogMutations.ClaimedEmbeddedCover normalizeCover(long revision,Book owner,UUID restoration,String sha,long size,File selected,ProductOriginalPolicy.EpubCover image)throws IOException{
            File rawImage=File.createTempFile("bookhaven-epub-cover-",".img",selected.getParentFile()),normalized=null;boolean retained=false;
            try{
                normalized=File.createTempFile("bookhaven-epub-cover-",".jpg",selected.getParentFile());
                try(FileOutputStream out=new FileOutputStream(rawImage)){out.write(image.bytes);}
                String color=ProductCoverNormalizer.normalize(rawImage,normalized);verifyRaw(selected,sha,size);
                ProductSourceProof proof=ProductSourceProof.read(normalized,normalized.length(),()->!closed&&receipt.live());
                EmbeddedCover cover=new EmbeddedCover(this,revision,owner,restoration,sha,size,image.sha,normalized,new Ref(UUID.randomUUID(),proof.rawSha,"image/jpeg",proof.size),color,(b,op,h,n)->verifyRaw(boundRaw(b,op,h,n),h,n));retained=true;return cover;
            }finally{rawImage.delete();if(!retained&&normalized!=null)normalized.delete();}
        }
    }
    private interface EmbeddedBinding {void verify(Book owner,UUID operation,String rawSha,long rawSize)throws IOException;}
    private static final class EmbeddedCover implements ProductCatalogMutations.ClaimedEmbeddedCover {
        private final Claimed admission;private final EmbeddedBinding binding;private final long revision,rawSize;private final Book owner;private final UUID restoration,operation=UUID.randomUUID();private final String rawSha,imageSha,color;private final File file;private final Ref ref;
        private boolean consumed,opened;private volatile boolean released;private InputStream stream;
        EmbeddedCover(Claimed admission,long revision,Book owner,UUID restoration,String rawSha,long rawSize,String imageSha,File file,Ref ref,String color,EmbeddedBinding binding){this.admission=admission;this.binding=binding;this.revision=revision;this.owner=owner;this.restoration=restoration;this.rawSha=rawSha;this.rawSize=rawSize;this.imageSha=imageSha;this.file=file;this.ref=ref;this.color=color;}
        public Ref ref(){return ref;}public String color(){return color;}public UUID operation(){return operation;}public String imageSha(){return imageSha;}
        private boolean live(){return !released&&!admission.closed&&admission.receipt.live();}
        public void verifyBinding(long revision,Book owner,UUID restoration,String rawSha,long rawSize)throws IOException{
            if(!live()||this.revision!=revision||!this.owner.id.equals(owner.id)||!this.owner.incarnation.equals(owner.incarnation)||!this.owner.refs.equals(owner.refs)||!this.restoration.equals(restoration)||!this.rawSha.equals(rawSha)||this.rawSize!=rawSize)throw new IOException("Embedded EPUB cover binding");
            binding.verify(owner,restoration,rawSha,rawSize);
        }
        public synchronized MediaLab.Source consume()throws IOException{if(!live()||consumed)throw new IOException("Embedded cover replay");consumed=true;return this::open;}
        private synchronized InputStream open()throws IOException{
            if(!live()||!consumed||opened)throw new IOException("Embedded cover replay");opened=true;
            FileInputStream raw=new FileInputStream(file);if(raw.getChannel().size()!=ref.size){raw.close();throw new IOException("Embedded cover changed");}
            stream=RevocableDriveStream.wrap(raw,this::live,()->{});return stream;
        }
        public synchronized void close()throws IOException{if(released)return;released=true;try{if(stream!=null)stream.close();}finally{file.delete();}}
    }
    static boolean cbrCoverEligible(CbrPack.Page page){return page!=null&&page.size<=5*1024*1024&&(long)page.width*page.height<=25_000_000L;}
    private static final class ClaimedCbr extends Claimed implements ProductCatalogMutations.ClaimedCbr {
        private boolean coverAttempted;
        ClaimedCbr(Receipt receipt){super(receipt);}
        @Override public synchronized ProductCatalogMutations.ClaimedEmbeddedCover extractOriginalCbrCover(long revision,Book owner,UUID operation)throws IOException{
            if(coverAttempted||revision<0)throw new IOException("CBR cover replay");coverAttempted=true;
            Ref raw=owner.refs.get("source");CbrPack.Index expected=boundCbrCover(owner,operation,raw.sha,raw.size);
            // Trusted preparer index checked before opening any first-page payload.
            if(!cbrCoverEligible(expected.pages.get(0)))return null;
            return normalizeCbrCover(revision,owner,operation,raw,expected);
        }
        private CbrPack.Index boundCbrCover(Book owner,UUID operation,String rawSha,long size)throws IOException{
            Ref raw=owner.refs.get("source"),pack=owner.refs.get("comicPages");
            verifyCbrCoverOwner(owner,operation,raw,pack,rawSha,size);
            CbrPack.Built built=receipt.pack.built;CbrPack.Index index=built.index;
            if(!built.packSha.equals(pack.sha)||index.packSize!=pack.size||!index.source.sha.equals(raw.sha)||index.source.size!=size||index.pages.isEmpty())
                throw new IOException("Original CBR cover pack binding");
            try{
                org.json.JSONObject metadata=new org.json.JSONObject(owner.legacyMetadata);
                if(!index.digest.equals(metadata.getString("cbrIndexSha"))||index.pages.size()!=metadata.getInt("cbrPageCount"))throw new IOException("Original CBR cover index binding");
            }catch(org.json.JSONException e){throw new IOException("Original CBR cover metadata",e);}
            return index;
        }
        private void verifyCbrCoverOwner(Book owner,UUID operation,Ref raw,Ref pack,String rawSha,long size)throws IOException{
            if(!"cbr".equals(owner.format)||owner.representation!=Representation.ORIGINAL||owner.refs.size()!=2||raw==null||pack==null||!receipt.operation.equals(operation)
                ||!receipt.book.id.equals(owner.id)||!receipt.book.incarnation.equals(owner.incarnation)||!receipt.book.refs.equals(owner.refs))
                throw new IOException("Original CBR cover owner");
            if(!raw.sha.equals(rawSha)||raw.size!=size||!consumedRaw(raw.id)||!consumedRaw(pack.id))throw new IOException("Original CBR cover admission not consumed");
        }
        private ProductCatalogMutations.ClaimedEmbeddedCover normalizeCbrCover(long revision,Book owner,UUID operation,Ref raw,CbrPack.Index expected)throws IOException{
            File directory=receipt.pack.file.getParent().toFile(),first=File.createTempFile("cbr-front-",".img",directory),normalized=null;boolean retained=false;
            try{
                copyVerifiedFirst(owner,expected,first);
                normalized=File.createTempFile("cbr-front-",".jpg",directory);String color=ProductCoverNormalizer.normalize(first,normalized);
                boundCbrCover(owner,operation,raw.sha,raw.size);ProductSourceProof proof=ProductSourceProof.read(normalized,normalized.length(),()->!closed&&receipt.live());
                EmbeddedCover cover=new EmbeddedCover(this,revision,owner,operation,raw.sha,raw.size,expected.pages.get(0).sha,normalized,new Ref(UUID.randomUUID(),proof.rawSha,"image/jpeg",proof.size),color,this::boundCbrCover);
                retained=true;return cover;
            }finally{first.delete();if(!retained&&normalized!=null)normalized.delete();}
        }
        private void copyVerifiedFirst(Book owner,CbrPack.Index expected,File output)throws IOException{
            Ref raw=owner.refs.get("source"),pack=owner.refs.get("comicPages");
            try(FileChannel file=FileChannel.open(receipt.pack.file,StandardOpenOption.READ,LinkOption.NOFOLLOW_LINKS);FileOutputStream out=new FileOutputStream(output)){
                CbrPack.Index actual=CbrPack.readIndex(file,new CbrPack.Source(raw.sha,raw.size),expected.digest,pack.size);
                if(!cbrCoverEligible(actual.pages.get(0))||actual.pages.size()!=expected.pages.size()||!actual.pages.get(0).sha.equals(expected.pages.get(0).sha)||!receipt.live())
                    throw new IOException("Original CBR cover first-page proof");
                CbrPack.copyPage(file,actual,0,out);
            }
            if(!receipt.live()||output.length()!=expected.pages.get(0).size)throw new IOException("Original CBR cover source changed");
        }
        @Override public CbrPack.Index proveDerivedPack(Book admitted)throws IOException{
            Ref raw=admitted.refs.get("source"),pack=admitted.refs.get("comicPages");
            if(closed||!consumedRaw(raw.id)||!admitted.id.equals(receipt.book.id)||!admitted.incarnation.equals(receipt.book.incarnation)||!admitted.refs.equals(receipt.book.refs))
                throw new IOException("Derived CBR receipt owner");
            try{
                org.json.JSONObject metadata=new org.json.JSONObject(admitted.legacyMetadata);
                try(InputStream stream=consume(pack.id).open()){
                    CbrPack.Index index=CbrPack.verifyPrepared(stream,receipt.pack.built,new CbrPack.Source(raw.sha,raw.size),pack.sha,metadata.getString("cbrIndexSha"),pack.size,()->!closed&&receipt.live());
                    if(index.pages.size()!=metadata.getInt("cbrPageCount")||!receipt.live())throw new IOException("Derived CBR page count/receipt");
                    return index;
                }
            }catch(org.json.JSONException e){throw new IOException("Derived CBR receipt metadata",e);}
        }
        public void verifyPack(Book pending)throws IOException{
            if(closed||!receipt.live()||!pending.id.equals(receipt.book.id)||!pending.incarnation.equals(receipt.book.incarnation)||!pending.refs.equals(receipt.book.refs))throw new IOException("Pack receipt owner");
            Ref source=pending.refs.get("source"),pack=pending.refs.get("comicPages");CbrPack.Built result=CbrPack.recover(receipt.pack.file,new CbrPack.Source(source.sha,source.size),pack.sha,receipt.pack.built.index.digest);
            if(result.index.packSize!=pack.size||result.index.pages.size()!=receipt.pack.built.index.pages.size()||!receipt.live())throw new IOException("Pack receipt changed");
        }
    }
    private void laterDiscard(List<Receipt> discarded){if(!discarded.isEmpty())cleanup.execute(()->{for(Receipt receipt:discarded)receipt.discard();});}
    synchronized void discardOrigin(String origin){List<Receipt> discarded=new ArrayList<>();for(Receipt r:entries.values())if(r.origin.equals(origin)&&entries.remove(r.id,r))discarded.add(r);laterDiscard(discarded);}
    synchronized void discard(UUID id){Receipt r=entries.remove(id);if(r!=null)laterDiscard(Collections.singletonList(r));}
    @Override public synchronized void close(){if(closed)return;closed=true;List<Receipt> discarded=new ArrayList<>(entries.values());entries.clear();laterDiscard(discarded);cleanup.shutdown();}
}
