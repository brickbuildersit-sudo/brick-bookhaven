package org.brick.bookhaven.r13;
import java.io.IOException;
import java.util.*;
public final class LocalRangeHeaderTest {
    static final long SIZE=67108864;
    static final int WINDOW=4194304;
    static Map<String,String> headers(String... fields){
        Map<String,String> m=new LinkedHashMap<>();
        for(int i=0;i<fields.length;i+=2)m.put(fields[i],fields[i+1]);
        return m;
    }
    static void yes(long start,int count,String... fields)throws Exception{
        LocalRangeHeader r=LocalRangeHeader.parse(headers(fields),SIZE,WINDOW);
        if(r.start!=start||r.count!=count)throw new AssertionError();
    }
    static void no(String... fields)throws Exception{
        try{LocalRangeHeader.parse(headers(fields),SIZE,WINDOW);}catch(IOException e){return;}
        throw new AssertionError("unexpected admission");
    }
    public static void main(String[] args)throws Exception{
        yes(0,32768,"X-BookHaven-Range","bytes=0-32767");
        yes(66846720,262144,"x-bookhaven-range","bytes=66846720-67108863");
        yes(0,4194304,"X-BookHaven-Range","bytes=0-4194303");
        yes(67108863,1,"X-BookHaven-Range","bytes=67108863-67108863");
        no("X-BookHaven-Range","bytes=0-4194304");
        no("X-BookHaven-Range","bytes=67108864-67108864");
        no("X-BookHaven-Range","bytes=0-1,3-4");
        no("Range","bytes=0-0");
        no("rAnGe","bytes=0-0","X-BookHaven-Range","bytes=0-0");
        no();no("X-BookHaven-Range","bytes=0-0,bytes=0-0");
        no("X-BookHaven-Range","bytes=0-0","x-bookhaven-range","bytes=1-1");
        no("X-BookHaven-Range","bytes=-1-1");no("X-BookHaven-Range","bytes=2-1");no("X-BookHaven-Range",null);
        no("X-BookHaven-Range","bytes=0-9999999999");no("X-BookHaven-Range","bytes=0-0 ");
        System.out.println("PASS 4 positive, 13 negative local range header cases");
    }
}
