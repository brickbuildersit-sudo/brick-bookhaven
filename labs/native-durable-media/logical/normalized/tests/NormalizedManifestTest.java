package lab.bookhaven.logical;
import java.util.*;
import java.nio.charset.StandardCharsets;
import static lab.bookhaven.logical.LogicalRepository.*;

public final class NormalizedManifestTest {
    public static void main(String[] args)throws Exception{
        byte[] bytes="synthetic shared source".getBytes(StandardCharsets.UTF_8);
        Ref ref=new Ref(UUID.randomUUID(),sha256(bytes),"pdf",bytes.length);
        List<Book> rows=new ArrayList<>();
        for(int i=0;i<1000;i++){
            String metadata="{\"original\":\""+String.join("",Collections.nCopies(1024,"x"))+"\"}";
            rows.add(new Book(UUID.randomUUID(),UUID.randomUUID(),"Book "+i,"pdf",Arrays.asList("alias"+i),Arrays.asList("Collection","Volume"),i,"{\"notes\":[\"n\"],\"marks\":[1]}",metadata,Collections.singletonMap("source",ref)));
        }
        LegacyExport export=new LegacyExport(rows);
        if(export.books.size()!=1000||!export.digest.equals(Codec.digestBooks(export.books)))throw new AssertionError("Streaming export");
        boolean exceeded=false;try{Codec.encodeBooks(export.books);}catch(java.io.IOException expected){exceeded=true;}
        if(!exceeded)throw new AssertionError("Fixture must exceed prior snapshot limit");
        List<Book> changed=new ArrayList<>(rows);changed.set(0,changed.get(0).progress(10000,"{}"));
        if(new LegacyExport(changed).digest.equals(export.digest))throw new AssertionError("Digest ignored progress");
        if(ProfileLimits.maxBytes("image/png")!=8388608||ProfileLimits.maxBytes("application/json")!=4194304)throw new AssertionError("Profiles");
        boolean rejected=false;try{new Ref(UUID.randomUUID(),ref.sha,"image/jpeg",8388609);}catch(IllegalArgumentException expected){rejected=true;}
        if(!rejected)throw new AssertionError("Derived quota");
        System.out.println("PASS 1000-entry >512KiB immutable manifest digest; progress changes digest; profile quota bounds.");
    }
}
