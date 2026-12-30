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
        try{ProductCatalogMutations.matchOriginal(s,b,(row,revision)->false);throw new AssertionError("Accepted "+why);}catch(IOException expected){require(expected.getMessage().equals(why),"Unexpected denial: "+expected.getMessage());}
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
    private static RestoreRecord consumed(Book old,Book child,Receipt removed,long before){
        Ref ref=child.refs.get("source");return new RestoreRecord(UUID.randomUUID(),removed.op,old.id,old.incarnation,child.id,child.incarnation,ref.id,before,ref.sha,ref.kind,ref.size,true);
    }
    private static void denyConsumed(State state,Book old,Receipt removal,RestoreRecord record,String message)throws Exception{
        try{ProductCatalogMutations.verifyConsumedRestore(state,old,removal,record);throw new AssertionError("Accepted wrong chronology/receipt");}
        catch(IOException expected){require(message.equals(expected.getMessage()),"Unexpected receipt denial: "+expected.getMessage());}
    }
    private static void consumedRestoreChronology()throws Exception{
        Book old=book("restore ancestry bytes","old.txt",1),child=book("restore ancestry bytes","new.txt",2);
        Receipt removal=new Receipt(UUID.randomUUID(),old.id,old.incarnation,3,Codec.digestBooks(books(old)),"remove");
        State state=new State(7,Mode.ACTIVE,String.join("",Collections.nCopies(64,"a")),books(child),Collections.emptyMap(),books(old));
        RestoreRecord valid=consumed(old,child,removal,5);ProductCatalogMutations.verifyConsumedRestore(state,old,removal,valid);
        denyConsumed(state,old,removal,consumed(old,child,removal,2),"Restore ancestry chronology");
        denyConsumed(state,old,removal,consumed(old,child,removal,6),"Restore ancestry chronology");
        State tooEarly=new State(1,Mode.ACTIVE,state.exportDigest,state.books,state.pending,state.retired);
        denyConsumed(tooEarly,old,removal,valid,"Restore ancestry chronology");
        Receipt wrongOp=new Receipt(UUID.randomUUID(),old.id,old.incarnation,3,removal.digest,"remove");
        denyConsumed(state,old,wrongOp,valid,"Restore ancestry receipt");
        Receipt wrongDigest=new Receipt(removal.op,old.id,old.incarnation,3,String.join("",Collections.nCopies(64,"f")),"remove");
        denyConsumed(state,old,wrongDigest,valid,"Restore ancestry digest");
    }
    public static void main(String[] args)throws Exception{
        Book existing=book("same source bytes","original.txt",4),duplicate=book("same source bytes","renamed.txt",0),
            different=book("diff source bytes","original.txt",0);
        State live=state(books(existing),books());
        require(ProductCatalogMutations.matchOriginal(live,duplicate,(row,revision)->false).live==existing,"Same bytes must retain existing book/selection/page/collection");
        require(ProductCatalogMutations.matchOriginal(live,different,(row,revision)->false).live==null,"Same name or Drive alias must not identify different bytes");
        denied(state(books(existing,duplicate),books()),book("same source bytes","third.txt",0),"Ambiguous live source");
        require(ProductCatalogMutations.matchOriginal(state(books(),books(existing)),duplicate,(row,revision)->false).retired.equals(Collections.singletonList(existing)),"Exact retired owner must be considered only for typed restoration");
        require(ProductCatalogMutations.matchOriginal(state(books(),books(existing)),different,(row,revision)->false).retired.isEmpty(),"Different bytes may be imported notwithstanding retired alias");
        require(ProductCatalogMutations.matchOriginal(state(books(),books(existing)),duplicate,(row,revision)->row==existing&&revision==3).retired.isEmpty(),"Verified abandoned import must permit safe retry");
        try{ProductCatalogMutations.matchOriginal(state(books(),books(existing)),duplicate,(row,revision)->{throw new IOException("Unknown retirement");});throw new AssertionError("Unverified retirement accepted");}
        catch(IOException expected){require("Unknown retirement".equals(expected.getMessage()),"Unexpected receipt failure");}
        cbrDuplicateProof();consumedRestoreChronology();
        System.out.println("PASS ProductImportMatch: exact bytes, existing owner, different bytes, ambiguous/retired proof, abandoned retry, CBR pack proof");
    }
}
