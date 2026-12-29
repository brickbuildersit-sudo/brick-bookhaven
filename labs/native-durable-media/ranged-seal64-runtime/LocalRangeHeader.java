package org.brick.bookhaven.r13;

import java.io.IOException;
import java.util.Map;

/** Strict private synthetic endpoint request codec, not a generic HTTP handler. */
final class LocalRangeHeader {
    final long start;
    final int count;
    private LocalRangeHeader(long start, int count) { this.start=start;this.count=count; }
    static LocalRangeHeader parse(Map<String,String> headers,long sourceBytes,int window)throws IOException {
        String header=null;
        for(Map.Entry<String,String> h:headers.entrySet()) {
            // An intercepted WebView response is already offset by the lease. Its standard
            // HTTP Range processing could seek the returned stream a second time.
            if("Range".equalsIgnoreCase(h.getKey()))throw new IOException("Standard range denied");
            if("X-BookHaven-Range".equalsIgnoreCase(h.getKey())) {
                if(header!=null||h.getValue()==null)throw new IOException("Duplicate or missing range");
                header=h.getValue();
            }
        }
        if(header==null||!header.matches("bytes=[0-9]{1,9}-[0-9]{1,9}"))throw new IOException("Range syntax");
        String[] span=header.substring(6).split("-");
        long start=Long.parseLong(span[0]),end=Long.parseLong(span[1]),count=end-start+1;
        if(start<0||end>=sourceBytes||count<1||count>window)throw new IOException("Range bounds");
        return new LocalRangeHeader(start,(int)count);
    }
}
