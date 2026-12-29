package lab.bookhaven.transcript;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;

public final class StreamingPageValidatorTest {
    private static int checks;
    private static void check(boolean yes){if(!yes)throw new AssertionError("Check "+checks);checks++;}
    interface Attempt{void run()throws Exception;}
    private static void deny(Attempt bad)throws Exception{try{bad.run();}catch(IOException expected){checks++;return;}throw new AssertionError("Unexpected admission");}
    private static StreamingPageValidator.Result parse(String raw,int p)throws IOException{return StreamingPageValidator.validate(new ByteArrayInputStream(raw.getBytes(StandardCharsets.UTF_8)),p);}
    /** Input split at adversarial byte boundaries incl UTF-8 supplementary chars. */
    static final class Split extends FilterInputStream{
        final int max;int observed;
        Split(InputStream in,int max){super(in);this.max=max;}
        @Override public int read(byte[] bytes,int offset,int length)throws IOException{int n=super.read(bytes,offset,Math.min(length,max));observed=Math.max(observed,n);return n;}
    }
    public static void main(String[] args)throws Exception{
        Path root=Paths.get(args[0]);int[] pages={1,2,3,4};String[] names={"dense","many","spread","empty"};
        for(int i=0;i<pages.length;i++){
            Path path=root.resolve(names[i]+".json");
            try(Split s=new Split(Files.newInputStream(path),7)){
                StreamingPageValidator.Result r=StreamingPageValidator.validate(s,pages[i]);
                check(r.page==pages[i]&&s.observed<=7);
                if(i==0)check(r.blocks==101&&r.annotations==100&&r.length==500202&&r.maxRetainedChars==100000);
                if(i==1)check(r.blocks==500&&r.annotations==0);
                if(i==2)check(r.regions==2&&r.confidence==74&&"ocr".equals(r.extraction));
                if(i==3)check(r.blocks==0&&!r.narrable&&"empty".equals(r.extraction));
            }
        }
        String s=new String(Files.readAllBytes(root.resolve("spread.json")),StandardCharsets.UTF_8);
        deny(()->parse(s,2));
        deny(()->parse(s.replace("\"sourcePage\":3","\"sourcePage\":4"),3));
        deny(()->parse(s.replace("\"version\":1","\"version\":1,\"version\":1"),3));
        deny(()->parse(s.replace("\"version\":1","\"version\":1.0"),3));
        deny(()->parse(s.replace("\"version\":1","\"version\":01"),3));
        deny(()->parse(s.replace("\"ocrConfidence\":74","\"ocrConfidence\":101"),3));
        deny(()->parse(s.replace("\"ocrRegions\":2","\"ocrRegions\":0"),3));
        deny(()->parse(s.replace("\"offset\":0","\"offset\":1"),3));
        deny(()->parse(s.replace("\"p3-b0\"","\"p3-b1\""),3));
        deny(()->parse(s.replace("\"sourceRef\":null","\"sourceRef\":[1]"),3));
        deny(()->parse(s+"{}" ,3));
        deny(()->parse(s.replace("IZQUIERDA PRIMERO","\\uD800"),3));
        byte[] invalid=s.getBytes(StandardCharsets.UTF_8);for(int i=0;i<invalid.length;i++)if((invalid[i]&255)>=128){invalid[i]=(byte)0xff;break;}
        deny(()->StreamingPageValidator.validate(new ByteArrayInputStream(invalid),3));
        // sourceRef is validated Unicode and discarded, not retained as an arbitrarily capped text token.
        StringBuilder ref=new StringBuilder();for(int i=0;i<800000;i++)ref.append('x');
        String withRef=s.replaceFirst("\"sourceRef\":null","\"sourceRef\":\""+ref+"\"");
        StreamingPageValidator.Result r=parse(withRef,3);check(r.maxRetainedChars<1000);
        deny(()->parse(s.replace("\"title\":\"Capítulo primero\"","\"title\":\"Wrong heading\""),3));
        System.out.println("StreamingPageValidator "+checks+" checks PASS, strict UTF-8/order/offsets, actual classifier 100k+100 annotations; sourceRef streamed discarded");
    }
}
