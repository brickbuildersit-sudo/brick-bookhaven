package org.brick.bookhaven.r13;

import java.io.*;
import java.util.Objects;
import java.util.function.BooleanSupplier;
import java.util.function.IntSupplier;
import java.util.function.LongSupplier;

/** Native one-use temporary-file grant bound to the issuing generation and deadline. */
final class DriveReadGrant {
    final File file;
    final long size;
    final int generation;
    private final long issued, ttl;
    private final LongSupplier clock;
    DriveReadGrant(File file,int generation,long ttlMillis){this(file,generation,ttlMillis,System::nanoTime);}
    DriveReadGrant(File file,int generation,long ttlMillis,LongSupplier clock){
        this.file=Objects.requireNonNull(file);this.size=file.length();this.generation=generation;this.clock=Objects.requireNonNull(clock);
        if(ttlMillis!=30000&&ttlMillis!=120000)throw new IllegalArgumentException("Drive grant TTL");
        issued=clock.getAsLong();ttl=ttlMillis*1000000L;
    }
    boolean current(IntSupplier now,BooleanSupplier destroyed){
        return !destroyed.getAsBoolean()&&now.getAsInt()==generation&&clock.getAsLong()-issued<ttl;
    }
    void discard(){file.delete();}
    InputStream open(IntSupplier now,BooleanSupplier destroyed)throws IOException{
        BooleanSupplier valid=()->current(now,destroyed);
        if(size<=0||!valid.getAsBoolean()){discard();throw new IOException("SESSION_CHANGED");}
        try{
            FileInputStream fd=new FileInputStream(file);
            try{if(fd.getChannel().size()!=size)throw new IOException("SOURCE_SIZE_CHANGED");}
            catch(IOException|RuntimeException failure){fd.close();throw failure;}
            InputStream body=RevocableDriveStream.wrap(fd,valid,this::discard);
            if(!valid.getAsBoolean()){body.close();throw new IOException("SESSION_CHANGED");}
            return body;
        }catch(IOException|RuntimeException failure){discard();throw failure;}
    }
}

/** Check before I/O and before releasing any bytes, even when revoked during a read.
 * A private bounded scratch buffer prevents partial delivery to the caller on denial.
 * Authorization linearizes at the final check immediately before copy/return.
 * An idle revoked descriptor closes on the next observation or explicit close, not
 * synchronously in the UI logout callback. The existing deadline unlinks its path. */
final class RevocableDriveStream extends InputStream {
    private final InputStream source;
    private final BooleanSupplier current;
    private final Runnable cleanup;
    private final byte[] scratch=new byte[8192];
    private boolean closed,ended;
    static InputStream wrap(InputStream source,BooleanSupplier current,Runnable cleanup){
        return new RevocableDriveStream(source,current,cleanup);
    }
    private RevocableDriveStream(InputStream source,BooleanSupplier current,Runnable cleanup){
        this.source=Objects.requireNonNull(source);this.current=Objects.requireNonNull(current);this.cleanup=Objects.requireNonNull(cleanup);
    }
    private void check()throws IOException{
        if(closed||!current.getAsBoolean()){close();throw new IOException("SESSION_CHANGED");}
    }
    @Override public synchronized int read()throws IOException{
        if(ended)return -1;
        try{check();int value=source.read();check();if(value<0)end();return value;}
        catch(IOException failure){close();throw failure;}
    }
    @Override public synchronized int read(byte[] out,int off,int len)throws IOException{
        if(out==null)throw new NullPointerException();
        if(off<0||len<0||off>out.length-len)throw new IndexOutOfBoundsException();
        if(len==0)return 0;if(ended)return -1;
        try{
            check();int n=source.read(scratch,0,Math.min(len,scratch.length));check();
            if(n>0)System.arraycopy(scratch,0,out,off,n);else if(n<0)end();
            return n;
        }catch(IOException failure){close();throw failure;}
    }
    @Override public synchronized long skip(long count)throws IOException{
        if(count<=0||ended)return 0;
        try{check();long skipped=source.skip(count);check();return skipped;}catch(IOException failure){close();throw failure;}
    }
    @Override public synchronized int available()throws IOException{
        if(ended)return 0;try{check();int n=source.available();check();return n;}catch(IOException failure){close();throw failure;}
    }
    private void end()throws IOException{ended=true;close();}
    @Override public synchronized void close()throws IOException{
        if(closed)return;closed=true;try{source.close();}finally{cleanup.run();}
    }
}
