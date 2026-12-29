package lab.bookhaven.logical;
import java.io.*;
import java.lang.reflect.*;
import java.nio.file.Path;
import java.util.*;
import static lab.bookhaven.logical.CbzPngAdmissionTest.*;

/** Differential boundary assertions, run unchanged on exact old and new classes. */
public final class CoreValidationParityTest {
    private static int positive,negative;
    interface Check {void run()throws Exception;}
    private static void good(Check check)throws Exception {check.run();positive++;}
    private static void bad(String expected,Check check)throws Exception{
        try{check.run();throw new AssertionError("accepted "+expected);}
        catch(IOException|IllegalArgumentException ex){eq(ex.getMessage(),expected);negative++;}
    }
    private static void privateMethod(String method,Class<?>[] types,Object... args)throws Exception{
        Method m=DerivedProfilePreflight.class.getDeclaredMethod(method,types);m.setAccessible(true);
        try{m.invoke(null,args);}catch(InvocationTargetException e){Throwable t=e.getCause();if(t instanceof Exception)throw (Exception)t;throw e;}
    }
    private static void jpeg(byte[] b,int prev,int last)throws Exception{
        privateMethod("jpeg",new Class<?>[]{byte[].class,int.class,int.class},b,prev,last);
    }
    private static byte[] jpg(int width,int height,int length){
        byte[] b={(byte)255,(byte)216,(byte)255,(byte)192,0,(byte)length,8,(byte)(height>>>8),(byte)height,(byte)(width>>>8),(byte)width,1,(byte)255,(byte)217};
        return b;
    }
    private static void depth(String text)throws Exception{
        privateMethod("boundedJsonDepth",new Class<?>[]{String.class},text);
    }
    private static void name(String n){
        new CbrPack.StagedPage(Path.of("synthetic.png"),n,"image/png",1,1,1,"0".repeat(64));
    }
    private static void chunks(byte[] b)throws IOException{
        StrictDerivedPolicy.pngChunks(new ByteArrayInputStream(b));
    }
    public static void main(String[] args)throws Exception{
        for(String n:List.of("page.png","sub/page.jpg","página-😀.png","a".repeat(512)))good(()->name(n));
        for(String n:new String[]{"",null,"/page.png","a\\b.png","a:b.png","a".repeat(513)})bad("Name",()->name(n));
        for(String n:List.of("a//b",".hidden/a","a/..","a/__MACOSX/x","a/"))bad("Path",()->name(n));
        for(String n:List.of("a\u001fb","a\u007fb","a\ud800","a\udc00","a\ud800x"))bad("Name encoding",()->name(n));
        good(()->jpeg(jpg(1600,2400,8),255,217));
        good(()->jpeg(jpg(1,1,8),255,217));
        bad("Invalid JPEG envelope",()->jpeg(jpg(32,24,8),0,217));
        bad("JPEG header bound",()->jpeg(jpg(32,24,99),255,217));
        bad("JPEG SOF",()->jpeg(jpg(32,24,7),255,217));
        bad("Derived image dimensions",()->jpeg(jpg(0,24,8),255,217));
        bad("Derived image dimensions",()->jpeg(jpg(16000,16000,8),255,217));
        byte[] marker=jpg(32,24,8);marker[2]=0;bad("JPEG marker",()->jpeg(marker,255,217));
        byte[] noSof=jpg(32,24,8);noSof[3]=(byte)0xDA;bad("JPEG dimensions missing",()->jpeg(noSof,255,217));
        good(()->depth("{\"text\":\"[{}]\\\\\"}"));
        good(()->depth("[".repeat(32)+"]".repeat(32)));
        bad("JSON nesting limit",()->depth("[".repeat(33)+"]".repeat(33)));
        bad("JSON structure",()->depth("}"));
        bad("JSON structure",()->depth("{"));
        bad("JSON structure",()->depth("\"unterminated"));
        bad("Control in JSON string",()->depth("\"a\u001fb\""));
        byte[] png=png(0x234567);good(()->chunks(png));
        byte[] signature=mutate(png,b->b[0]=0);bad("PNG signature",()->chunks(signature));
        byte[] crc=mutate(png,b->b[29]^=1);bad("PNG CRC",()->chunks(crc));
        byte[] len=mutate(png,b->putBE(b,8,-1));bad("PNG chunk size",()->chunks(len));
        byte[] order=mutate(png,b->b[12]='X');bad("PNG order/type",()->chunks(order));
        bad("PNG end",()->chunks(Arrays.copyOf(png,png.length+1)));
        System.out.println("PASS exact unchanged CBR name, JPEG envelope/dimensions, JSON depth, PNG chunks; positive="+positive+" negative="+negative);
    }
}
