package org.brick.bookhaven.r13;
import java.io.*;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import lab.bookhaven.MediaLab;
import lab.bookhaven.logical.ProductCatalogMutations;
import lab.bookhaven.logical.ProductSourceProof;
import static lab.bookhaven.logical.LogicalRepository.Ref;
/** One native, normalized, owner-scoped cover receipt. */
final class ProductCoverAdmission implements ProductCatalogMutations.NativeCoverAdmission,AutoCloseable {
    private final BooleanSupplier document;private volatile boolean closed;private Receipt pending;
    private static final class Receipt {
        final UUID id=UUID.randomUUID(),operation=UUID.randomUUID(),entry,incarnation;
        final long revision,generation,issued=System.nanoTime();final File file;final Ref ref;final String role,color;
        Receipt(long revision,UUID entry,UUID incarnation,String role,long generation,File file,Ref ref,String color){this.revision=revision;this.entry=entry;this.incarnation=incarnation;this.role=role;this.generation=generation;this.file=file;this.ref=ref;this.color=color;}
        boolean fresh(){return System.nanoTime()-issued<120_000_000_000L;}
        boolean matches(long rev,UUID e,UUID i,String r,UUID receipt,long g){return revision==rev&&entry.equals(e)&&incarnation.equals(i)&&role.equals(r)&&id.equals(receipt)&&generation==g;}
    }
    ProductCoverAdmission(BooleanSupplier document){this.document=document;}
    private boolean live(){return !closed&&document.getAsBoolean();}
    static boolean validRole(String role){return "coverFront".equals(role)||"coverBack".equals(role);}
    UUID issue(long rev,UUID entry,UUID incarnation,String role,long generation,File file,String color)throws IOException{
        long size=file.length();if(!live()||rev<0||generation<1||!validRole(role)||size<1||size>350*1024||!color.matches("#[0-9a-fA-F]{6}"))throw new IOException("Cover admission");
        ProductSourceProof proof=ProductSourceProof.read(file,size,this::live);
        Receipt receipt=new Receipt(rev,entry,incarnation,role,generation,file,new Ref(UUID.randomUUID(),proof.rawSha,"image/jpeg",size),color);
        synchronized(this){if(!live())throw new IOException("Cover revoked");discard();pending=receipt;}
        return receipt.id;
    }
    public synchronized ProductCatalogMutations.ClaimedCover claim(long rev,UUID entry,UUID incarnation,String role,UUID receipt,long generation)throws IOException{
        Receipt r=pending;if(!live()||r==null||!r.fresh()||!r.matches(rev,entry,incarnation,role,receipt,generation))throw new IOException("Cover receipt denied");pending=null;return new Claimed(r);
    }
    private final class Claimed implements ProductCatalogMutations.ClaimedCover {
        final Receipt receipt;boolean consumed,opened;volatile boolean released;InputStream stream;
        Claimed(Receipt receipt){this.receipt=receipt;}
        public Ref ref(){return receipt.ref;}public String color(){return receipt.color;}public UUID operation(){return receipt.operation;}
        private boolean valid(){return !released&&live()&&receipt.fresh();}
        public synchronized MediaLab.Source consume()throws IOException{if(!valid()||consumed)throw new IOException("Cover replay");consumed=true;return this::open;}
        private synchronized InputStream open()throws IOException{if(!valid()||!consumed||opened)throw new IOException("Cover replay");opened=true;FileInputStream raw=new FileInputStream(receipt.file);if(raw.getChannel().size()!=receipt.ref.size){raw.close();throw new IOException("Cover changed");}stream=RevocableDriveStream.wrap(raw,this::valid,()->{});return stream;}
        public synchronized void close()throws IOException{if(released)return;released=true;try{if(stream!=null)stream.close();}finally{receipt.file.delete();}}
    }
    private void discard(){if(pending!=null)pending.file.delete();pending=null;}
    public synchronized void close(){closed=true;discard();}
}
