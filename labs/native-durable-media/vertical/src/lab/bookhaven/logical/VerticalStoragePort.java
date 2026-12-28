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
    private static final boolean DERIVED_COVER=false,DERIVED_TRANSCRIPT=false,LEGACY_DERIVED=false,NATIVE_SOURCE_RANGES=false,LARGE_SELECTED=false,CBR_PACK=false;
    private static final int LARGE_SIZE=LargeComicProfile.SIZE;
    private static final boolean READER_PROJECTION=false;
    private static final boolean RANGE_METRICS=false;
    private static final String LARGE_HASH=LargeComicProfile.RAW_SHA,LARGE_FINGERPRINT=LargeComicProfile.FINGERPRINT;
    private final CbrPackPreparer cbrPreparer;private final CbrPageBridge cbrPages;private final Path authorityRoot;private final CbrPendingStage cbrPending;private final CbrRemoval cbrRemoval;
    private volatile CbrPackPreparer.Prepared preparedCbr;private Path authorizedPack;
    private volatile SelectedRangeSession selectedLarge;private UUID selectedLargeTicket;
    private final java.util.concurrent.ExecutorService largeWork=java.util.concurrent.Executors.newSingleThreadExecutor();
    private volatile LargePreparation largePreparation;
    private volatile LargeImport largeImport;
    private static final class LargePreparation{
        final UUID request;final long revision;volatile boolean cancelled;volatile IOException error;
        LargePreparation(UUID request,long revision){this.request=request;this.revision=revision;}
    }
    private static final class LargeImport{
        final UUID operation;final JSONArray args;volatile JSONObject result;volatile Exception error;
        LargeImport(UUID operation,JSONArray args){this.operation=operation;this.args=args;}
    }
    private static final int MAX_BOOKS=4,MAX_BYTES=4*1024*1024,MAX_RECORD=8192;
    private static final long MAX_REVISION=9007199254740991L;
    public interface Source { InputStream open(String name)throws IOException; }
    public interface Selection { boolean consume(String name); }
    private final Source source;private final Selection selection;private final SelectedSourceBroker picker;private long selectedRevision=-1; private final AndroidCatalog vault;private final NormalizedStateStore store;private final LogicalRepository repo;
    private final NativeBlobPort blobs;private final Session session;private final String phase;private final UUID navigation;
    private final java.util.concurrent.atomic.AtomicReference<RangeBinding> rangeSource=new java.util.concurrent.atomic.AtomicReference<>();
    private static final class RangeBinding{
        final UUID handle=UUID.randomUUID();final SourceRangeSession source;final SourceRangeSession.Owner owner;final Ref ref;
        RangeBinding(SourceRangeSession source,SourceRangeSession.Owner owner,Ref ref){this.source=source;this.owner=owner;this.ref=ref;}
    }
    private final LegacyUpload legacyUpload=new LegacyUpload(System::nanoTime);
    private final SourceTickets<Fixture> tickets=new SourceTickets<>();private final SourceTickets<Preview> previews=new SourceTickets<>();private volatile boolean revoked;
    private UUID authorizedOperation,authorizedMedia,authorizedToken;private Fixture authorizedFixture;private byte[] authorizedCover;
    private static final class Fixture{
        final String name,kind,hash,fingerprint;final int size;final SelectedRangeSession selected;
        Fixture(String name,String kind,String hash,int size){this(name,kind,hash,hash,size,null);}
        Fixture(String name,String kind,String raw,String fingerprint,int size,SelectedRangeSession selected){this.name=name;this.kind=kind;this.hash=raw;this.fingerprint=fingerprint;this.size=size;this.selected=selected;}
    }
    private static final class Preview{final UUID request;final Fixture fixture;final long revision;Preview(UUID request,Fixture fixture,long revision){this.request=request;this.fixture=fixture;this.revision=revision;}}
    public VerticalStoragePort(Path root,AssetManager assets,String nonce,String phase)throws IOException{
        this(root,name->assets.open("fixtures/"+name),null,null,nonce,phase);
    }
    public VerticalStoragePort(Path root,Source source,Selection selection,String nonce,String phase)throws IOException{
        this(root,source,selection,null,nonce,phase);
    }
    public VerticalStoragePort(Path root,Source source,Selection selection,SelectedSourceBroker picker,String nonce,String phase)throws IOException{
        this(root,source,selection,picker,nonce,phase,null);
    }
    public VerticalStoragePort(Path root,Source source,Selection selection,SelectedSourceBroker picker,String nonce,String phase,CbrPackPreparer preparer)throws IOException{
        this.cbrPreparer=preparer;require(!CBR_PACK||preparer!=null,"CBR pack preparation unavailable");
        this.source=source;this.selection=selection;this.picker=picker;this.phase=phase;session=new Session(nonce);navigation=UUID.fromString(nonce);
        vault=AndroidCatalog.open(root,true,LEGACY_DERIVED,CBR_PACK);store=NormalizedStateStore.open(root,p->{},LEGACY_DERIVED,CBR_PACK);if(DERIVED_TRANSCRIPT)store.enableTranscript();if(LARGE_SELECTED&&"cbz".equals(LargeComicProfile.KIND))store.enableComicIndex();blobs=new NativeBlobPort(root,vault,CBR_PACK?new CbrPackPolicy():LEGACY_DERIVED?new LegacyDerivedPolicy():new StrictDerivedPolicy(),p->{},()->revoked);
        authorityRoot=root;cbrPages=CBR_PACK?new CbrPageBridge(store,blobs,navigation,()->revoked):null;
        cbrPending=CBR_PACK?new CbrPendingStage(root):null;if(CBR_PACK){store.enableRemovals();vault.enableGc();store.enableRestores();}
        repo=new LogicalRepository(store,blobs,(token,operation,media)->{
            if(!operation.equals(authorizedOperation)||!media.equals(authorizedMedia)||!token.equals(authorizedToken)||(authorizedFixture==null&&authorizedCover==null&&authorizedPack==null)||revoked)throw new IOException("Unauthorized source");
            if(authorizedPack!=null){Path file=authorizedPack;authorizedPack=null;return ()->Files.newInputStream(file,LinkOption.NOFOLLOW_LINKS);}
            if(authorizedCover!=null){byte[] page=authorizedCover;authorizedCover=null;return ()->new ByteArrayInputStream(page);}
            Fixture fixture=authorizedFixture;authorizedFixture=null;return ()->open(fixture);
        });
        cbrRemoval=CBR_PACK?new CbrRemoval(root,store,repo,blobs):null;
    }
    private static void require(boolean ok,String message)throws IOException{if(!ok)throw new IOException(message);}
    private InputStream open(Fixture f)throws IOException{return f.selected==null?source.open(f.name):f.selected.takeForIngest();}
    private static String type(String name)throws IOException{
        if("legacy.txt".equals(name)||"new.txt".equals(name))return "txt";
        if("legacy.pdf".equals(name)||"new.pdf".equals(name))return "pdf";
        if("new.epub".equals(name))return "epub";
        if("new.cbz".equals(name))return "cbz";
        if("small4.cbr".equals(name)||"small5.cbr".equals(name))return "cbr";
        throw new IOException("Unlisted fixture");
    }
    private Fixture inspect(String name)throws IOException{
        String kind=type(name);
        try(InputStream in=source.open(name)){
            SourceProof proof=SourceProof.read(in,MAX_BYTES,()->revoked);
            return new Fixture(name,kind,proof.rawSha,(int)proof.size);
        }
    }
    private static UUID uuid(Object o)throws IOException{try{require(o instanceof String&&((String)o).matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"),"UUID");return UUID.fromString((String)o);}catch(IllegalArgumentException e){throw new IOException(e);}}
    private static String text(Object o,int max)throws IOException{require(o instanceof String&&((String)o).getBytes(java.nio.charset.StandardCharsets.UTF_8).length<=max,"String");return (String)o;}
    private static long whole(Object o,long max)throws IOException{require(o instanceof Number,"Number");long n=((Number)o).longValue();require(n>=0&&n<=max&&((Number)o).doubleValue()==n,"Integer");return n;}
    private static void arity(JSONArray a,int n)throws IOException{require(a.length()==n,"Arity");}
    private static JSONObject obj(Object o)throws IOException{require(o instanceof JSONObject,"Object");return (JSONObject)o;}
    private boolean strictGame(){return "actual-game".equals(phase);}
    private static void keys(JSONObject object,String... allowed)throws IOException{
        Set<String> names=new HashSet<>(Arrays.asList(allowed));Iterator<String> it=object.keys();while(it.hasNext())require(names.contains(it.next()),"Unknown fixture field");
    }
    private JSONObject projectedRecord(Book b)throws IOException,JSONException{
        JSONObject record=new JSONObject(b.legacyMetadata);if(b.refs.containsKey("comicPages")&&CBR_PACK){record.remove("cbrIndexSha");record.remove("cbrPageCount");}JSONArray path=new JSONArray();
        for(String item:b.collections)path.put(new JSONObject(item));
        if(path.length()>0||record.has("collectionPathOverride"))record.put("collectionPathOverride",path);
        text(record.toString(),MAX_RECORD);return record;
    }
    private JSONObject snapshot()throws IOException,JSONException{
        return snapshotOf(store.read());
    }
    private JSONObject snapshotOf(State s)throws IOException,JSONException{return projectSnapshot(s,true);}
    private JSONObject projectSnapshot(State s,boolean verifyMedia)throws IOException,JSONException{
        JSONArray rows=new JSONArray();
        if(s.mode==Mode.ACTIVE)for(Book b:s.books.values()){
            require(s.books.size()<=MAX_BOOKS,"Lab bound");
            Ref ref=b.refs.get("source");if(verifyMedia){require(blobs.verify(ref),"Missing referenced bytes");for(Ref derived:b.refs.values())if(derived!=ref)require(blobs.verify(derived),"Missing derived bytes");}
            JSONObject record=projectedRecord(b);
            JSONObject reader=new JSONObject(b.readerRecord);
            text(record.toString(),MAX_RECORD);text(reader.toString(),MAX_RECORD);
            rows.put(new JSONObject().put("record",record).put("page",b.page).put("size",ref.size).put("hash",ref.sha).put("reader",reader));
        }
        JSONObject result=new JSONObject().put("mode",s.mode.name()).put("revision",s.revision).put("digest",s.exportDigest==null?JSONObject.NULL:s.exportDigest).put("pending",s.pending.size()).put("books",rows).put("phase",phase);if(LEGACY_DERIVED&&s.mode==Mode.ACTIVE)result.put("activationReceipt",store.activationProof(s.revision));return result;
    }
    private static void strictMetadata(JSONObject record,Fixture f)throws IOException,JSONException{
        keys(record,"title","format","metadata","warnings","contentHash","entryId","incarnation","identityVersion","pdfKey","textKey","comicKey","hasStructure","collectionPathOverride","legacyReaderIdentity","coverFront","coverFrontColor","coverFrontKind","coverFrontHash","coverFrontSize","coverFrontSourceHash","coverFrontSourcePage","sourceRepresentation","legacyDerivedHash");
        require(whole(record.get("identityVersion"),1)==1,"Identity version");
        String expected=LARGE_SELECTED&&f.size==LARGE_SIZE?LargeComicProfile.TITLE:"cbr".equals(f.kind)?("small4.cbr".equals(f.name)?"QA RAR4":"QA RAR5"):"epub".equals(f.kind)?"QA EPUB reflow":f.name.substring(0,f.name.lastIndexOf('.'))+("pdf".equals(f.kind)?" PDF fixture":"");
        require(expected.equals(text(record.get("title"),200)),"Fixture title mismatch");
        JSONObject metadata=obj(record.get("metadata"));keys(metadata,"pages","title","author","language","chapters","direction","series","writer");
        if("pdf".equals(f.kind)){
            boolean large=LARGE_SELECTED&&f.size==LARGE_SIZE&&LargeComicProfile.KIND.equals(f.kind);
            int count=large?LargeComicProfile.PAGES:2;require(whole(metadata.get("pages"),count)==count&&(large?"":expected).equals(text(metadata.get("title"),200)),"PDF metadata mismatch");
            for(String name:new String[]{"author","language"})if(metadata.has(name))require(text(metadata.get(name),200).isEmpty(),"Unexpected synthetic metadata");
        }else if("epub".equals(f.kind)){
            require(metadata.length()==4&&expected.equals(text(metadata.get("title"),200))&&"BookHaven Lab".equals(text(metadata.get("author"),200))&&"es".equals(text(metadata.get("language"),36))&&whole(metadata.get("chapters"),2)==2,"Exact reflow EPUB metadata required");
        }else if("cbz".equals(f.kind)){if(LARGE_SELECTED&&f.size==LARGE_SIZE)validateLargeMetadata(metadata);else require(metadata.length()==3&&whole(metadata.get("pages"),2)==2&&text(metadata.get("author"),200).isEmpty()&&"ltr".equals(text(metadata.get("direction"),8)),"Exact CBZ metadata required");}
        else if("cbr".equals(f.kind)){if(CBR_PACK&&f.size==LARGE_SIZE)validateLargeMetadata(metadata);else require(metadata.length()==5&&whole(metadata.get("pages"),2)==2&&text(metadata.get("author"),200).isEmpty()&&"ltr".equals(text(metadata.get("direction"),8))&&"Fixture".equals(text(metadata.get("series"),140))&&expected.equals(text(metadata.get("title"),200)),"Exact CBR metadata required");}
        else require(metadata.length()==0,"Unexpected TXT metadata");
        Object warns=record.get("warnings");require(warns instanceof JSONArray,"Warning schema");JSONArray warnings=(JSONArray)warns;
        require(warnings.length()<=8,"Warning bound");for(int i=0;i<warnings.length();i++)text(warnings.get(i),384);
        if(record.has("hasStructure"))require(record.get("hasStructure") instanceof Boolean,"Structure flag");
    }
    private static void validateLargeMetadata(JSONObject metadata)throws IOException,JSONException{
        require(metadata.length()==6&&whole(metadata.get("pages"),LargeComicProfile.PAGES)==LargeComicProfile.PAGES&&LargeComicProfile.TITLE.equals(metadata.get("title"))&&LargeComicProfile.SERIES.equals(metadata.get("series"))&&LargeComicProfile.WRITER.equals(metadata.get("writer"))&&LargeComicProfile.WRITER.equals(metadata.get("author"))&&"ltr".equals(metadata.get("direction")),"Large fixture metadata mismatch");
    }
    private static void distinctBook(Set<UUID> ids,Set<String> contents,Book book)throws IOException{
        Ref source=book.refs.get("source");require(ids.add(book.id)&&ids.add(book.incarnation)&&contents.add(source.sha),"Duplicate fixture identity/content");for(Ref ref:book.refs.values())require(ids.add(ref.id),"Duplicate fixture media identity");
    }
    private Book book(JSONObject record,Fixture fixture,int page)throws IOException,JSONException {
        if(strictGame())strictMetadata(record,fixture);
        require(!record.has("sourceRepresentation")&&!record.has("legacyDerivedHash")||LEGACY_DERIVED&&"legacy-derived-v1".equals(record.optString("sourceRepresentation"))&&record.optString("legacyDerivedHash").matches("[0-9a-f]{64}"),"Representation profile mismatch");
        text(record.toString(),MAX_RECORD);require(fixture.kind.equals("pdf")?page>=1&&page<=(LARGE_SELECTED&&fixture.size==LARGE_SIZE?LargeComicProfile.PAGES:2):(fixture.kind.equals("cbz")||fixture.kind.equals("cbr"))?page==0:page<=1200,"Source page bound");
        require((!record.has("content")||"".equals(record.opt("content")))&&(!record.has("structure")||record.isNull("structure"))&&!record.has("coverBack"),"Unsupported legacy refs");
        UUID id=uuid(record.get("entryId")),inc=uuid(record.get("incarnation"));
        String kind=text(record.get("format"),4);require(fixture.kind.equals(kind)&&fixture.fingerprint.equals(record.optString("contentHash")),"Source hash/kind mismatch");
        String key=kind.equals("pdf")?"pdfKey":(kind.equals("cbz")||kind.equals("cbr"))?"comicKey":"textKey";for(String other:new String[]{"pdfKey","comicKey","textKey"})if(!other.equals(key))require(!record.has(other),"Multiple sources");
        Ref ref=new Ref(uuid(record.get(key)),fixture.hash,kind,fixture.size);
        List<String> aliases=new ArrayList<>();if(record.has("legacyReaderIdentity")){String alias=text(record.get("legacyReaderIdentity"),512);if(strictGame())require(alias.equals(fixture.fingerprint)||alias.equals(ref.id.toString()),"Unsupported fixture alias");aliases.add(alias);}
        JSONArray path=record.optJSONArray("collectionPathOverride");require(!record.has("collectionPathOverride")||path!=null,"Collection path");List<String> collections=path==null?Collections.emptyList():collectionPath(path);
        Map<String,Ref> refs=new LinkedHashMap<>();refs.put("source",ref);Ref cover=coverRef(record,fixture);if(cover!=null){require(!cover.id.equals(ref.id)&&!cover.id.equals(id)&&!cover.id.equals(inc),"Cover identity collision");refs.put("coverFront",cover);}
        if(CBR_PACK&&"cbr".equals(fixture.kind)&&fixture.size==LARGE_SIZE){
            // Generated native witness properties read independently from renderer.
            UUID packId=UUID.nameUUIDFromBytes(("CBR-PACK:"+ref.id+":"+CbrPreparedProfile.PACK_SHA).getBytes(java.nio.charset.StandardCharsets.UTF_8));
            require(!packId.equals(ref.id)&&!packId.equals(id)&&!packId.equals(inc),"Pack collision");
            refs.put("comicPages",new Ref(packId,CbrPreparedProfile.PACK_SHA,CbrPack.KIND,CbrPreparedProfile.PACK_SIZE));
            JSONObject nativeRecord=new JSONObject(record.toString()).put("cbrIndexSha",CbrPreparedProfile.INDEX_SHA).put("cbrPageCount",LargeComicProfile.PAGES);
            return new Book(id,inc,text(record.get("title"),200),kind,aliases,collections,page,"{}",nativeRecord.toString(),refs);
        }
        return new Book(id,inc,text(record.get("title"),200),kind,aliases,collections,page,"{}",record.toString(),refs);
    }
    private Ref coverRef(JSONObject record,Fixture f)throws IOException,JSONException{
        boolean present=record.has("coverFront");for(String field:new String[]{"coverFrontColor","coverFrontKind","coverFrontHash","coverFrontSize","coverFrontSourceHash","coverFrontSourcePage"})require(record.has(field)==present,"Incomplete cover descriptor");
        if(!present)return null;
        require(DERIVED_COVER&&"new.cbz".equals(f.name)&&LabCoverSource.SOURCE_HASH.equals(f.hash)&&f.size==LabCoverSource.SOURCE_SIZE,"Cover profile denied");
        require("embedded".equals(text(record.get("coverFrontKind"),16))&&text(record.get("coverFrontColor"),7).matches("#[0-9a-fA-F]{6}")&&f.hash.equals(record.get("coverFrontSourceHash"))&&whole(record.get("coverFrontSourcePage"),1)==1,"Cover derivation witness");
        require(LabCoverSource.COVER_HASH.equals(record.get("coverFrontHash"))&&whole(record.get("coverFrontSize"),LabCoverSource.COVER_SIZE)==LabCoverSource.COVER_SIZE,"Cover page hash/size");
        return new Ref(uuid(record.get("coverFront")),LabCoverSource.COVER_HASH,"image/png",LabCoverSource.COVER_SIZE);
    }
    private void ingestDerived(long revision,UUID operation,Book book,Fixture f,UUID token)throws IOException{
        Ref cover=book.refs.get("coverFront");if(cover==null||blobs.verify(cover))return;
        try(InputStream supplied=open(f)){authorizedCover=LabCoverSource.read(supplied,f.hash,f.size);}
        authorizedFixture=null;authorizedMedia=cover.id;repo.ingest(revision,operation,cover.id,token);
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
        require(!"pdf".equals(b.format)||page>=1&&page<=graphicPageCount(b),"PDF fixture page bound");String reader=a.length()==5?readRecord(obj(a.get(4))):b.readerRecord;
        repo.progress(revision,entry,inc,page,reader);return snapshot();
    }
    private static JSONObject receiptJson(Receipt r)throws JSONException{
        return new JSONObject().put("opId",r.op.toString()).put("entryId",r.entry.toString()).put("incarnation",r.incarnation.toString()).put("revision",r.after).put("kind",r.kind);
    }
    private Object transcript(JSONArray a,boolean commit)throws IOException,JSONException{
        require(DERIVED_TRANSCRIPT&&strictGame(),"Transcript profile denied");arity(a,commit?8:6);
        long rev=whole(a.get(0),MAX_REVISION-2);UUID entry=uuid(a.get(1)),inc=uuid(a.get(2)),media=uuid(a.get(3));String hash=text(a.get(4),64);require(hash.matches("[0-9a-f]{64}"),"Source hash");int page=(int)whole(a.get(5),2);
        if(!commit)return store.transcriptRead(rev,entry,inc,media,hash,page);
        require(page>0,"Page required");return store.transcriptCommit(rev,entry,inc,media,hash,page,obj(a.get(6)),obj(a.get(7)));
    }
    private int graphicPageCount(Book b)throws IOException,JSONException{
        Ref source=b.refs.get("source");
        if(!LARGE_SELECTED||!LargeComicProfile.KIND.equals(b.format)||source.size!=LARGE_SIZE)return 2;
        require(b.representation==Representation.ORIGINAL&&LARGE_HASH.equals(source.sha)&&LargeComicProfile.KIND.equals(source.kind),"Large reader source identity");
        JSONObject record=projectedRecord(b);require(LARGE_FINGERPRINT.equals(record.optString("contentHash")),"Large reader fingerprint");
        if("cbz".equals(b.format)||CBR_PACK&&"cbr".equals(b.format))validateLargeMetadata(record.getJSONObject("metadata"));else require(whole(record.getJSONObject("metadata").get("pages"),LargeComicProfile.PAGES)==LargeComicProfile.PAGES,"PDF page count");return LargeComicProfile.PAGES;
    }
    private JSONObject readerDelta(JSONArray a)throws IOException,JSONException{return readerDelta(a,false);}
    private JSONObject readerDelta(JSONArray a,boolean projection)throws IOException,JSONException{
        arity(a,7);long rev=whole(a.get(0),MAX_REVISION-2);UUID entry=uuid(a.get(1)),inc=uuid(a.get(2)),op=uuid(a.get(6));int page=(int)whole(a.get(3),1200);
        String kind=text(a.get(4),8);Receipt request=new Receipt(op,entry,inc,rev,ReaderDelta.fingerprint(a),kind);
        Receipt already=repo.priorReceipt(request);if(already!=null)return receiptJson(already);
        Book b=live(rev,entry,inc);String reader=ReaderDelta.merge(b.readerRecord,b.format,page,kind,a.get(5),graphicPageCount(b));
        LogicalRepository.ProgressCommit commit=repo.progressCommit(request,page,reader,projection);
        JSONObject result=receiptJson(commit.receipt);
        if(projection&&commit.verifiedState!=null)result.put("projection",projectSnapshot(commit.verifiedState,false));
        return result;
    }
    private JSONObject projectedReaderDelta(JSONArray a)throws IOException,JSONException{
        try{return lab.bookhaven.LogicalOperationLock.run(authorityRoot,()->readerDelta(a,true));}
        catch(IOException|JSONException failure){throw failure;}
        catch(Exception failure){throw new IOException("Reader mutation projection unavailable",failure);}
    }
    private JSONObject move(JSONArray a)throws IOException,JSONException{
        arity(a,4);long rev=whole(a.get(0),MAX_REVISION-2);UUID entry=uuid(a.get(1)),inc=uuid(a.get(2));Book b=live(rev,entry,inc);
        require(a.get(3) instanceof JSONArray,"Collection path");List<String> path=collectionPath(a.getJSONArray(3));projectedRecord(b.move(path));
        repo.move(rev,entry,inc,path);return strictGame()?new JSONObject().put("entryId",entry.toString()).put("incarnation",inc.toString()).put("kind","move").put("revision",rev+1):snapshot();
    }
    private JSONObject read(JSONArray a)throws IOException,JSONException{
        require(a.length()==3||a.length()==4,"Read arity");long rev=whole(a.get(0),MAX_REVISION-2);UUID entry=uuid(a.get(1)),media=uuid(a.get(a.length()-1));State current=store.read();Book b=current.books.get(entry);
        require(current.mode==Mode.ACTIVE&&current.revision==rev&&current.pending.isEmpty()&&b!=null,"Stale read");
        if(a.length()==4)require(b.incarnation.equals(uuid(a.get(2))),"Stale read incarnation");
        Ref ref=b.refs.get("source");if(!ref.id.equals(media)){ref=b.refs.get("coverFront");require(DERIVED_COVER&&ref!=null&&ref.id.equals(media),"Unlisted derived read");}UUID token=repo.readCapability(rev,entry,media,session);return new JSONObject().put("token",token.toString()).put("size",ref.size);
    }
    private boolean sourceRangeCurrent(SourceRangeSession.Owner owner,Book expected,Ref ref)throws IOException{
        return !revoked&&store.sourceOwnerCurrent(owner,expected,ref)&&!revoked;
    }
    private Book admitSourceOwner(SourceRangeSession.Owner owner)throws IOException{
        State state=store.read();Book book=state.books.get(owner.entry);
        require(!revoked&&state.mode==Mode.ACTIVE&&state.revision==owner.revision&&state.pending.isEmpty()&&book!=null&&book.incarnation.equals(owner.incarnation)&&book.refs.get("source").id.equals(owner.media),"Stale source owner");
        return book;
    }
    private Object comicIndex(JSONArray a,boolean write)throws IOException,JSONException{
        arity(a,write?5:4);require(LARGE_SELECTED&&"cbz".equals(LargeComicProfile.KIND),"Comic index unavailable");
        SourceRangeSession.Owner owner=new SourceRangeSession.Owner(navigation,uuid(a.get(1)),uuid(a.get(2)),uuid(a.get(3)),whole(a.get(0),MAX_REVISION-2));
        Book b=admitSourceOwner(owner);require(graphicPageCount(b)==LargeComicProfile.PAGES,"Exact comic index source");Ref ref=b.refs.get("source");
        if(write){require(a.get(4) instanceof JSONObject,"Comic index object");return store.comicIndexWrite(owner,b,ref,a.getJSONObject(4));}
        return store.comicIndexRead(owner,b,ref);
    }
    private JSONObject openSourceRange(JSONArray a)throws IOException,JSONException{
        arity(a,4);require(NATIVE_SOURCE_RANGES,"Range source unavailable");
        SourceRangeSession.Owner owner=new SourceRangeSession.Owner(navigation,uuid(a.get(1)),uuid(a.get(2)),uuid(a.get(3)),whole(a.get(0),MAX_REVISION-2));
        Book book=admitSourceOwner(owner);Ref ref=book.refs.get("source");
        RangeBinding prior=rangeSource.get();if(prior!=null){require(prior.owner.same(owner),"Range source busy");return sourceRangeDescriptor(prior,projectedRecord(book).getString("contentHash"));}
        require(book.representation==Representation.ORIGINAL&&("cbz".equals(book.format)||LARGE_SELECTED&&"pdf".equals(LargeComicProfile.KIND)&&"pdf".equals(book.format)&&ref.size==LARGE_SIZE&&LARGE_HASH.equals(ref.sha)),"Original range source required");
        VerifiedRangeReader reader=blobs.openVerifiedRead(ref);
        try{
            require(reader.proof.fingerprint.equals(projectedRecord(book).get("contentHash"))&&sourceRangeCurrent(owner,book,ref),"Content identity mismatch");
            RangeBinding binding=new RangeBinding(new SourceRangeSession(owner,reader,caller->sourceRangeCurrent(caller,book,ref),System::nanoTime,RANGE_METRICS?VerticalStoragePort::rangeMetric:null),owner,ref);
            require(rangeSource.compareAndSet(null,binding),"Range source busy");if(revoked){closeSourceRange();throw new IOException("Source owner closed");}
            return sourceRangeDescriptor(binding,reader.proof.fingerprint);
        }catch(IOException|JSONException|RuntimeException failure){reader.close();throw failure;}
    }
    private static void rangeMetric(SourceRangeSession.ReadMetrics value){
        android.util.Log.i("BH_RANGE_METRIC","requested="+value.requested+" bytes="+value.bytes+" calls="+value.calls+" authNs="+value.authorizationNanos+" ioNs="+value.ioNanos);
    }
    private JSONObject sourceRangeDescriptor(RangeBinding binding,String fingerprint)throws JSONException{
        return new JSONObject().put("handle",binding.handle.toString()).put("size",binding.ref.size).put("rawSha",binding.ref.sha).put("fingerprint",fingerprint);
    }
    private JSONObject issueSourceRange(JSONArray a)throws IOException,JSONException{
        arity(a,7);RangeBinding binding=rangeSource.get();require(NATIVE_SOURCE_RANGES&&binding!=null&&uuid(a.get(0)).equals(binding.handle),"Unknown range source");
        SourceRangeSession.Owner owner=new SourceRangeSession.Owner(navigation,uuid(a.get(2)),uuid(a.get(3)),uuid(a.get(4)),whole(a.get(1),MAX_REVISION-2));
        SourceRangeSession.Grant grant=binding.source.issue(owner,whole(a.get(5),SourceProof.SOURCE_LIMIT),(int)whole(a.get(6),VerifiedRangeReader.MAX_RANGE));
        return new JSONObject().put("token",grant.token.toString()).put("size",binding.ref.size);
    }
    private RangeResponse readSourceRange(String method,String url,boolean mainFrame,String header)throws IOException{
        require(NATIVE_SOURCE_RANGES&&!mainFrame&&"GET".equals(method)&&url.matches("https://appassets\\.androidplatform\\.net/__native_range/[a-f0-9-]{36}"),"Source range route denied");
        require(header!=null&&header.matches("bytes=[0-9]{1,10}-[0-9]{1,10}"),"Source range header");
        int dash=header.indexOf('-');long start=Long.parseLong(header.substring(6,dash)),end=Long.parseLong(header.substring(dash+1));
        require(end>=start&&end-start<VerifiedRangeReader.MAX_RANGE,"Source range bound");
        RangeBinding binding=rangeSource.get();require(binding!=null,"Closed range source");
        int length=(int)(end-start+1);InputStream stream=binding.source.consume(binding.owner,uuid(url.substring(url.lastIndexOf('/')+1)),start,length);
        return new RangeResponse(binding.ref,start,length,stream);
    }
    private void closeSourceRange()throws IOException{
        RangeBinding binding=rangeSource.getAndSet(null);if(binding!=null)binding.source.close();
    }
    private boolean cancelSourceRange(JSONArray a)throws IOException,JSONException{
        arity(a,4);require(NATIVE_SOURCE_RANGES,"Range source unavailable");
        SourceRangeSession.Owner owner=new SourceRangeSession.Owner(navigation,uuid(a.get(1)),uuid(a.get(2)),uuid(a.get(3)),whole(a.get(0),MAX_REVISION-2));
        RangeBinding binding=rangeSource.get();if(binding==null)return true;
        require(binding.owner.same(owner),"Cancel range owner mismatch");if(rangeSource.compareAndSet(binding,null))binding.source.close();return true;
    }
    private boolean closeSourceRange(JSONArray a)throws IOException,JSONException{
        arity(a,1);RangeBinding binding=rangeSource.get();require(NATIVE_SOURCE_RANGES&&binding!=null&&binding.handle.equals(uuid(a.get(0))),"Unknown source handle");if(rangeSource.compareAndSet(binding,null))binding.source.close();return true;
    }
    private void legacyAdmission()throws IOException{
        State s=store.read();require(LEGACY_DERIVED&&strictGame()&&(s.mode==Mode.EMPTY||s.mode==Mode.SHADOW)&&s.pending.isEmpty(),"Legacy migration closed");
    }
    private LegacyUpload.Descriptor descriptor(JSONObject record,int size,String digest)throws IOException,JSONException{
        String format=text(record.get("format"),4);String key="epub".equals(format)?"textKey":"comicKey";
        require("legacy-derived-v1".equals(record.get("sourceRepresentation"))&&digest.equals(record.get("legacyDerivedHash")),"Representation witness");
        return new LegacyUpload.Descriptor(uuid(record.get("entryId")),uuid(record.get("incarnation")),uuid(record.get(key)),format,text(record.get("contentHash"),64),digest,size);
    }
    private Object legacyBegin(JSONArray a)throws IOException,JSONException{
        legacyAdmission();arity(a,3);JSONObject record=obj(a.get(0));int size=(int)whole(a.get(1),LegacyUpload.LIMIT);String digest=text(a.get(2),64);
        return legacyUpload.begin(descriptor(record,size,digest)).toString();
    }
    private Object legacyChunk(JSONArray a)throws IOException,JSONException{
        legacyAdmission();arity(a,3);return legacyUpload.append(uuid(a.get(0)),(int)whole(a.get(1),LegacyUpload.LIMIT),text(a.get(2),LegacyUpload.CHUNK*2));
    }
    private Object legacyFinish(JSONArray a)throws IOException,JSONException{
        legacyAdmission();arity(a,1);legacyUpload.finish(uuid(a.get(0)),(d,raw)->{
            JSONObject doc=LegacyDerivedPolicy.validateBytes(raw);
            if(!d.entry.toString().equals(doc.optString("entryId"))||!d.incarnation.toString().equals(doc.optString("incarnation"))||!d.format.equals(doc.optString("originalFormat"))||!d.historicalHash.equals(doc.optString("historicalHash")))throw new IOException("Payload owner/provenance mismatch");
        });return true;
    }
    private Book legacyBook(JSONObject row,Fixture fixture)throws IOException,JSONException{
        keys(row,"fixture","record","page","reader","size","derivedHash");JSONObject record=obj(row.get("record"));int size=(int)whole(row.get("size"),LegacyUpload.LIMIT);String digest=text(row.get("derivedHash"),64);
        LegacyUpload.Descriptor d=descriptor(record,size,digest);require(d.historicalHash.equals(fixture.hash)&&d.format.equals(fixture.kind),"Historical fixture mismatch");
        JSONObject base=new JSONObject(record.toString());for(String field:new String[]{"coverFront","coverFrontKind","coverFrontColor","coverBack","coverBackKind","coverBackColor","legacyCoverManifest"})base.remove(field);
        Book original=book(base,fixture,(int)whole(row.get("page"),1200));JSONObject reader=obj(row.get("reader"));String kind=fixture.kind.equals("epub")?"text":"graphic";
        require(reader.length()==1&&reader.has(kind),"Legacy reader kind");String readerRecord=ReaderDelta.merge("{}",fixture.kind,original.page,kind,reader.get(kind));
        List<String> aliases=new ArrayList<>(original.aliases);if(!aliases.contains(d.historicalHash))aliases.add(d.historicalHash);
        return new Book(original.id,original.incarnation,original.title,original.format,aliases,original.collections,original.page,readerRecord,record.toString(),Collections.singletonMap("source",new Ref(d.media,d.derivedHash,LEGACY_DERIVED_KIND,d.size)));
    }
    private void verifyLegacyCovers(JSONObject record,JSONObject payload,Set<UUID> ids)throws IOException,JSONException{
        JSONObject covers=payload.optJSONObject("covers"),manifest=record.optJSONObject("legacyCoverManifest");int count=0;
        for(String role:new String[]{"front","back"}){
            String field="front".equals(role)?"coverFront":"coverBack";boolean present=record.has(field);require(record.has(field+"Color")==present&&record.has(field+"Kind")==present,"Cover metadata completeness");
            if(!present)continue;count++;UUID key=uuid(record.get(field));require(ids.add(key)&&"assigned".equals(record.get(field+"Kind"))&&text(record.get(field+"Color"),7).matches("#[a-fA-F0-9]{6}"),"Legacy cover identity");
            require(covers!=null&&manifest!=null,"Missing legacy cover bytes");JSONObject actual=covers.getJSONObject(role),witness=manifest.getJSONObject(role);require(witness.length()==3&&key.toString().equals(actual.get("key"))&&key.toString().equals(witness.get("key"))&&actual.get("sha256").equals(witness.get("sha256"))&&actual.getInt("size")==witness.getInt("size"),"Cover witness mismatch");
        }
        require(count==0?covers==null&&manifest==null:covers.length()==count&&manifest.length()==count,"Unexpected legacy cover");
    }
    private JSONObject legacyShadow(JSONArray rows)throws IOException,JSONException{
        legacyAdmission();require(rows.length()==4,"Exact four derived fixtures");List<Book> books=new ArrayList<>();Map<UUID,byte[]> payloads=new LinkedHashMap<>();Set<String> names=new HashSet<>(),hashes=new HashSet<>();Set<UUID> ids=new HashSet<>();
        try{
            for(int i=0;i<rows.length();i++){JSONObject row=obj(rows.get(i));String name=text(row.get("fixture"),16);require(Arrays.asList("new.cbz","small4.cbr","small5.cbr","new.epub").contains(name)&&names.add(name),"Legacy fixture set");Fixture f=inspect(name);Book b=legacyBook(row,f);distinctBook(ids,hashes,b);books.add(b);LegacyUpload.Descriptor d=descriptor(obj(row.get("record")),(int)whole(row.get("size"),LegacyUpload.LIMIT),text(row.get("derivedHash"),64));byte[] raw=legacyUpload.verified(d);verifyLegacyCovers(obj(row.get("record")),LegacyDerivedPolicy.validateBytes(raw),ids);payloads.put(d.media,raw);}
            LegacyExport export=new LegacyExport(books);repo.prepareShadow(export);for(Map.Entry<UUID,byte[]> payload:payloads.entrySet())repo.copyShadow(export.digest,payload.getKey(),()->new ByteArrayInputStream(payload.getValue()));
            return new JSONObject().put("digest",export.digest).put("mode","SHADOW").put("count",books.size());
        }finally{legacyUpload.clear();}
    }
    private JSONObject shadow(JSONArray rows)throws IOException,JSONException{
        if(LEGACY_DERIVED)return legacyShadow(rows);
        require(strictGame()?rows.length()==2:rows.length()<=MAX_BOOKS,"Catalog bound");List<Book> books=new ArrayList<>();Map<UUID,Fixture> sources=new LinkedHashMap<>();
        Set<UUID> ids=new HashSet<>();Set<String> hashes=new HashSet<>(),names=new HashSet<>();
        for(int n=0;n<rows.length();n++){
            JSONObject r=obj(rows.get(n));require(strictGame()?r.length()==5:r.length()==3||r.length()==4,"Shadow schema");if(strictGame())keys(r,"fixture","record","page","reader","size");
            Fixture f=inspect(text(r.get("fixture"),16));if(strictGame())require((f.name.equals("legacy.txt")||f.name.equals("legacy.pdf"))&&names.add(f.name)&&whole(r.get("size"),MAX_BYTES)==f.size,"Shadow fixture mismatch");Book book=book(obj(r.get("record")),f,(int)whole(r.get("page"),1200));
            if(r.has("reader")){
                JSONObject reader=obj(r.get("reader"));require(reader.length()<=1,"Unsupported fixture reader kinds");
                String kind=book.format.equals("pdf")?"graphic":"text";
                if(reader.length()>0){require(reader.has(kind),"Wrong fixture reader kind");book=book.progress(book.page,ReaderDelta.merge("{}",book.format,book.page,kind,reader.get(kind)));}
            }
            if(strictGame())distinctBook(ids,hashes,book);books.add(book);Fixture previous=sources.put(book.refs.get("source").id,f);require(previous==null||previous.hash.equals(f.hash),"Conflicting source");
        }
        LegacyExport export=new LegacyExport(books);repo.prepareShadow(export);
        for(Map.Entry<UUID,Fixture> s:sources.entrySet())repo.copyShadow(export.digest,s.getKey(),()->open(s.getValue()));
        return new JSONObject().put("digest",export.digest).put("mode","SHADOW").put("count",books.size());
    }
    private void validateShadow()throws IOException,JSONException{
        if(LEGACY_DERIVED){State derived=store.read();require(derived.mode==Mode.SHADOW&&derived.books.size()==4&&derived.pending.isEmpty(),"Derived shadow incomplete");for(Book b:derived.books.values())require(b.representation==Representation.LEGACY_DERIVED_V1&&blobs.verify(b.refs.get("source")),"Derived shadow source unavailable");return;}
        State current=store.read();require(current.mode==Mode.SHADOW&&current.books.size()==2&&current.pending.isEmpty(),"Exact shadow pair required");
        Set<UUID> ids=new HashSet<>();Set<String> hashes=new HashSet<>();Fixture txt=inspect("legacy.txt"),pdf=inspect("legacy.pdf");
        Set<String> names=new HashSet<>();
        for(Book stored:current.books.values()){
            Ref ref=stored.refs.get("source");Fixture f=ref.sha.equals(txt.hash)?txt:ref.sha.equals(pdf.hash)?pdf:null;
            require(f!=null&&names.add(f.name),"Unknown shadow source");
            Book verified=book(new JSONObject(stored.legacyMetadata),f,stored.page);
            JSONObject reader=new JSONObject(stored.readerRecord);String kind=f.kind.equals("pdf")?"graphic":"text";
            require(reader.length()<=1&&(reader.length()==0||reader.has(kind)),"Shadow reader mismatch");
            if(reader.length()>0)verified=verified.progress(verified.page,ReaderDelta.merge("{}",f.kind,verified.page,kind,reader.get(kind)));
            require(exactBook(stored,verified),"Shadow metadata mismatch");distinctBook(ids,hashes,stored);
        }
    }
    private void admitSource(Fixture f)throws IOException{
        if(selection==null)return;
        require(strictGame()&&(f.name.equals("new.txt")||f.name.equals("new.pdf")||f.name.equals("new.epub")||f.name.equals("new.cbz")||f.name.equals("small4.cbr")||f.name.equals("small5.cbr")),"Only new SAF source");
        if(picker!=null&&selection.consume(f.name)){State selected=store.read();require(selected.mode==Mode.ACTIVE&&selected.pending.isEmpty()&&selected.revision==selectedRevision,"Selection revision changed");return;}
        if(picker==null&&selection.consume(f.name))return;
        State state=store.read();require(state.mode==Mode.ACTIVE&&state.pending.size()==1,"No selected SAF source");
        Ref ref=state.pending.values().iterator().next().refs.get("source");
        require(ref.sha.equals(f.hash)&&ref.size==f.size&&ref.kind.equals(f.kind),"Unrelated recovery source");
    }
    private static boolean exactBook(Book first,Book second)throws IOException{
        return new LegacyExport(Collections.singletonList(first)).digest.equals(new LegacyExport(Collections.singletonList(second)).digest);
    }
    /** Recover only the exact reserved synthetic source. No browser journal is authority. */
    private JSONObject pendingImport(JSONArray a)throws IOException,JSONException{
        arity(a,1);long rev=whole(a.get(0),MAX_REVISION-1);State s=store.read();
        require(strictGame()&&s.mode==Mode.ACTIVE&&s.revision==rev&&rev>0&&s.pending.size()==1&&s.books.size()<MAX_BOOKS,"No exact pending operation");
        Map.Entry<UUID,Book> operation=s.pending.entrySet().iterator().next();Book b=operation.getValue();Ref ref=b.refs.get("source");
        Fixture f=LARGE_SELECTED&&ref.size==LARGE_SIZE&&LargeComicProfile.KIND.equals(ref.kind)?new Fixture(LargeComicProfile.FIXTURE_NAME,LargeComicProfile.KIND,LARGE_HASH,LARGE_FINGERPRINT,LARGE_SIZE,null):"cbr".equals(ref.kind)?inspect(ref.sha.equals("ea39ef567139853449f2f9723beff8be452b04f0c9ed1e786e4753c9b3fc2a26")?"small4.cbr":"small5.cbr"):"cbz".equals(ref.kind)?(LARGE_SELECTED&&ref.size==LARGE_SIZE?new Fixture("new.cbz","cbz",LARGE_HASH,LARGE_FINGERPRINT,LARGE_SIZE,null):inspect("new.cbz")):"epub".equals(ref.kind)?inspect("new.epub"):"txt".equals(ref.kind)?inspect("new.txt"):"pdf".equals(ref.kind)?inspect("new.pdf"):null;
        require(f!=null&&ref.sha.equals(f.hash)&&ref.size==f.size&&ref.kind.equals(f.kind),"Pending source mismatch");
        if(CBR_PACK){RestoreRecord restoration=store.restore(operation.getKey());if(restoration!=null){require(!restoration.done&&restoration.before==rev-1&&restoration.newEntry.equals(b.id)&&restoration.newIncarnation.equals(b.incarnation),"Pending CBR restoration mismatch");Receipt removed=store.receipt(restoration.removal);Book old=s.retired.get(restoration.oldEntry);require(old!=null&&old.incarnation.equals(restoration.oldIncarnation)&&removed!=null,"Missing CBR retired authority");exactCbrMetadata(old,b);return cbrRestoreIntent(s,operation.getKey(),b,removed,restoration.before);}}
        JSONObject record=projectedRecord(b);require(exactBook(b,book(record,f,b.page)),"Pending metadata mismatch");
        Set<UUID> ids=new HashSet<>();Set<String> hashes=new HashSet<>();for(Book live:s.books.values())distinctBook(ids,hashes,live);distinctBook(ids,hashes,b);
        JSONObject before=snapshotOf(s);return new JSONObject().put("version",1).put("opId",operation.getKey().toString()).put("name",f.name).put("hash",ref.sha).put("size",ref.size).put("revision",rev-1).put("record",record).put("page",b.page).put("prior",before.getJSONArray("books"));
    }
    private Object importBook(JSONArray a,boolean resume)throws IOException,JSONException{
        if(!CBR_PACK)return importBookInside(a,resume);
        try{return lab.bookhaven.LogicalOperationLock.run(authorityRoot,()->importBookInside(a,resume));}
        catch(IOException|JSONException e){throw e;}catch(Exception e){throw new IOException("CBR import lock",e);}
    }
    private Object importBookInside(JSONArray a,boolean resume)throws IOException,JSONException{
        require(resume?a.length()==5:a.length()==4||a.length()==5,"Import arity");
        long rev=whole(a.get(0),MAX_REVISION-2);UUID token=uuid(a.get(2)),op=a.length()==5?uuid(a.get(4)):UUID.randomUUID();
        Fixture f=tickets.take(token);
        if(f.selected!=null)require(LARGE_SELECTED&&selectedLarge==f.selected&&token.equals(selectedLargeTicket)&&f.selected.revision==rev,"Selected import owner");
        State current=store.read();require(current.mode==Mode.ACTIVE&&current.books.size()<MAX_BOOKS,"Inactive or catalog full");
        Book b=book(obj(a.get(1)),f,(int)whole(a.get(3),1200));Ref ref=b.refs.get("source");
        if(resume){
            Book reserved=current.pending.get(op);
            require(current.revision==rev+1&&current.pending.size()==1&&reserved!=null&&exactBook(reserved,b),"Pending intent mismatch");
        }else{
            require(current.revision==rev&&current.pending.isEmpty(),"Stale or unresolved pending");
            if(strictGame()){Set<UUID> ids=new HashSet<>();Set<String> hashes=new HashSet<>();for(Book existing:current.books.values())distinctBook(ids,hashes,existing);distinctBook(ids,hashes,b);require(f.name.equals("new.txt")||f.name.equals("new.pdf")||f.name.equals("new.epub")||f.name.equals("new.cbz")||f.name.equals("small4.cbr")||f.name.equals("small5.cbr")||CBR_PACK&&f.name.equals("new.cbr"),"Only new fixture import");}
            if(CBR_PACK&&b.refs.containsKey("comicPages")){for(Book old:current.retired.values())require(!old.refs.get("source").sha.equals(f.hash),"Retired CBR requires exact restoration");require(preparedCbr!=null&&CbrPreparedProfile.exact(preparedCbr.built),"CBR prepared source");cbrPending.record(op,rev,b,preparedCbr);}
            repo.begin(rev,op,b);
        }
        authorizedOperation=op;authorizedMedia=ref.id;authorizedToken=token;authorizedFixture=f;
        try{if(!blobs.verify(ref))repo.ingest(rev+1,op,ref.id,token);ingestDerived(rev+1,op,b,f,token);if(CBR_PACK&&b.refs.containsKey("comicPages"))commitPreparedCbr(rev+1,op,b,token);else repo.commit(rev+1,op);}
        finally{authorizedFixture=null;authorizedCover=null;authorizedPack=null;authorizedOperation=authorizedMedia=authorizedToken=null;if(f.selected!=null)closeLargeSelection();}
        return snapshot();
    }
    private Book exactRetiredCbr(State state)throws IOException{
        Book candidate=null;
        for(Book old:state.retired.values()){
            Ref raw=old.refs.get("source"),pack=old.refs.get("comicPages");if(!LARGE_HASH.equals(raw.sha))continue;
            require("cbr".equals(old.format)&&raw.size==LARGE_SIZE&&old.refs.size()==2&&pack!=null&&CbrPreparedProfile.PACK_SHA.equals(pack.sha)&&CbrPreparedProfile.PACK_SIZE==pack.size,"Retired CBR metadata mismatch");
            Receipt receipt=store.removalForOwner(old.id,old.incarnation);if(store.restorationForRemoval(receipt.op)!=null)continue;
            require(candidate==null,"Ambiguous retired CBR owner");candidate=old;
        }
        return candidate;
    }
    private Book replacementCbr(Book old,UUID entry,UUID inc,UUID media)throws IOException,JSONException{
        JSONObject metadata=new JSONObject(old.legacyMetadata);metadata.put("entryId",entry.toString()).put("incarnation",inc.toString()).put("comicKey",media.toString());
        Ref prior=old.refs.get("source"),priorPack=old.refs.get("comicPages"),raw=new Ref(media,prior.sha,prior.kind,prior.size);
        Ref pack=new Ref(cbrPackIdentity(raw,priorPack),priorPack.sha,priorPack.kind,priorPack.size);
        Map<String,Ref> refs=new LinkedHashMap<>();refs.put("source",raw);refs.put("comicPages",pack);return new Book(entry,inc,old.title,old.format,old.aliases,old.collections,old.page,old.readerRecord,metadata.toString(),refs);
    }
    private void exactCbrMetadata(Book old,Book replacement)throws IOException{
        try{Book expected=replacementCbr(old,replacement.id,replacement.incarnation,replacement.refs.get("source").id);require(exactBook(expected,replacement),"Restored CBR canonical metadata mismatch");}
        catch(JSONException e){throw new IOException("Restored CBR metadata invalid",e);}
    }
    private void selectedCbrOwner(long revision,UUID ticket)throws IOException{
        require(CBR_PACK&&selectedLarge!=null&&ticket.equals(selectedLargeTicket)&&selectedLarge.revision==revision&&preparedCbr!=null&&CbrPreparedProfile.exact(preparedCbr.built),"Verified CBR selection required");
    }
    private JSONObject cbrRestoreIntent(State state,UUID operation,Book replacement,Receipt removed,long before)throws IOException,JSONException{
        Ref source=replacement.refs.get("source");return new JSONObject().put("version",2).put("opId",operation.toString()).put("name",LargeComicProfile.FIXTURE_NAME).put("hash",source.sha).put("size",source.size).put("revision",before).put("record",projectedRecord(replacement)).put("page",replacement.page).put("reader",new JSONObject(replacement.readerRecord)).put("prior",snapshotOf(state).getJSONArray("books")).put("removal",removed.op.toString()).put("oldEntry",removed.entry.toString()).put("oldIncarnation",removed.incarnation.toString());
    }
    private Object quoteCbrRestore(JSONArray a)throws IOException,JSONException{
        arity(a,6);long rev=whole(a.get(0),MAX_REVISION-2);selectedCbrOwner(rev,uuid(a.get(1)));UUID op=uuid(a.get(2));State state=store.read();
        require(state.mode==Mode.ACTIVE&&state.revision==rev&&state.pending.isEmpty()&&store.restore(op)==null&&store.receipt(op)==null,"CBR restore quote stale");
        Book old=exactRetiredCbr(state);if(old==null)return JSONObject.NULL;
        Book replacement=replacementCbr(old,uuid(a.get(3)),uuid(a.get(4)),uuid(a.get(5)));Receipt removed=store.removalForOwner(old.id,old.incarnation);
        return cbrRestoreIntent(state,op,replacement,removed,rev);
    }
    private JSONObject restoreSelectedCbr(JSONArray a)throws IOException,JSONException{
        try{return lab.bookhaven.LogicalOperationLock.run(authorityRoot,()->restoreSelectedCbrInside(a));}
        catch(IOException|JSONException e){throw e;}catch(Exception e){throw new IOException("CBR restore lock",e);}
    }
    private JSONObject restoreSelectedCbrInside(JSONArray a)throws IOException,JSONException{
        arity(a,9);long rev=whole(a.get(0),MAX_REVISION-2);UUID ticket=uuid(a.get(1)),op=uuid(a.get(2));selectedCbrOwner(rev,ticket);
        Fixture f=tickets.take(ticket);require(f.selected==selectedLarge&&LARGE_HASH.equals(f.hash)&&LARGE_SIZE==f.size,"Exact restoration source");
        try{
        State state=store.read();require(state.mode==Mode.ACTIVE&&state.revision==rev&&state.pending.isEmpty()&&state.books.size()<MAX_BOOKS,"CBR restore stale");
        Book old=exactRetiredCbr(state);require(old!=null&&old.id.equals(uuid(a.get(7)))&&old.incarnation.equals(uuid(a.get(8))),"CBR restore old owner");
        Receipt removal=store.removalForOwner(old.id,old.incarnation);require(removal.op.equals(uuid(a.get(6))),"CBR restore receipt mismatch");
        Book replacement=replacementCbr(old,uuid(a.get(3)),uuid(a.get(4)),uuid(a.get(5)));Ref raw=replacement.refs.get("source");
        cbrPending.record(op,rev,replacement,preparedCbr);repo.beginCbrRestore(rev,op,removal,replacement,this::exactCbrMetadata);
        authorizedOperation=op;authorizedMedia=raw.id;authorizedToken=ticket;authorizedFixture=f;
        if(!blobs.verify(raw))repo.ingest(rev+1,op,raw.id,ticket);commitPreparedCbr(rev+1,op,replacement,ticket);return snapshot();}
        finally{authorizedFixture=null;authorizedPack=null;authorizedOperation=authorizedMedia=authorizedToken=null;closeLargeSelection();}
    }
    private JSONObject cbrRestoreReceipt(JSONArray a)throws IOException,JSONException{
        arity(a,1);require(CBR_PACK,"CBR restore disabled");RestoreRecord receipt=store.restore(uuid(a.get(0)));require(receipt!=null&&receipt.done&&"cbr".equals(receipt.kind),"CBR restore receipt unavailable");
        Book live=store.read().books.get(receipt.newEntry);require(live!=null&&live.incarnation.equals(receipt.newIncarnation)&&live.refs.get("source").id.equals(receipt.media),"CBR restore owner retired");
        return new JSONObject().put("kind","cbr-restore").put("opId",receipt.op.toString()).put("removal",receipt.removal.toString()).put("oldEntry",receipt.oldEntry.toString()).put("oldIncarnation",receipt.oldIncarnation.toString()).put("entryId",receipt.newEntry.toString()).put("incarnation",receipt.newIncarnation.toString()).put("media",receipt.media.toString()).put("revision",receipt.before+2).put("hash",receipt.sha).put("size",receipt.size);
    }
    private Object cbrRemove(JSONArray a,boolean collect)throws IOException,JSONException{
        require(CBR_PACK,"CBR removal profile denied");arity(a,collect?3:4);
        long rev=whole(a.get(0),MAX_REVISION-2);UUID entry=uuid(a.get(1)),inc=uuid(a.get(2));
        try{return collect?cbrRemoval.collect(rev,entry,inc):receiptJson(cbrRemoval.remove(rev,entry,inc,uuid(a.get(3))));}
        catch(IOException|JSONException e){throw e;}catch(Exception e){throw new IOException("CBR removal authority",e);}
    }
    private JSONObject resumeCbrPending(JSONArray a)throws IOException,JSONException{
        require(CBR_PACK,"CBR profile denied");arity(a,2);
        long rev=whole(a.get(0),MAX_REVISION-2);UUID op=uuid(a.get(1));
        try{return lab.bookhaven.LogicalOperationLock.run(authorityRoot,()->{
            State state=store.read();require(state.mode==Mode.ACTIVE&&state.revision==rev&&state.pending.size()==1,"CBR pending revision");
            Book pending=state.pending.get(op);require(pending!=null&&pending.refs.containsKey("comicPages"),"CBR exact pending owner");
            Ref raw=pending.refs.get("source");require(blobs.verify(raw),"Original source must be reselected; no automatic source read");
            CbrPackPreparer.Prepared prepared=cbrPending.recover(op,rev-1,pending);require(CbrPreparedProfile.exact(prepared.built),"Recovered pack proof");
            preparedCbr=prepared;UUID token=UUID.randomUUID();authorizedOperation=op;authorizedToken=token;
            try{commitPreparedCbr(rev,op,pending,token);return snapshot();}
            finally{authorizedOperation=authorizedMedia=authorizedToken=null;authorizedPack=null;preparedCbr=null;}
        });}catch(IOException|JSONException e){throw e;}catch(Exception e){throw new IOException("CBR recovery lock",e);}
    }
    private void commitPreparedCbr(long rev,UUID op,Book book,UUID token)throws IOException{
        CbrPackPreparer.Prepared prepared=preparedCbr;Ref source=book.refs.get("source"),pack=book.refs.get("comicPages");
        require(prepared!=null&&pack.sha.equals(prepared.built.packSha)&&pack.size==prepared.built.index.packSize,"Prepared pack intent mismatch");
        if(!blobs.verify(pack)){authorizedFixture=null;authorizedMedia=pack.id;authorizedPack=prepared.file;repo.ingest(rev,op,pack.id,token);}
        CbrCommitProof proof=b->{
            require(blobs.verify(source)&&blobs.verify(pack),"Pack refs unavailable");
            try(CbrPackLease lease=blobs.openCbrPack(pack,new CbrPack.Source(source.sha,source.size),prepared.built.index.digest,()->!revoked)){
                require(lease.index.pages.size()==prepared.built.index.pages.size(),"Pack index witness");
            }
        };
        RestoreRecord restoration=store.restore(op);if(restoration!=null)repo.commitCbrRestore(restoration,this::exactCbrMetadata,proof);else repo.commitCbrPack(rev,op,book,proof);
    }
    private boolean selectedRangeCurrent(UUID request,long rev)throws IOException{
        if(revoked||!store.selectionRevisionCurrent(rev))return false;
        picker.checkRangeStream(request,LargeComicProfile.FIXTURE_NAME);return !revoked;
    }
    private JSONObject startLargeSelection(UUID request,long rev)throws IOException,JSONException{
        require(LARGE_SELECTED&&selectedLarge==null&&largePreparation==null,"Large selection busy");
        picker.startRanges(request,LargeComicProfile.FIXTURE_NAME);LargePreparation prep=new LargePreparation(request,rev);largePreparation=prep;
        largeWork.execute(()->prepareLarge(prep));return new JSONObject().put("status","PENDING");
    }
    private void prepareLarge(LargePreparation prep){
        SelectedRangeSession selected=null;
        try{
            InputStream in=source.open(LargeComicProfile.FIXTURE_NAME);
            if(!(in instanceof FileInputStream)){in.close();throw new IOException("Seekable descriptor required");}
            VerifiedRangeReader reader=new VerifiedRangeReader(((FileInputStream)in).getChannel(),in::close,LARGE_HASH,LARGE_SIZE,()->revoked||prep.cancelled);
            try{
                require(LARGE_FINGERPRINT.equals(reader.proof.fingerprint)&&selectedRangeCurrent(prep.request,prep.revision),"Selected source proof");
                if(CBR_PACK){
                    CbrPackPreparer.Prepared prepared=cbrPreparer.prepare((FileInputStream)in,new CbrPack.Source(reader.proof.rawSha,reader.proof.size),()->revoked||prep.cancelled);
                    require(CbrPreparedProfile.exact(prepared.built)&&prepared.built.index.pages.size()==LargeComicProfile.PAGES&&selectedRangeCurrent(prep.request,prep.revision),"CBR source/pages retired");
                    preparedCbr=prepared;
                }
                selected=new SelectedRangeSession(prep.request,prep.revision,reader,this::selectedRangeCurrent,System::nanoTime);
                synchronized(this){require(!revoked&&!prep.cancelled&&largePreparation==prep,"Selection preparation retired");selectedLarge=selected;selected=null;}
            }catch(IOException|RuntimeException failure){reader.close();throw failure;}
        }catch(IOException|RuntimeException failure){prep.error=new IOException("Large source preparation failed",failure);}
        finally{if(selected!=null)try{selected.close();}catch(IOException ignored){}}
    }
    private JSONObject preparedLarge(UUID request)throws IOException,JSONException{
        LargePreparation prep=largePreparation;require(prep!=null&&prep.request.equals(request),"Selection preparation owner");
        if(prep.error!=null){closeLargeSelection();throw prep.error;}
        SelectedRangeSession selected=selectedLarge;if(selected==null)return new JSONObject().put("status","PENDING");
        require(!prep.cancelled&&selectedRangeCurrent(request,prep.revision),"Selection preparation stale");
        largePreparation=null;
        return new JSONObject().put("status","READY_RANGE").put("name",LargeComicProfile.FIXTURE_NAME).put("kind",LargeComicProfile.KIND).put("request",request.toString()).put("handle",selected.handle.toString()).put("revision",prep.revision).put("size",selected.reader.proof.size).put("hash",selected.reader.proof.rawSha).put("fingerprint",selected.reader.proof.fingerprint);
    }
    private JSONObject startLargeImport(JSONArray a)throws IOException,JSONException{return startLargeImport(a,false);}
    private JSONObject startLargeImport(JSONArray a,boolean restore)throws IOException,JSONException{
        arity(a,restore?9:5);UUID op=uuid(a.get(restore?2:4)),ticket=uuid(a.get(restore?1:2));if(restore)require(CBR_PACK,"CBR restore disabled");
        require(LARGE_SELECTED&&largeImport==null&&selectedLarge!=null&&ticket.equals(selectedLargeTicket),"Large import admission");
        LargeImport job=new LargeImport(op,new JSONArray(a.toString()));largeImport=job;
        largeWork.execute(()->{try{job.result=restore?restoreSelectedCbr(job.args):(JSONObject)importBook(job.args,false);}catch(Exception failure){job.error=failure;}});
        return new JSONObject().put("status","PENDING").put("opId",op.toString());
    }
    private JSONObject pollLargeImport(JSONArray a)throws IOException,JSONException{
        arity(a,1);LargeImport job=largeImport;require(job!=null&&job.operation.equals(uuid(a.get(0))),"Large import owner");
        if(job.error!=null){largeImport=null;throw new IOException("Large import uncertain",job.error);}
        JSONObject result=job.result;if(result==null)return new JSONObject().put("status","PENDING").put("opId",job.operation.toString());
        largeImport=null;return new JSONObject().put("status","COMMITTED").put("opId",job.operation.toString()).put("snapshot",result);
    }
    private JSONObject issueSelectedRange(JSONArray a)throws IOException,JSONException{
        arity(a,5);SelectedRangeSession selected=selectedLarge;require(LARGE_SELECTED&&selected!=null&&selected.handle.equals(uuid(a.get(0))),"Selected range handle");
        SelectedRangeSession.Grant grant=selected.issue(uuid(a.get(1)),whole(a.get(2),MAX_REVISION),whole(a.get(3),SourceProof.SOURCE_LIMIT),(int)whole(a.get(4),VerifiedRangeReader.MAX_RANGE));
        return new JSONObject().put("token",grant.token.toString()).put("size",selected.reader.proof.size);
    }
    private RangeResponse largeSelectedRange(String method,String url,boolean mainFrame,String header)throws IOException{
        SelectedRangeSession selected=selectedLarge;
        require(LARGE_SELECTED&&selected!=null&&!mainFrame&&"GET".equals(method)&&url.matches("https://appassets\\.androidplatform\\.net/__native_selected_range/[a-f0-9-]{36}")&&header!=null&&header.matches("bytes=[0-9]+-[0-9]+"),"Selected range route denied");
        String[] bounds=header.substring(6).split("-");long start=Long.parseLong(bounds[0]),end=Long.parseLong(bounds[1]);
        require(start>=0&&end>=start&&end<selected.reader.proof.size&&end-start<VerifiedRangeReader.MAX_RANGE,"Selected range bounds");
        int length=(int)(end-start+1);UUID token=uuid(url.substring(url.lastIndexOf('/')+1));
        // Ephemeral request identity here is only the response descriptor; no catalog Ref is inserted.
        Ref response=new Ref(selected.request,selected.reader.proof.rawSha,LargeComicProfile.KIND,selected.reader.proof.size);
        return new RangeResponse(response,start,length,selected.consume(token,start,length));
    }
    private JSONObject sealLargeSelection(JSONArray a)throws IOException,JSONException{
        arity(a,3);SelectedRangeSession selected=selectedLarge;
        require(LARGE_SELECTED&&selected!=null&&selected.handle.equals(uuid(a.get(0))),"Selected range handle");
        UUID request=uuid(a.get(1));long rev=whole(a.get(2),MAX_REVISION);
        selected.seal(request,rev);picker.finished(request,LargeComicProfile.FIXTURE_NAME);
        require(picker.consume(LargeComicProfile.FIXTURE_NAME),"Selection consumption denied");
        Fixture f=new Fixture(LargeComicProfile.FIXTURE_NAME,LargeComicProfile.KIND,LARGE_HASH,LARGE_FINGERPRINT,LARGE_SIZE,selected);
        UUID token=tickets.issue(f);selectedLargeTicket=token;
        return new JSONObject().put("token",token.toString()).put("hash",f.hash).put("fingerprint",f.fingerprint).put("size",f.size);
    }
    private synchronized void closeLargeSelection(){
        LargePreparation prep=largePreparation;largePreparation=null;if(prep!=null)prep.cancelled=true;
        SelectedRangeSession selected=selectedLarge;selectedLarge=null;selectedLargeTicket=null;preparedCbr=null;
        if(selected!=null)try{selected.close();}catch(IOException ignored){}
    }
    private JSONObject pollSelection(JSONArray a)throws IOException,JSONException{
        arity(a,1);require(picker!=null&&strictGame(),"Selection disabled");UUID request=uuid(a.get(0));
        if(largePreparation!=null)return preparedLarge(request);
        SelectedSourceBroker.Claim claim=picker.claim(request);JSONObject reply=new JSONObject().put("status",claim.status);
        if(!"READY".equals(claim.status))return reply;
        State state=store.read();require(state.mode==Mode.ACTIVE&&state.pending.isEmpty(),"Selection unavailable");
        if(LARGE_SELECTED&&LargeComicProfile.FIXTURE_NAME.equals(claim.name))return startLargeSelection(request,state.revision);
        Fixture f=inspect(claim.name);selectedRevision=state.revision;
        return reply.put("name",f.name).put("kind",f.kind).put("size",f.size).put("hash",f.hash).put("token",previews.issue(new Preview(request,f,state.revision)).toString());
    }
    private RangeResponse selectedRange(String method,String url,boolean mainFrame,String header)throws IOException{
        require(picker!=null&&!mainFrame&&"GET".equals(method)&&url.matches("https://appassets\\.androidplatform\\.net/__native_selected/[a-f0-9-]{36}"),"Preview path denied");
        Preview p=previews.take(uuid(url.substring(url.lastIndexOf('/')+1)));Fixture f=p.fixture;
        require(("bytes=0-"+(f.size-1)).equals(header),"Preview range denied");
        State current=store.read();require(current.mode==Mode.ACTIVE&&current.pending.isEmpty()&&current.revision==p.revision,"Preview revision changed");
        picker.read(p.request,f.name);InputStream body=new FilterInputStream(open(f)){
            private long remaining=f.size;
            private void check()throws IOException{require(!revoked,"Preview owner closed");picker.checkStream(p.request,f.name);}
            private void consumed(long count)throws IOException{remaining-=count;if(remaining==0)picker.finished(p.request,f.name);}
            @Override public int read()throws IOException{if(remaining==0)return -1;check();int value=super.read();if(value<0)throw new EOFException("Preview truncated");consumed(1);return value;}
            @Override public int read(byte[] b,int off,int n)throws IOException{if(n==0)return 0;if(remaining==0)return -1;check();int count=super.read(b,off,(int)Math.min(n,remaining));if(count<0)throw new EOFException("Preview truncated");consumed(count);return count;}
            @Override public long skip(long n)throws IOException{if(n<=0||remaining==0)return 0;check();throw new IOException("Preview requires complete read");}
        };
        return new RangeResponse(new Ref(UUID.randomUUID(),f.hash,f.kind,f.size),0,f.size,body);
    }
    public synchronized Object invoke(String op,JSONArray a)throws IOException,JSONException {
        require(!revoked,"Closed");
        if(largeImport!=null){require("libraryPollLargeImport".equals(op),"Large import in progress");return pollLargeImport(a);}
        switch(op){
            case "librarySnapshot":arity(a,0);return snapshot();
            case "libraryStartSelection":arity(a,0);require(picker!=null&&strictGame(),"Selection disabled");return picker.begin().toString();
            case "libraryPollSelection":return pollSelection(a);
            case "libraryCancelSelection":arity(a,1);require(picker!=null,"Selection disabled");picker.cancel(uuid(a.get(0)));closeLargeSelection();return JSONObject.NULL;
            case "libraryFixture":{
                arity(a,1);Fixture f=inspect(text(a.get(0),16));admitSource(f);UUID token=tickets.issue(f);
                return new JSONObject().put("token",token.toString()).put("kind",f.kind).put("size",f.size).put("hash",f.hash);
            }
            case "libraryReleaseFixture":arity(a,1);UUID released=uuid(a.get(0));tickets.release(released);if(released.equals(selectedLargeTicket))closeLargeSelection();return JSONObject.NULL;
            case "libraryIssueSelectedRange":return issueSelectedRange(a);
            case "librarySealSelectedRange":return sealLargeSelection(a);
            case "libraryStartLargeImport":return startLargeImport(a);
            case "libraryLegacyBegin":return legacyBegin(a);
            case "libraryLegacyChunk":return legacyChunk(a);
            case "libraryLegacyFinish":return legacyFinish(a);
            case "libraryShadow":arity(a,1);require(a.get(0) instanceof JSONArray,"Rows");return shadow(a.getJSONArray(0));
            case "libraryActivate":arity(a,1);if(strictGame())validateShadow();repo.activate(text(a.get(0),64),true);return snapshot();
            case "libraryImport":return importBook(a,false);
            case "libraryResumeImport":return importBook(a,true);
            case "libraryPendingImport":return pendingImport(a);
            case "libraryProgress":return progress(a);
            case "libraryReaderDeltaProjection":require(READER_PROJECTION&&strictGame(),"Projection profile denied");return projectedReaderDelta(a);
            case "libraryReaderDelta":return readerDelta(a);
            case "libraryTranscriptRead":return transcript(a,false);
            case "libraryTranscriptCommit":return transcript(a,true);
            case "libraryMove":return move(a);
            case "libraryComicIndexRead":return comicIndex(a,false);
            case "libraryComicIndexWrite":return comicIndex(a,true);
            case "libraryOpenSourceRange":return openSourceRange(a);
            case "libraryIssueSourceRange":return issueSourceRange(a);
            case "libraryCancelSourceRange":return cancelSourceRange(a);
            case "libraryCloseSourceRange":return closeSourceRange(a);
            case "libraryCbrRemove":return cbrRemove(a,false);
            case "libraryCbrCollect":return cbrRemove(a,true);
            case "libraryResumeCbrPending":return resumeCbrPending(a);
            case "libraryCbrRestoreQuote":return quoteCbrRestore(a);
            case "libraryStartCbrRestore":return startLargeImport(a,true);
            case "libraryCbrRestoreReceipt":return cbrRestoreReceipt(a);
            case "libraryCbrOpen":require(CBR_PACK,"CBR profile denied");return cbrPages.open(a);
            case "libraryCbrCatalogue":require(CBR_PACK,"CBR profile denied");return cbrPages.catalogue(a);
            case "libraryCbrIssue":require(CBR_PACK,"CBR profile denied");return cbrPages.issue(a);
            case "libraryCbrClose":require(CBR_PACK,"CBR profile denied");return cbrPages.close(a);
            case "libraryRead":return read(a);
            case "libraryTestReport":arity(a,1);String result=text(a.get(0),160);require(result.matches("(PASS|FAIL) [a-zA-Z0-9 _=:-]{1,150}"),"Proof schema");android.util.Log.i("BH_VERTICAL",result);return JSONObject.NULL;
            default:throw new IllegalArgumentException("Unknown storage op");
        }
    }
    public RangeResponse range(String method,String url,boolean mainFrame,String header)throws IOException{
        require(!revoked,"Closed");if(CBR_PACK&&url!=null&&url.startsWith(CbrPageBridge.ROUTE))return cbrPages.range(method,url,mainFrame,header);if(url!=null&&url.startsWith("https://appassets.androidplatform.net/__native_selected_range/"))return largeSelectedRange(method,url,mainFrame,header);if(url!=null&&url.startsWith("https://appassets.androidplatform.net/__native_range/"))return readSourceRange(method,url,mainFrame,header);return url!=null&&url.startsWith("https://appassets.androidplatform.net/__native_selected/")?selectedRange(method,url,mainFrame,header):repo.respondRange(session,method,url,mainFrame,header);
    }
    public void revoke(){revoked=true;closeLargeSelection();largeWork.shutdownNow();session.revoke();legacyUpload.close();if(picker!=null)picker.close();try{closeSourceRange();}catch(IOException ignored){}if(cbrPages!=null)try{cbrPages.close();}catch(IOException ignored){}}
    @Override public void close()throws IOException{
        revoke();
        try{if(!largeWork.awaitTermination(10,java.util.concurrent.TimeUnit.SECONDS))throw new IOException("Large worker still closing");}
        catch(InterruptedException failure){Thread.currentThread().interrupt();throw new IOException("Large worker interrupted",failure);}
        synchronized(this){tickets.clear();previews.clear();try{store.close();}finally{vault.close();}}
    }
}
