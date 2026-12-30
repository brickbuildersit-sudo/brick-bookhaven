package lab.bookhaven.logical;

import java.io.*;
import java.nio.ByteBuffer;
import java.nio.channels.*;
import java.util.Objects;
import java.util.function.BooleanSupplier;

/** One verified immutable file generation, one active bounded range, no whole-file RAM copy. */
final class VerifiedRangeReader implements SourceRangeSession.WindowReader {
    static final int MAX_RANGE=4*1024*1024;
    final SourceProof proof;
    private final FileChannel file;
    private final AutoCloseable lease;
    private final BooleanSupplier revoked;
    private boolean closed,transferred;
    private Window active;
    VerifiedRangeReader(FileChannel file,AutoCloseable lease,String sha,long size,BooleanSupplier revoked)throws IOException{
        this(file,lease,sha,size,revoked,false);
    }
    static VerifiedRangeReader forDerived(FileChannel file,AutoCloseable lease,NativeBlobPort.DerivedReadPermit permit,BooleanSupplier revoked)throws IOException{
        return new VerifiedRangeReader(file,lease,permit.ref.sha,permit.ref.size,revoked,true);
    }
    private VerifiedRangeReader(FileChannel file,AutoCloseable lease,String sha,long size,BooleanSupplier revoked,boolean derived)throws IOException{
        this.file=Objects.requireNonNull(file);this.lease=Objects.requireNonNull(lease);this.revoked=Objects.requireNonNull(revoked);
        try{
            if(file.size()!=size||size<1)throw new IOException("Source size");
            file.position(0);InputStream input=Channels.newInputStream(file);
            proof=derived?SourceProof.readVerifiedDerived(input,size,revoked):SourceProof.read(input,SourceProof.SOURCE_LIMIT,revoked);
            if(!proof.rawSha.equals(sha)||proof.size!=size||file.size()!=size)throw new IOException("Source digest");
        }catch(IOException|RuntimeException failure){try{close();}catch(IOException ignored){}throw failure;}
    }
    private void check()throws IOException{if(closed||revoked.getAsBoolean())throw new IOException("Read owner revoked");}
    @Override public long size(){return proof.size;}
    @Override public synchronized InputStream range(long offset,int length)throws IOException{
        check();if(file.size()!=proof.size||transferred||active!=null||offset<0||length<1||length>MAX_RANGE||offset>proof.size-length)throw new IOException("Read range denied");
        active=new Window(offset,length);return active;
    }
    /** Transfer the same seekable selected descriptor to native ingestion, never JS.
     * Caller must have completed preview admission and reserved the exact destination.
     * The vault independently rechecks the raw SHA and size during ingestion. */
    synchronized void requireTransferable()throws IOException{
        check();if(transferred||active!=null||file.size()!=proof.size)throw new IOException("Source transfer denied");
    }
    synchronized InputStream transferForIngest()throws IOException{
        requireTransferable();
        transferred=true;file.position(0);
        return new InputStream(){
            private long remaining=proof.size;
            @Override public int read()throws IOException{byte[] one=new byte[1];return read(one,0,1)<0?-1:one[0]&255;}
            @Override public int read(byte[] bytes,int offset,int length)throws IOException{
                synchronized(VerifiedRangeReader.this){
                    if(length==0)return 0;check();if(remaining==0){if(file.size()!=proof.size)throw new EOFException("Source changed");return -1;}
                    int n=file.read(ByteBuffer.wrap(bytes,offset,(int)Math.min(length,remaining)));
                    if(n<=0)throw new EOFException("Source truncated");remaining-=n;return n;
                }
            }
            @Override public long skip(long n)throws IOException{if(n<=0)return 0;throw new IOException("Complete source required");}
            @Override public void close()throws IOException{VerifiedRangeReader.this.close();}
        };
    }
    @Override public synchronized void close()throws IOException{
        if(closed)return;closed=true;if(active!=null)active.close();
        try{file.close();}finally{try{lease.close();}catch(Exception failure){throw new IOException("Lease close failed",failure);}}
    }
    private final class Window extends InputStream {
        private long position;
        private int remaining;
        private boolean ended;
        Window(long offset,int length){position=offset;remaining=length;}
        private void checkWindow()throws IOException{check();if(ended||active!=this)throw new IOException("Range closed");}
        @Override public int read()throws IOException{byte[] one=new byte[1];return read(one,0,1)<0?-1:one[0]&255;}
        @Override public int read(byte[] bytes,int offset,int length)throws IOException{
            synchronized(VerifiedRangeReader.this){
                if(length==0)return 0;if(remaining==0)return -1;checkWindow();
                int count=file.read(ByteBuffer.wrap(bytes,offset,Math.min(remaining,length)),position);
                if(count<=0){close();throw new EOFException("Range truncated");}
                position+=count;remaining-=count;if(remaining==0)close();return count;
            }
        }
        @Override public long skip(long count)throws IOException{if(count<=0)return 0;throw new IOException("Complete range required");}
        @Override public void close(){synchronized(VerifiedRangeReader.this){if(ended)return;ended=true;if(active==this)active=null;}}
    }
}
