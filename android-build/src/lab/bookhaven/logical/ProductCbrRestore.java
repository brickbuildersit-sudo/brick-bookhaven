package lab.bookhaven.logical;

import java.io.*;
import java.util.*;
import java.util.function.BooleanSupplier;
import org.json.*;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Native-only product CBR publication/recovery witness. The raw and immutable packed
 * ordered pages are never reconstructed or reused under a new owner. */
final class ProductCbrRestore {
    enum Purpose { NEW_BEGIN, NEW_COMPLETE, NEW_ABANDON, BEGIN, COMPLETE, ABANDON }
    private final NativeBlobPort blobs;
    private final BooleanSupplier current;
    ProductCbrRestore(NativeBlobPort blobs,BooleanSupplier current){this.blobs=blobs;this.current=current;}
    static boolean owner(Book b){return b!=null&&b.representation==Representation.ORIGINAL&&"cbr".equals(b.format);}
    private static void require(boolean condition,String label)throws IOException{if(!condition)throw new IOException(label);}
    static boolean profile(Book b){
        if(!owner(b))return false;
        Ref pack=b.refs.get("comicPages");
        if(pack==null||!CbrPack.KIND.equals(pack.kind))return false;
        return Arrays.asList("source","comicPages","coverFront","coverBack").containsAll(b.refs.keySet());
    }
    static String digest(Book b)throws IOException{return Codec.digestBooks(Collections.singletonMap(b.id,b));}
    static boolean same(Book a,Book b)throws IOException{return a!=null&&b!=null&&digest(a).equals(digest(b));}
    static boolean media(Ref a,Ref b){return a!=null&&b!=null&&a.sha.equals(b.sha)&&a.kind.equals(b.kind)&&a.size==b.size;}
    static void validateProfile(Book b)throws IOException{
        require(profile(b)&&b.page==0,"CBR owner/profile");
        try{
            JSONObject metadata=new JSONObject(b.legacyMetadata);
            String index=metadata.getString("cbrIndexSha");int count=pageCount(metadata);
            require(index.matches("[a-f0-9]{64}"),"CBR index digest");
            JSONObject reader=new JSONObject(b.readerRecord);
            require(reader.length()==(reader.has("graphic")?1:0),"CBR reader profile");
            if(reader.has("graphic"))ReaderDelta.merge("{}","cbr",0,"graphic",reader.getJSONObject("graphic"),count);
        }catch(JSONException e){throw new IOException("CBR metadata/reader",e);}
    }
    private static int pageCount(JSONObject metadata)throws IOException,JSONException{
        Object value=metadata.get("cbrPageCount");
        require(value instanceof Number,"CBR page count type");
        double n=((Number)value).doubleValue();require(n>=1&&n<=CbrPack.MAX_PAGES&&n==Math.floor(n),"CBR page count");return (int)n;
    }
    static void samePack(Book a,Book b)throws IOException{
        validateProfile(a);validateProfile(b);
        require(media(a.refs.get("source"),b.refs.get("source"))&&media(a.refs.get("comicPages"),b.refs.get("comicPages")),"CBR exact original/pack");
        try{
            JSONObject x=new JSONObject(a.legacyMetadata),y=new JSONObject(b.legacyMetadata);
            require(x.getString("cbrIndexSha").equals(y.getString("cbrIndexSha"))&&pageCount(x)==pageCount(y),"CBR exact index/count");
        }catch(JSONException e){throw new IOException("CBR index metadata",e);}
    }
    static void fresh(Book b)throws IOException{
        validateProfile(b);require(b.refs.size()==2,"CBR new slots");
        Ref source=b.refs.get("source"),pack=b.refs.get("comicPages");
        require(cbrPackIdentity(source,pack).equals(pack.id),"CBR fresh pack identity");
    }
    static boolean sameRestored(Book old,Book next)throws IOException{
        fresh(next);samePack(old,next);
        return old.title.equals(next.title)&&old.page==next.page&&old.readerRecord.equals(next.readerRecord)
            &&old.collections.equals(next.collections)&&old.aliases.equals(next.aliases)&&retiredCoverMetadata(old).equals(next.legacyMetadata);
    }
    static void freshIds(State s,Book b)throws IOException{
        Set<UUID> ids=new HashSet<>(Arrays.asList(b.id,b.incarnation,b.refs.get("source").id,b.refs.get("comicPages").id));
        require(ids.size()==4,"CBR identity collision");
        List<Book> all=new ArrayList<>(s.books.values());all.addAll(s.retired.values());all.addAll(s.pending.values());
        for(Book old:all){
            require(!ids.contains(old.id)&&!ids.contains(old.incarnation),"CBR owner reused");
            for(Ref ref:old.refs.values())require(!ids.contains(ref.id),"CBR media owner reused");
        }
        for(Book live:s.books.values())require(!live.refs.get("source").sha.equals(b.refs.get("source").sha),"CBR source already live");
    }
    void verifyDurable(Book b)throws IOException{
        validateProfile(b);Ref raw=b.refs.get("source"),pack=b.refs.get("comicPages");
        require(current.getAsBoolean()&&blobs.verify(raw)&&blobs.verify(pack),"CBR durable source/pack unavailable");
        try{
            JSONObject metadata=new JSONObject(b.legacyMetadata);
            try(CbrPackLease lease=blobs.openCbrPack(pack,new CbrPack.Source(raw.sha,raw.size),metadata.getString("cbrIndexSha"),current)){
                require(lease.index.pages.size()==pageCount(metadata),"CBR durable count");
                OutputStream discard=new OutputStream(){public void write(int n){}public void write(byte[] b,int off,int count){}};
                for(int i=0;i<lease.index.pages.size();i++)lease.copyPage(i,discard);
            }
        }catch(JSONException|IllegalArgumentException e){throw new IOException("CBR durable index",e);}
        require(current.getAsBoolean(),"CBR proof revoked");
    }
    private void verifyIncomplete(Book b)throws IOException{
        require(current.getAsBoolean()&&(!blobs.verify(b.refs.get("source"))||!blobs.verify(b.refs.get("comicPages"))),"CBR complete media must recover");
    }
    static final class Witness {
        private final Purpose purpose;private final long revision;private final UUID operation;private final String row,ancestor;
        private Witness(Purpose purpose,State s,UUID op,Book b,Book old)throws IOException{
            this.purpose=purpose;revision=s.revision;operation=op;row=digest(b);ancestor=old==null?null:digest(old);
        }
        void check(Purpose p,State s,UUID op,Book b,Book old)throws IOException{
            require(purpose==p&&revision==s.revision&&operation.equals(op)&&row.equals(digest(b))
                &&Objects.equals(ancestor,old==null?null:digest(old)),"CBR typed witness mismatch");
        }
    }
    Witness begin(State s,UUID op,Book next,Book old,ProductCatalogMutations.ClaimedCbr claim)throws IOException{
        fresh(next);freshIds(s,next);
        if(old!=null){require(sameRestored(old,next),"CBR restored reader mismatch");samePack(old,claim.book());verifyDurable(old);}
        samePack(next,claim.book());require(next.refs.equals(claim.book().refs)&&next.id.equals(claim.book().id)&&next.incarnation.equals(claim.book().incarnation),"CBR admission owner");
        claim.verifyPack(next);require(current.getAsBoolean(),"CBR claim revoked");
        return new Witness(old==null?Purpose.NEW_BEGIN:Purpose.BEGIN,s,op,next,old);
    }
    Witness complete(State s,UUID op,Book next,Book old)throws IOException{
        fresh(next);
        if(old!=null){require(sameRestored(old,next),"CBR restored reader mismatch");verifyDurable(old);}
        verifyDurable(next);return new Witness(old==null?Purpose.NEW_COMPLETE:Purpose.COMPLETE,s,op,next,old);
    }
    Witness abandon(State s,UUID op,Book next,Book old)throws IOException{
        fresh(next);
        if(old!=null){require(sameRestored(old,next),"CBR archive reader mismatch");verifyDurable(old);}
        verifyIncomplete(next);return new Witness(old==null?Purpose.NEW_ABANDON:Purpose.ABANDON,s,op,next,old);
    }
    static RestoreRecord record(State s,UUID op,Receipt removed,Book old,Book next)throws IOException{
        require(removed!=null&&"remove".equals(removed.kind)&&removed.entry.equals(old.id)&&removed.incarnation.equals(old.incarnation)&&removed.after<=s.revision&&removed.digest.equals(digest(old)),"CBR removal receipt");
        Ref raw=next.refs.get("source");return new RestoreRecord(op,removed.op,old.id,old.incarnation,next.id,next.incarnation,raw.id,s.revision,raw.sha,raw.kind,raw.size,false);
    }
    static void consumed(Book old,Book child,RestoreRecord record)throws IOException{
        require(record.done&&child!=null&&child.id.equals(record.newEntry)&&child.incarnation.equals(record.newIncarnation),"CBR restore descendant");
        Ref raw=child.refs.get("source"),pack=child.refs.get("comicPages");
        require(raw.id.equals(record.media)&&raw.sha.equals(record.sha)&&raw.size==record.size&&raw.kind.equals(record.kind)
            &&pack!=null&&cbrPackIdentity(raw,pack).equals(pack.id),"CBR descendant pack identity");
        samePack(old,child);
    }
}
