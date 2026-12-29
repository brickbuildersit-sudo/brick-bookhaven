package lab.bookhaven.logical;

import java.io.IOException;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import static lab.bookhaven.logical.CbzPngAdmissionTest.*;

/** Synthetic generic ZIP visitor tests; no Android codec/EPUB product-runtime claim. */
public final class GenericZipVisitorTest {
    private static CbzPngAdmission parser(byte[] zip, boolean generic, int cap) throws IOException {
        return new CbzPngAdmission(new Bytes(zip), CbzPngAdmissionTest::decode, LIVE, generic, cap);
    }
    private static Map<String,byte[]> visit(byte[] zip, int cap) throws IOException {
        Map<String,byte[]> result=new LinkedHashMap<>();
        parser(zip,true,cap).visit((name,n,payload)->{
            byte[] bytes=n==0?new byte[0]:payload.call();
            eq((long)bytes.length,n);yes(!result.containsKey(name));result.put(name,bytes);
        });
        return result;
    }
    private static void match(Map<String,byte[]> expected,Map<String,byte[]> actual){
        eq(List.copyOf(actual.keySet()),List.copyOf(expected.keySet()));
        for(String name:expected.keySet())yes(Arrays.equals(expected.get(name),actual.get(name)));
    }
    public static void main(String[] args)throws Exception{
        LinkedHashMap<String,byte[]> generic=new LinkedHashMap<>();
        generic.put("mimetype",utf("application/epub+zip"));
        generic.put("META-INF/",new byte[0]);
        generic.put("META-INF/container.xml",utf("<container/>"));
        generic.put("OEBPS/",new byte[0]);
        generic.put("OEBPS/page.xhtml",utf("<html>Original synthetic page</html>"));
        generic.put("OEBPS/empty.txt",new byte[0]);
        generic.put("OEBPS/page.png",png(0x123456));
        byte[] stored=zip(generic,false),compressed=zip(generic,true);
        match(generic,visit(stored,2000));match(generic,visit(compressed,2000));
        // Explicit directory type admitted only on generic path.
        int d=nextCentral(stored,central(stored));
        match(generic,visit(mutate(stored,z->put32(z,d+38,0x40000000)),2000));
        byte[] one=zip(Map.of("page.png",generic.get("OEBPS/page.png")),false);
        int c=central(one),l=local(one,c);
        reject("ZIP_PAYLOAD_CRC",()->visit(mutate(one,z->z[payload(z,c)+20]^=1),2000));
        reject("ZIP_FLAGS_METHOD",()->visit(mutate(one,z->{put16(z,c+8,le16(z,c+8)|1);put16(z,l+6,le16(z,l+6)|1);}),2000));
        reject("ZIP_UNSUPPORTED_ENTRY_TYPE",()->visit(mutate(one,z->put32(z,c+38,0xa0000000)),2000));
        reject("ZIP_UNSAFE_DUPLICATE_NAME",()->visit(zip(Map.of("../page.png",generic.get("OEBPS/page.png")),false),2000));
        reject("ZIP_UNSAFE_DUPLICATE_NAME",()->visit(zip(Map.of("../",new byte[0]),false),2000));
        LinkedHashMap<String,byte[]> twins=new LinkedHashMap<>();twins.put("aa.png",generic.get("OEBPS/page.png"));twins.put("bb.png",generic.get("OEBPS/page.png"));
        byte[] two=zip(twins,false);int c2=nextCentral(two,central(two)),l2=local(two,c2);
        reject("ZIP_UNSAFE_DUPLICATE_NAME",()->visit(mutate(two,z->{z[c2+46]='a';z[c2+47]='a';z[l2+30]='a';z[l2+31]='a';}),2000));
        reject("ZIP_OVERLAP",()->visit(mutate(two,z->put32(z,c2+42,local(z,central(z)))),2000));
        reject("ZIP_DIRECTORY",()->visit(stored,1));
        reject("ZIP_DIRECTORY",()->parser(stored,true,0));
        reject("ZIP_DIRECTORY",()->parser(stored,true,2001));
        reject("ZIP_DIRECTORY",()->parser(stored,false,1601));
        reject("ZIP_UNSAFE_DUPLICATE_NAME",()->parser(stored,false,1600).admit());
        reject("ZIP_ENTRY_LIMIT",()->parser(zip(Map.of("empty/",new byte[0]),false),true,2000).visit((name,count,p)->p.call()));
        reject("ZIP visitor",()->parser(one,true,2000).visit((name,count,p)->{throw new IllegalStateException("synthetic callback");}));
        reject("VISITOR_CANCELLED",()->new CbzPngAdmission(new Bytes(one),CbzPngAdmissionTest::decode,new CbzPngAdmission.Control(){
            int calls;public void check()throws IOException{if(++calls>4)throw new IOException("VISITOR_CANCELLED");}
        },true,2000).visit((name,count,p)->p.call()));
        System.out.println("PASS generic stored/deflate/directory; exact byte payload+order; "+negative+" generic negatives");
    }
}
