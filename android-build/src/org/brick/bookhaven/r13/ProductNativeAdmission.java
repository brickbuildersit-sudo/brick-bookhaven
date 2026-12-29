package org.brick.bookhaven.r13;

import java.io.*;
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
            if("cbr".equals(format)){try(FileInputStream input=new FileInputStream(file)){prepared=cbr.prepare(input,new CbrPack.Source(proof.rawSha,proof.size),()->!guard.getAsBoolean());}Ref pack=packRef(prepared,record);refs.put("comicPages",pack);files.put(pack.id,prepared.file.toFile());}
            if(!guard.getAsBoolean())throw new IOException("Native receipt revoked");
            Book book=new Book(UUID.randomUUID(),UUID.randomUUID(),title,format,aliases,collections,0,"{}",record.toString(),refs);return new Receipt(origin,generation,book,guard,files,prepared);
        }catch(Exception failure){if(prepared!=null)try{ProductCbrPreparer.deleteStage(prepared.file.getParent(),null);}catch(IOException ignored){}throw failure;}
    }
    private static Ref packRef(CbrPackPreparer.Prepared prepared,org.json.JSONObject record)throws Exception{
        record.put("cbrIndexSha",prepared.built.index.digest).put("cbrPageCount",prepared.built.index.pages.size());return new Ref(UUID.randomUUID(),prepared.built.packSha,CbrPack.KIND,prepared.built.index.packSize);
    }
    @Override public ProductCatalogMutations.ClaimedOriginal claim(String origin,UUID id,long generation)throws IOException{
        Receipt receipt=entries.get(id);if(receipt==null||!receipt.origin.equals(origin)||receipt.generation!=generation||!receipt.live()||!entries.remove(id,receipt))throw new IOException("Native receipt denied");return receipt.pack==null?new Claimed(receipt):new ClaimedCbr(receipt);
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
        public synchronized void close(){if(closed)return;closed=true;try{for(InputStream stream:opened.values())try{stream.close();}catch(IOException ignored){}}finally{receipt.discard();}}
    }
    private static final class ClaimedCbr extends Claimed implements ProductCatalogMutations.ClaimedCbr {
        ClaimedCbr(Receipt receipt){super(receipt);}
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
