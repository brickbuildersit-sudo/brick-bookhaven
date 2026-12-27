package lab.bookhaven.logical;

import android.content.res.AssetManager;
import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import org.json.*;
import lab.bookhaven.AndroidCatalog;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Explicit synthetic-only fixture source. Native storage is actual normalized repo+vault. */
public final class VerticalStoragePort implements AutoCloseable {
    private static final int MAX_BOOKS=4,MAX_BYTES=4*1024*1024,MAX_RECORD=8192;
    private static final long MAX_REVISION=9007199254740991L;
    private final AssetManager assets; private final AndroidCatalog vault;private final NormalizedStateStore store;private final LogicalRepository repo;
    private final NativeBlobPort blobs;private final Session session;private final String phase;
    private final Map<UUID,Fixture> tickets=new HashMap<>();private volatile boolean revoked;
    private UUID authorizedOperation,authorizedMedia,authorizedToken;private Fixture authorizedFixture;
    private static final class Fixture{
        final String name,kind,hash;final int size;
        Fixture(String name,String kind,String hash,int size){this.name=name;this.kind=kind;this.hash=hash;this.size=size;}
    }
    public VerticalStoragePort(Path root,AssetManager assets,String nonce,String phase)throws IOException{
        this.assets=assets;this.phase=phase;session=new Session(nonce);
        vault=AndroidCatalog.open(root,true);store=NormalizedStateStore.open(root,p->{});blobs=new NativeBlobPort(root,vault,new StrictDerivedPolicy(),p->{},()->revoked);
        repo=new LogicalRepository(store,blobs,(token,operation,media)->{
            if(!operation.equals(authorizedOperation)||!media.equals(authorizedMedia)||!token.equals(authorizedToken)||authorizedFixture==null||revoked)throw new IOException("Unauthorized source");
            Fixture fixture=authorizedFixture;authorizedFixture=null;return ()->open(fixture);
        });
    }
    private static void require(boolean ok,String message)throws IOException{if(!ok)throw new IOException(message);}
    private InputStream open(Fixture f)throws IOException{return assets.open("fixtures/"+f.name);}
    private static String type(String name)throws IOException{
        if("legacy.txt".equals(name)||"new.txt".equals(name))return "txt";
        if("legacy.pdf".equals(name)||"new.pdf".equals(name))return "pdf";
        throw new IOException("Unlisted fixture");
    }
    private Fixture inspect(String name)throws IOException{
        String kind=type(name);
        try(InputStream in=assets.open("fixtures/"+name)){
            MessageDigest digest=MessageDigest.getInstance("SHA-256");byte[] buf=new byte[65536];int bytes=0,n;
            while((n=in.read(buf))!=-1){if(n==0||n>MAX_BYTES-bytes)throw new IOException("Fixture size");bytes+=n;digest.update(buf,0,n);}
            require(bytes>0,"Empty fixture");StringBuilder hash=new StringBuilder();for(byte b:digest.digest())hash.append(String.format(Locale.ROOT,"%02x",b&255));
            return new Fixture(name,kind,hash.toString(),bytes);
        }catch(NoSuchAlgorithmException e){throw new IOException(e);}
    }
    private static UUID uuid(Object o)throws IOException{try{require(o instanceof String&&((String)o).matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"),"UUID");return UUID.fromString((String)o);}catch(IllegalArgumentException e){throw new IOException(e);}}
    private static String text(Object o,int max)throws IOException{require(o instanceof String&&((String)o).getBytes(java.nio.charset.StandardCharsets.UTF_8).length<=max,"String");return (String)o;}
    private static long whole(Object o,long max)throws IOException{require(o instanceof Number,"Number");long n=((Number)o).longValue();require(n>=0&&n<=max&&((Number)o).doubleValue()==n,"Integer");return n;}
    private static void arity(JSONArray a,int n)throws IOException{require(a.length()==n,"Arity");}
    private static JSONObject obj(Object o)throws IOException{require(o instanceof JSONObject,"Object");return (JSONObject)o;}
    private JSONObject snapshot()throws IOException,JSONException{
        State s=store.read();JSONArray rows=new JSONArray();
        if(s.mode==Mode.ACTIVE)for(Book b:s.books.values()){
            require(s.books.size()<=MAX_BOOKS,"Lab bound");
            Ref ref=b.refs.get("source");require(blobs.verify(ref),"Missing referenced bytes");
                        JSONObject record=new JSONObject(b.legacyMetadata);JSONArray path=new JSONArray();
            for(String item:b.collections)path.put(new JSONObject(item));
            if(path.length()>0||record.has("collectionPathOverride"))record.put("collectionPathOverride",path);
            JSONObject reader=new JSONObject(b.readerRecord);
            text(record.toString(),MAX_RECORD);text(reader.toString(),MAX_RECORD);
            rows.put(new JSONObject().put("record",record).put("page",b.page).put("size",ref.size).put("hash",ref.sha).put("reader",reader));
        }
        return new JSONObject().put("mode",s.mode.name()).put("revision",s.revision).put("digest",s.exportDigest==null?JSONObject.NULL:s.exportDigest).put("pending",s.pending.size()).put("books",rows).put("phase",phase);
    }
    private Book book(JSONObject record,Fixture fixture,int page)throws IOException,JSONException {
        text(record.toString(),MAX_RECORD);require(fixture.kind.equals("pdf")?page>=1&&page<=2:page<=1200,"Source page bound");
        require((!record.has("content")||"".equals(record.opt("content")))&&(!record.has("structure")||record.isNull("structure"))&&!record.has("coverFront")&&!record.has("coverBack")&&!record.has("comicKey"),"Unsupported legacy refs");
        UUID id=uuid(record.get("entryId")),inc=uuid(record.get("incarnation"));
        String kind=text(record.get("format"),4);require(fixture.kind.equals(kind)&&fixture.hash.equals(record.optString("contentHash")),"Source hash/kind mismatch");
        String key=kind.equals("pdf")?"pdfKey":"textKey";require(!record.has(kind.equals("pdf")?"textKey":"pdfKey"),"Multiple sources");
        Ref ref=new Ref(uuid(record.get(key)),fixture.hash,kind,fixture.size);
        List<String> aliases=new ArrayList<>();if(record.has("legacyReaderIdentity"))aliases.add(text(record.get("legacyReaderIdentity"),512));
        JSONArray path=record.optJSONArray("collectionPathOverride");require(!record.has("collectionPathOverride")||path!=null,"Collection path");List<String> collections=path==null?Collections.emptyList():collectionPath(path);
        return new Book(id,inc,text(record.get("title"),200),kind,aliases,collections,page,"{}",record.toString(),Collections.singletonMap("source",ref));
    }
    private static List<String> collectionPath(JSONArray path)throws IOException,JSONException{
        require(path.length()<=16,"Collection path bound");List<String> items=new ArrayList<>();Set<String> ids=new HashSet<>();
        for(int i=0;i<path.length();i++){JSONObject p=obj(path.get(i));require(p.length()==2,"Collection schema");String id=text(p.get("id"),128),title=text(p.get("title"),320);require(!id.isEmpty()&&!title.isEmpty()&&title.length()<=80&&ids.add(id),"Collection path");items.add(new JSONObject().put("id",id).put("title",title).toString());}
        return items;
    }
    private static String readRecord(JSONObject reader)throws IOException,JSONException{
        require(reader.length()<=2,"Reader envelope bound");Iterator<String> keys=reader.keys();
        while(keys.hasNext()){String key=keys.next();require("text".equals(key)||"graphic".equals(key),"Reader kind");JSONObject value=obj(reader.get(key));
            if(value.has("notes"))require(value.optJSONArray("notes")!=null&&value.optJSONArray("notes").length()<=64,"Notes bound");
            if(value.has("marks"))require(value.optJSONArray("marks")!=null&&value.optJSONArray("marks").length()<=64,"Marks bound");}
        return text(reader.toString(),MAX_RECORD);
    }
    private Book live(long rev,UUID entry,UUID inc)throws IOException{
        State current=store.read();require(current.mode==Mode.ACTIVE&&current.revision==rev&&current.pending.isEmpty(),"Stale or unresolved pending");Book b=current.books.get(entry);require(b!=null&&b.incarnation.equals(inc),"Stale book");return b;
    }
    private JSONObject progress(JSONArray a)throws IOException,JSONException{
        require(a.length()==4||a.length()==5,"Progress arity");long revision=whole(a.get(0),MAX_REVISION-2);UUID entry=uuid(a.get(1)),inc=uuid(a.get(2));Book b=live(revision,entry,inc);int page=(int)whole(a.get(3),1200);
        require(!"pdf".equals(b.format)||page>=1&&page<=2,"PDF fixture page bound");String reader=a.length()==5?readRecord(obj(a.get(4))):b.readerRecord;
        repo.progress(revision,entry,inc,page,reader);return snapshot();
    }
    private static JSONObject receiptJson(Receipt r)throws JSONException{
        return new JSONObject().put("opId",r.op.toString()).put("entryId",r.entry.toString()).put("incarnation",r.incarnation.toString()).put("revision",r.after).put("kind",r.kind);
    }
    private JSONObject readerDelta(JSONArray a)throws IOException,JSONException{
        arity(a,7);long rev=whole(a.get(0),MAX_REVISION-2);UUID entry=uuid(a.get(1)),inc=uuid(a.get(2)),op=uuid(a.get(6));int page=(int)whole(a.get(3),1200);
        String kind=text(a.get(4),8);Receipt request=new Receipt(op,entry,inc,rev,ReaderDelta.fingerprint(a),kind);
        Receipt already=repo.priorReceipt(request);if(already!=null)return receiptJson(already);
        Book b=live(rev,entry,inc);String reader=ReaderDelta.merge(b.readerRecord,b.format,page,kind,a.get(5));
        return receiptJson(repo.progressReceipt(request,page,reader));
    }
    private JSONObject move(JSONArray a)throws IOException,JSONException{
        arity(a,4);long rev=whole(a.get(0),MAX_REVISION-2);UUID entry=uuid(a.get(1)),inc=uuid(a.get(2));live(rev,entry,inc);
        require(a.get(3) instanceof JSONArray,"Collection path");repo.move(rev,entry,inc,collectionPath(a.getJSONArray(3)));return snapshot();
    }
    private JSONObject read(JSONArray a)throws IOException,JSONException{
        require(a.length()==3||a.length()==4,"Read arity");long rev=whole(a.get(0),MAX_REVISION-2);UUID entry=uuid(a.get(1)),media=uuid(a.get(a.length()-1));State current=store.read();Book b=current.books.get(entry);
        require(current.mode==Mode.ACTIVE&&current.revision==rev&&current.pending.isEmpty()&&b!=null,"Stale read");
        if(a.length()==4)require(b.incarnation.equals(uuid(a.get(2))),"Stale read incarnation");
        Ref ref=b.refs.get("source");require(ref.id.equals(media),"Source-only read");UUID token=repo.readCapability(rev,entry,media,session);return new JSONObject().put("token",token.toString()).put("size",ref.size);
    }
    private JSONObject shadow(JSONArray rows)throws IOException,JSONException{
        require(rows.length()<=MAX_BOOKS,"Catalog bound");List<Book> books=new ArrayList<>();Map<UUID,Fixture> sources=new LinkedHashMap<>();
        for(int n=0;n<rows.length();n++){
            JSONObject r=obj(rows.get(n));require(r.length()==3||r.length()==4,"Shadow schema");
            Fixture f=inspect(text(r.get("fixture"),16));Book book=book(obj(r.get("record")),f,(int)whole(r.get("page"),1200));
                        if(r.has("reader")){
                JSONObject reader=obj(r.get("reader"));require(reader.length()<=1,"Unsupported fixture reader kinds");
                String kind=book.format.equals("pdf")?"graphic":"text";
                if(reader.length()>0){require(reader.has(kind),"Wrong fixture reader kind");book=book.progress(book.page,ReaderDelta.merge("{}",book.format,book.page,kind,reader.get(kind)));}
            }
            books.add(book);Fixture previous=sources.put(book.refs.get("source").id,f);require(previous==null||previous.hash.equals(f.hash),"Conflicting source");
        }
        LegacyExport export=new LegacyExport(books);repo.prepareShadow(export);
        for(Map.Entry<UUID,Fixture> s:sources.entrySet())repo.copyShadow(export.digest,s.getKey(),()->open(s.getValue()));
        return new JSONObject().put("digest",export.digest).put("mode","SHADOW").put("count",books.size());
    }
    private static boolean exactBook(Book first,Book second)throws IOException{
        return new LegacyExport(Collections.singletonList(first)).digest.equals(new LegacyExport(Collections.singletonList(second)).digest);
    }
    private Object importBook(JSONArray a,boolean resume)throws IOException,JSONException{
        require(resume?a.length()==5:a.length()==4||a.length()==5,"Import arity");
        long rev=whole(a.get(0),MAX_REVISION-2);UUID token=uuid(a.get(2)),op=a.length()==5?uuid(a.get(4)):UUID.randomUUID();
        Fixture f=tickets.get(token);require(f!=null,"Expired source");
        State current=store.read();require(current.mode==Mode.ACTIVE&&current.books.size()<MAX_BOOKS,"Inactive or catalog full");
        Book b=book(obj(a.get(1)),f,(int)whole(a.get(3),1200));Ref ref=b.refs.get("source");
        if(resume){
            Book reserved=current.pending.get(op);
            require(current.revision==rev+1&&current.pending.size()==1&&reserved!=null&&exactBook(reserved,b),"Pending intent mismatch");
        }else{
            require(current.revision==rev&&current.pending.isEmpty(),"Stale or unresolved pending");
            repo.begin(rev,op,b);
        }
        tickets.remove(token);authorizedOperation=op;authorizedMedia=ref.id;authorizedToken=token;authorizedFixture=f;
        try{if(!blobs.verify(ref))repo.ingest(rev+1,op,ref.id,token);repo.commit(rev+1,op);}
        finally{authorizedFixture=null;authorizedOperation=authorizedMedia=authorizedToken=null;}
        return snapshot();
    }
    public synchronized Object invoke(String op,JSONArray a)throws IOException,JSONException {
        require(!revoked,"Closed");
        switch(op){
            case "librarySnapshot":arity(a,0);return snapshot();
            case "libraryFixture":{
                arity(a,1);require(tickets.size()<8,"Source ticket bound");Fixture f=inspect(text(a.get(0),16));UUID token=UUID.randomUUID();tickets.put(token,f);
                return new JSONObject().put("token",token.toString()).put("kind",f.kind).put("size",f.size).put("hash",f.hash);
            }
            case "libraryShadow":arity(a,1);require(a.get(0) instanceof JSONArray,"Rows");return shadow(a.getJSONArray(0));
            case "libraryActivate":arity(a,1);repo.activate(text(a.get(0),64),true);return snapshot();
            case "libraryImport":return importBook(a,false);
            case "libraryResumeImport":return importBook(a,true);
            case "libraryProgress":return progress(a);
            case "libraryReaderDelta":return readerDelta(a);
            case "libraryMove":return move(a);
            case "libraryRead":return read(a);
            case "libraryTestReport":arity(a,1);String result=text(a.get(0),160);require(result.matches("(PASS|FAIL) [a-zA-Z0-9 _=:-]{1,150}"),"Proof schema");android.util.Log.i("BH_VERTICAL",result);return JSONObject.NULL;
            default:throw new IllegalArgumentException("Unknown storage op");
        }
    }
    public RangeResponse range(String method,String url,boolean mainFrame,String header)throws IOException{
        require(!revoked,"Closed");return repo.respondRange(session,method,url,mainFrame,header);
    }
    public void revoke(){revoked=true;session.revoke();}
    @Override public synchronized void close()throws IOException{revoke();tickets.clear();try{store.close();}finally{vault.close();}}
}
