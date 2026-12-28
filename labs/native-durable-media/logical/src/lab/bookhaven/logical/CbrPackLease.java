package lab.bookhaven.logical;
import java.io.*;
import java.nio.channels.FileChannel;
import java.util.function.BooleanSupplier;

/** Native-only immutable generation. No pathname exposed to renderer. */
final class CbrPackLease implements AutoCloseable {
    final CbrPack.Index index;
    private final FileChannel channel;private final AutoCloseable lease;
    private final BooleanSupplier current;private boolean closed;
    CbrPackLease(FileChannel channel,AutoCloseable lease,CbrPack.Source source,String digest,long size,BooleanSupplier current)throws IOException{
        this.channel=channel;this.lease=lease;this.current=current;
        try{check();index=CbrPack.readIndex(channel,source,digest,size);}
        catch(IOException|RuntimeException failure){try{close();}catch(IOException ignored){}throw failure;}
    }
    private void check()throws IOException{if(closed||!current.getAsBoolean())throw new IOException("Pack owner revoked");}
    synchronized void copyPage(int ordinal,OutputStream withheld)throws IOException{
        check();CbrPack.copyPage(channel,index,ordinal,new FilterOutputStream(withheld){
            @Override public void write(byte[] b,int start,int count)throws IOException{check();out.write(b,start,count);}
            @Override public void write(int b)throws IOException{check();out.write(b);}
        });check();
    }
    public synchronized void close()throws IOException{
        if(closed)return;closed=true;try{channel.close();}finally{try{lease.close();}catch(Exception e){throw new IOException("Generation lease close",e);}}
    }
}
