package lab.bookhaven.logical;
import java.io.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
/** Real session + exact header codec. No network, mock bytes only. */
public final class TranscriptAuditGrantTest {
    private interface Action{void run()throws Exception;}
    private static void deny(Action action)throws Exception{try{action.run();throw new AssertionError("Expected denial");}catch(IOException expected){}}
    private static Map<String,String> headers(String...pairs){Map<String,String> h=new LinkedHashMap<>();for(int i=0;i<pairs.length;i+=2)h.put(pairs[i],pairs[i+1]);return h;}
    private static InputStream request(SourceRangeSession s,SourceRangeSession.Owner owner,UUID grant,Map<String,String> h)throws IOException{
        TranscriptRangeHeader r=TranscriptRangeHeader.parse(TranscriptRangeHeader.select(h),16,VerifiedRangeReader.MAX_RANGE);
        return s.consume(owner,grant,r.start,r.count);
    }
    public static void main(String[] args)throws Exception{
        SourceRangeSession.Owner owner=new SourceRangeSession.Owner(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),5);
        AtomicInteger reads=new AtomicInteger();
        SourceRangeSession.WindowReader reader=new SourceRangeSession.WindowReader(){
            public long size(){return 16;}
            public InputStream range(long offset,int count){reads.incrementAndGet();return new ByteArrayInputStream(new byte[count]);}
            public void close(){}
        };
        try(SourceRangeSession s=new SourceRangeSession(owner,reader,o->true,()->0L,null)){
            UUID first=s.issue(owner,0,8).token;
            // Reproduce prior broken test ordering: header rejection does not consume ticket.
            deny(()->request(s,owner,first,headers("Range","bytes=0-7")));
            deny(()->s.issue(owner,0,8));
            // All these header denials precede consume; no native range/read.
            deny(()->request(s,owner,first,headers("Range","bytes=0-7","X-BookHaven-Range","bytes=0-7")));
            deny(()->request(s,owner,first,headers("X-BookHaven-Range","bytes=0-7,9-10")));
            deny(()->request(s,owner,first,headers()));
            deny(()->request(s,owner,first,headers("X-BookHaven-Range","bytes=0-7","x-bookhaven-range","bytes=0-7")));
            if(reads.get()!=0)throw new AssertionError("Negative accepted native range");
            // This valid-syntax but wrong window intentionally consumes the same grant.
            deny(()->request(s,owner,first,headers("X-BookHaven-Range","bytes=1-8")));
            if(reads.get()!=0)throw new AssertionError("Wrong window read");
            UUID next=s.issue(owner,0,8).token;
            try(InputStream body=request(s,owner,next,headers("X-BookHaven-Range","bytes=0-7"))){if(body.read(new byte[8])!=8)throw new AssertionError("Positive body");}
            deny(()->request(s,owner,next,headers("X-BookHaven-Range","bytes=0-7")));
            if(reads.get()!=1)throw new AssertionError("Exactly one positive native range");
        }
        System.out.println("PASS actual SourceRangeSession + TranscriptRangeHeader: prior duplicate issue denied, same pending header negatives, mismatched consume, fresh positive, replay");
    }
}
