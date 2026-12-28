package org.brick.bookhaven.r13;

import java.io.InputStream;
import java.io.IOException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** WebView seeks a Range response itself. This virtual prefix contains no data. */
final class WebViewRangeInput extends InputStream {
    private static final Pattern RANGE=Pattern.compile("bytes ([0-9]+)-([0-9]+)/([0-9]+)");
    private final InputStream body;
    private final long size;
    private long prefix,remaining;
    private boolean closed;
    static WebViewRangeInput from(String header,InputStream body){
        Matcher m=RANGE.matcher(header);
        if(!m.matches())throw new IllegalArgumentException("Range response");
        long start=Long.parseLong(m.group(1)),end=Long.parseLong(m.group(2)),size=Long.parseLong(m.group(3));
        if(start<0||end<start||size<=end||size>Integer.MAX_VALUE)throw new IllegalArgumentException("Range bounds");
        return new WebViewRangeInput(body,start,end-start+1,size);
    }
    private WebViewRangeInput(InputStream body,long prefix,long length,long size){
        this.body=body;this.prefix=prefix;remaining=length;this.size=size;
    }
    @Override public synchronized int available()throws IOException{
        if(closed)return 0;
        // Before Chromium's seek, advertise the source's logical length, not the body.
        return prefix>0?(int)size:(int)Math.min(remaining,body.available());
    }
    @Override public synchronized long skip(long requested)throws IOException{
        if(closed||requested<=0)return 0;
        if(requested>prefix){close();throw new IOException("Range seek exceeds virtual prefix");}
        prefix-=requested;return requested;
    }
    private void readable()throws IOException{
        if(prefix!=0){close();throw new IOException("Range prefix is not readable");}
    }
    @Override public synchronized int read()throws IOException{
        if(closed)return -1;readable();
        try{int value=body.read();if(value<0)throw new IOException("Short range");consumed(1);return value;}
        catch(IOException failure){close();throw failure;}
    }
    @Override public synchronized int read(byte[] buffer,int off,int len)throws IOException{
        if(off<0||len<0||off>buffer.length-len)throw new IndexOutOfBoundsException();
        if(len==0)return 0;
        if(closed)return -1;readable();
        try{int n=body.read(buffer,off,(int)Math.min(len,remaining));if(n<0)throw new IOException("Short range");consumed(n);return n;}
        catch(IOException failure){close();throw failure;}
    }
    private void consumed(int count)throws IOException{remaining-=count;if(remaining==0)close();}
    @Override public synchronized void close()throws IOException{if(!closed){closed=true;body.close();}}
}
