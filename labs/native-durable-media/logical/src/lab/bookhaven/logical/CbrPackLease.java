package lab.bookhaven.logical;
import java.io.*;
import java.nio.channels.FileChannel;
import java.util.function.BooleanSupplier;

/** Native-only immutable generation. No pathname exposed to renderer. */
final class CbrPackLease implements CbrPageSession.Backing {
    final CbrPack.Index index;
    private final FileChannel channel;private final AutoCloseable lease;
    private final BooleanSupplier current;private boolean closed;private int verifiedOrdinal=-1;private InputStream window;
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
    @Override public synchronized InputStream window(int ordinal,int offset,int count)throws IOException{
        check();if(window!=null||ordinal<0||ordinal>=index.pages.size())throw new IOException("Pack window busy");
        CbrPack.Page page=index.pages.get(ordinal);
        if(offset<0||count<1||count>CbrPageSession.MAX_WINDOW||offset>page.size-count)throw new IOException("Pack window bounds");
        if(verifiedOrdinal!=ordinal){
            OutputStream discard=new OutputStream(){@Override public void write(int n){}@Override public void write(byte[] b,int start,int length){}};
            copyPage(ordinal,discard);verifiedOrdinal=ordinal;
        }
        window=new InputStream(){int remaining=count;long position=page.offset+offset;boolean ended;
            @Override public int read()throws IOException{byte[] b=new byte[1];return read(b,0,1)<0?-1:b[0]&255;}
            @Override public int read(byte[] b,int off,int len)throws IOException{
                synchronized(CbrPackLease.this){
                    if(len==0)return 0;if(remaining==0)return -1;check();if(ended)throw new IOException("Pack window closed");
                    int n=channel.read(java.nio.ByteBuffer.wrap(b,off,Math.min(len,remaining)),position);
                    if(n<=0){close();throw new EOFException("Pack window truncated");}position+=n;remaining-=n;if(remaining==0)close();return n;
                }
            }
            @Override public void close(){synchronized(CbrPackLease.this){ended=true;if(window==this)window=null;}}
        };return window;
    }
    public synchronized void close()throws IOException{
        if(closed)return;closed=true;try{if(window!=null)window.close();channel.close();}finally{try{lease.close();}catch(Exception e){throw new IOException("Generation lease close",e);}}
    }
}
