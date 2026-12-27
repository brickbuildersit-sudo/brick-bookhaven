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
    private static final int MAX_BOOKS=20,MAX_BYTES=4*1024*1024;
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
    private static UUID uuid(Object o)throws IOException{try{require(o instanceof String&&((String)o).matches("[a-f0-9-]{36}"),"UUID");return UUID.fromString((String)o);}catch(IllegalArgumentException e){throw new IOException(e);}}
    private static String text(Object o,int max)throws IOException{require(o instanceof String&&((String)o).getBytes(java.nio.charset.StandardCharsets.UTF_8).length<=max,"String");return (String)o;}
    private static long whole(Object o,long max)throws IOException{require(o instanceof Number,"Number");long n=((Number)o).longValue();require(n>=0&&n<=max&&((Number)o).doubleValue()==n,"Integer");return n;}
    private static void arity(JSONArray a,int n)throws IOException{require(a.length()==n,"Arity");}
    private static JSONObject obj(Object o)throws IOException{require(o instanceof JSONObject,"Object");return (JSONObject)o;}
    private JSONObject snapshot()throws IOException,JSONException{
        State s=store.read();JSONArray rows=new JSONArray();
        if(s.mode==Mode.ACTIVE)for(Book b:s.books.values()){
            require(s.books.size()<=MAX_BOOKS,"Lab bound");
            Ref ref=b.refs.get("source");require(blobs.verify(ref),"Missing referenced bytes");
            rows.put(new JSONObject().put("record",new JSONObject(b.legacyMetadata)).put("page",b.page).put("size",ref.size).put("hash",ref.sha));
        }
        return new JSONObject().put("mode",s.mode.name()).put("revision",s.revision).put("digest",s.exportDigest==null?JSONObject.NULL:s.exportDigest).put("pending",s.pending.size()).put("books",rows).put("phase",phase);
    }
    private Book book(JSONObject record,Fixture fixture,int page)throws IOException,JSONException {
        require((!record.has("content")||"".equals(record.opt("content")))&&(!record.has("structure")||record.isNull("structure"))&&!record.has("coverFront")&&!record.has("coverBack")&&!record.has("comicKey"),"Unsupported legacy refs");
        UUID id=uuid(record.get("entryId")),inc=uuid(record.get("incarnation"));
        String kind=text(record.get("format"),4);require(fixture.kind.equals(kind)&&fixture.hash.equals(record.optString("contentHash")),"Source hash/kind mismatch");
        String key=kind.equals("pdf")?"pdfKey":"textKey";require(!record.has(kind.equals("pdf")?"textKey":"pdfKey"),"Multiple sources");
        Ref ref=new Ref(uuid(record.get(key)),fixture.hash,kind,fixture.size);
        List<String> aliases=new ArrayList<>();if(record.has("legacyReaderIdentity"))aliases.add(text(record.get("legacyReaderIdentity"),512));
        List<String> collections=new ArrayList<>();JSONArray path=record.optJSONArray("collectionPathOverride");if(path!=null){require(path.length()<=16,"Path");for(int i=0;i<path.length();i++)collections.add(text(path.getJSONObject(i).toString(),512));}
        return new Book(id,inc,text(record.get("title"),200),kind,aliases,collections,page,"{}",record.toString(),Collections.singletonMap("source",ref));
    }
    private JSONObject shadow(JSONArray rows)throws IOException,JSONException{
        require(rows.length()<=MAX_BOOKS,"Catalog bound");List<Book> books=new ArrayList<>();Map<UUID,Fixture> sources=new LinkedHashMap<>();
        for(int n=0;n<rows.length();n++){
            JSONObject r=obj(rows.get(n));require(r.length()==3,"Shadow schema");
            Fixture f=inspect(text(r.get("fixture"),16));Book book=book(obj(r.get("record")),f,(int)whole(r.get("page"),1200));
            books.add(book);Fixture previous=sources.put(book.refs.get("source").id,f);require(previous==null||previous.hash.equals(f.hash),"Conflicting source");
        }
        LegacyExport export=new LegacyExport(books);repo.prepareShadow(export);
        for(Map.Entry<UUID,Fixture> s:sources.entrySet())repo.copyShadow(export.digest,s.getKey(),()->open(s.getValue()));
        return new JSONObject().put("digest",export.digest).put("mode","SHADOW").put("count",books.size());
    }
    private Object importBook(JSONArray a)throws IOException,JSONException{
        arity(a,4);long rev=whole(a.get(0),Long.MAX_VALUE-2);UUID token=uuid(a.get(2));Fixture f=tickets.remove(token);require(f!=null,"Expired source");
        State current=store.read();require(current.mode==Mode.ACTIVE&&current.revision==rev&&current.books.size()<MAX_BOOKS&&current.pending.isEmpty(),"Stale or unresolved pending");
        Book b=book(obj(a.get(1)),f,(int)whole(a.get(3),1200));UUID op=UUID.randomUUID();Ref ref=b.refs.get("source");
        repo.begin(rev,op,b);authorizedOperation=op;authorizedMedia=ref.id;authorizedToken=token;authorizedFixture=f;
        try{repo.ingest(rev+1,op,ref.id,token);repo.commit(rev+1,op);}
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
            case "libraryImport":return importBook(a);
            case "libraryProgress":{
                arity(a,4);repo.progress(whole(a.get(0),Long.MAX_VALUE-2),uuid(a.get(1)),uuid(a.get(2)),(int)whole(a.get(3),1200),"{}");return snapshot();
            }
            case "libraryRead":{
                arity(a,3);long revision=whole(a.get(0),Long.MAX_VALUE-2);UUID entry=uuid(a.get(1)),media=uuid(a.get(2));UUID token=repo.readCapability(revision,entry,media,session);
                return new JSONObject().put("token",token.toString()).put("size",store.read().books.get(entry).refs.get("source").size);
            }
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
