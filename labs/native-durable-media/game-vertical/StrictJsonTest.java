package org.brick.bookhaven.r13;
import java.io.IOException;
public final class StrictJsonTest {
    static void bad(String raw)throws Exception{try{StrictJson.check(raw);throw new AssertionError("Accepted malformed input: "+raw);}catch(IOException expected){}}
    public static void main(String[] args)throws Exception{
        StrictJson.check("{\"nav\":\"abcd\",\"id\":1,\"op\":\"librarySnapshot\",\"args\":[]}");
        StrictJson.check("{\"a\":[true,null,-1.2e-3,\"\\uD83D\\uDE00\"]}");
        bad("{\"x\":1,\"x\":2}");bad("{\"x\":1,\"\\u0078\":2}");bad("{\"a\":{\"x\":1,\"x\":2}}");bad("{'x':1}");
        bad("{\"x\":01}");bad("{\"x\":1e999}");bad("{\"x\":NaN}");bad("{\"x\":1,}");bad("[1,]");bad("[1] null");bad("\"\\uD800\"");
        String deep="0";for(int i=0;i<15;i++)deep="["+deep+"]";bad(deep);
        System.out.println("PASS strict raw JSON grammar, escaped duplicate key, nested duplicate, depth, Unicode, nonfinite and trailing values");
    }
}
