package lab.bookhaven.logical;
import java.util.*;
import static lab.bookhaven.logical.LogicalRepository.*;
public final class LegacyRepresentationTest {
    private static void check(boolean value){if(!value)throw new AssertionError();}
    private static void reject(Runnable r){try{r.run();throw new AssertionError("Expected rejection");}catch(IllegalArgumentException expected){}}
    public static void main(String[] args)throws Exception{
        if(args.length==1&&args[0].equals("ddl")){for(String ddl:NormalizedSchema.DDL)System.out.println(NormalizedSchema.legacyDerived(ddl));return;}
        String historical="a".repeat(64),derived="b".repeat(64);UUID id=UUID.randomUUID(),inc=UUID.randomUUID();
        Ref media=new Ref(UUID.randomUUID(),derived,LEGACY_DERIVED_KIND,1478);
        Book book=new Book(id,inc,"Synthetic CBR","cbr",Collections.singletonList(historical),Collections.emptyList(),0,"{}","{}",Collections.singletonMap("source",media));
        check(book.representation==Representation.LEGACY_DERIVED_V1&&book.format.equals("cbr")&&book.refs.get("source").sha.equals(derived)&&book.aliases.get(0).equals(historical));
        Book decoded=Codec.decode(Codec.encode(new State(2,Mode.ACTIVE,"c".repeat(64),Collections.singletonMap(id,book),Collections.emptyMap()))).books.get(id);
        check(decoded.representation==Representation.LEGACY_DERIVED_V1&&decoded.id.equals(id)&&decoded.incarnation.equals(inc)&&decoded.refs.equals(book.refs));
        check(decoded.progress(1,"{}").representation==book.representation&&decoded.move(Collections.singletonList("QA")).representation==book.representation);
        reject(()->new Ref(UUID.randomUUID(),derived,LEGACY_DERIVED_KIND,524289));
        reject(()->new Book(id,inc,"PDF","pdf",Collections.emptyList(),Collections.emptyList(),1,"{}","{}",Collections.singletonMap("source",media)));
        Ref original=new Ref(UUID.randomUUID(),historical,"cbr",850);Map<String,Ref> refs=new HashMap<>();refs.put("source",original);refs.put("comicPages",media);
        reject(()->new Book(id,inc,"CBR","cbr",Collections.emptyList(),Collections.emptyList(),0,"{}","{}",refs));
        Book old=new Book(id,inc,"CBR","cbr",Collections.emptyList(),Collections.emptyList(),0,"{}","{}",Collections.singletonMap("source",original));check(old.representation==Representation.ORIGINAL);
        check(!Codec.digestBooks(Collections.singletonMap(id,old)).equals(Codec.digestBooks(Collections.singletonMap(id,book))));
        System.out.println("PASS distinct native representation, original alias, codec roundtrip, progress/move preservation, kind/slot/profile bounds");
    }
}
