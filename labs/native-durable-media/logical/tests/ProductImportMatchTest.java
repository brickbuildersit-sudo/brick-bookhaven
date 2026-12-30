package lab.bookhaven.logical;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import static lab.bookhaven.logical.LogicalRepository.*;

/** JVM-safe canonical classifier contract; native admission computes proof from exact bytes. */
public final class ProductImportMatchTest {
    private static void require(boolean ok,String label){if(!ok)throw new AssertionError(label);}
    private static Book book(String text,String name,int page)throws IOException{
        byte[] bytes=text.getBytes(StandardCharsets.UTF_8);
        SourceProof proof=SourceProof.read(new ByteArrayInputStream(bytes),bytes.length,()->false);
        Ref source=new Ref(UUID.randomUUID(),proof.rawSha,"txt",proof.size);
        return new Book(UUID.randomUUID(),UUID.randomUUID(),name,"txt",Collections.singletonList("same-drive-alias"),
            Collections.singletonList("{\"id\":\"qa\",\"title\":\"Favoritos QA\"}"),page,"{}", "{}",Collections.singletonMap("source",source));
    }
    private static State state(Map<UUID,Book> live,Map<UUID,Book> retired){
        return new State(3,Mode.ACTIVE,String.join("",Collections.nCopies(64,"a")),live,Collections.emptyMap(),retired);
    }
    private static Map<UUID,Book> books(Book... list){
        Map<UUID,Book> result=new LinkedHashMap<>();for(Book b:list)result.put(b.id,b);return result;
    }
    private static void denied(State s,Book b,String why)throws Exception{
        try{ProductCatalogMutations.existingOriginal(s,b,(row,revision)->false);throw new AssertionError("Accepted "+why);}catch(IOException expected){require(expected.getMessage().equals(why),"Unexpected denial: "+expected.getMessage());}
    }
    private static Book cbr(boolean withPack){
        Ref raw=new Ref(UUID.randomUUID(),String.join("",Collections.nCopies(64,"c")),"cbr",10);
        Map<String,Ref> refs=new LinkedHashMap<>();refs.put("source",raw);
        if(withPack)refs.put("comicPages",new Ref(UUID.randomUUID(),String.join("",Collections.nCopies(64,"d")),ProfileLimits.CBR_PACK_KIND,20));
        return new Book(UUID.randomUUID(),UUID.randomUUID(),"CBR","cbr",Collections.emptyList(),Collections.emptyList(),0,"{}","{}",refs);
    }
    private static Blobs verifier(boolean packValid,List<String> seen){return new Blobs(){
        public boolean verify(Ref ref){seen.add(ref.kind);return !ProfileLimits.CBR_PACK_KIND.equals(ref.kind)||packValid;}
        public void ingest(Ref r,lab.bookhaven.MediaLab.Source s){throw new AssertionError("Unexpected ingestion");}
        public void repair(Ref r,lab.bookhaven.MediaLab.Source s){throw new AssertionError("Unexpected repair");}
        public InputStream range(Ref r,long start,long length){throw new AssertionError("Unexpected range");}
    };}
    private static void cbrDuplicateProof()throws Exception{
        Book missing=cbr(false),packed=cbr(true);List<String> seen=new ArrayList<>();
        for(Book candidate:Arrays.asList(missing,packed)){
            try{ProductCatalogMutations.verifyExistingDuplicate(candidate,verifier(false,seen),b->{throw new AssertionError("Unverified pack opened");});throw new AssertionError("Unverified CBR accepted");}
            catch(IOException expected){require("Existing CBR pack unverified".equals(expected.getMessage()),"Unexpected CBR failure");}
        }
        seen.clear();ProductCatalogMutations.verifyExistingDuplicate(packed,verifier(true,seen),b->{require(b==packed,"Wrong CBR owner");seen.add("owner-proof");});
        require(seen.equals(Arrays.asList("cbr",ProfileLimits.CBR_PACK_KIND,"owner-proof")),"CBR pack hash and owner proof both required");
        try{ProductCatalogMutations.verifyExistingDuplicate(packed,verifier(true,seen),b->{throw new IOException("Corrupt packed owner");});throw new AssertionError("Invalid pack owner accepted");}
        catch(IOException expected){require("Corrupt packed owner".equals(expected.getMessage()),"Unexpected owner failure");}
    }
    public static void main(String[] args)throws Exception{
        Book existing=book("same source bytes","original.txt",4),duplicate=book("same source bytes","renamed.txt",0),
            different=book("diff source bytes","original.txt",0);
        State live=state(books(existing),books());
        require(ProductCatalogMutations.existingOriginal(live,duplicate,(row,revision)->false)==existing,"Same bytes must retain existing book/selection/page/collection");
        require(ProductCatalogMutations.existingOriginal(live,different,(row,revision)->false)==null,"Same name or Drive alias must not identify different bytes");
        denied(state(books(existing,duplicate),books()),book("same source bytes","third.txt",0),"Ambiguous live source");
        denied(state(books(),books(existing)),duplicate,"Retired source restoration required");
        require(ProductCatalogMutations.existingOriginal(state(books(),books(existing)),different,(row,revision)->false)==null,"Different bytes may be imported notwithstanding retired alias");
        require(ProductCatalogMutations.existingOriginal(state(books(),books(existing)),duplicate,(row,revision)->row==existing&&revision==3)==null,"Verified abandoned import must permit safe retry");
        try{ProductCatalogMutations.existingOriginal(state(books(),books(existing)),duplicate,(row,revision)->{throw new IOException("Unknown retirement");});throw new AssertionError("Unverified retirement accepted");}
        catch(IOException expected){require("Unknown retirement".equals(expected.getMessage()),"Unexpected receipt failure");}
        cbrDuplicateProof();
        System.out.println("PASS ProductImportMatch: exact bytes, existing owner, different bytes, ambiguous/retired proof, abandoned retry, CBR pack proof");
    }
}
