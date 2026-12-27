package org.brick.bookhaven.r13;

import java.io.FilterInputStream;
import java.io.InputStream;
import java.io.IOException;

/** Bounded response stream; release the lease on exhaustion, never probe a closed delegate. */
final class BoundedRangeInput extends FilterInputStream {
    private long remaining;
    private final Runnable release;
    BoundedRangeInput(InputStream in,long length,Runnable release){super(in);if(length<=0)throw new IllegalArgumentException("Range length");this.remaining=length;this.release=release;}
    private void consumed(long n){remaining-=n;if(remaining==0)close();}
    @Override public int available()throws IOException{return remaining==0?0:(int)Math.min(remaining,super.available());}
    @Override public int read()throws IOException{try{if(remaining==0)return -1;int n=super.read();if(n<0)close();else consumed(1);return n;}catch(IOException failure){close();throw failure;}}
    @Override public int read(byte[] b,int off,int len)throws IOException{try{if(len==0)return 0;if(remaining==0)return -1;int n=super.read(b,off,(int)Math.min(len,remaining));if(n<0)close();else consumed(n);return n;}catch(IOException failure){close();throw failure;}}
    @Override public long skip(long n)throws IOException{try{if(remaining==0)return 0;long skipped=super.skip(Math.min(n,remaining));consumed(skipped);return skipped;}catch(IOException failure){close();throw failure;}}
    private boolean released;
    @Override public void close(){remaining=0;if(!released){released=true;release.run();}}
}
