package lab.bookhaven.logical;

import lab.bookhaven.MediaLab;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;

/** Lab-only logical authority. Only admitted native callers may obtain a Session. */
public final class LogicalRepository {
    public static final String ORIGIN="https://appassets.androidplatform.net";
    public static final int MAX_BOOKS=5000, MAX_PENDING=32, MAX_RANGE=4*1024*1024;
    private static final Set<String> SLOTS=new HashSet<>(Arrays.asList("source","coverFront","coverBack","text","transcript","comicPages","notes"));
    private static final Set<String> FORMATS=new HashSet<>(Arrays.asList("pdf","epub","cbz","cbr","txt"));
    public enum Mode { EMPTY, SHADOW, ACTIVE }
    public static final String LEGACY_DERIVED_KIND="application/x-bh-legacy";
    public enum Representation { ORIGINAL, LEGACY_DERIVED_V1, LEGACY_DERIVED_V2 }
    public static final class Ref {
        public final UUID id;public final String sha,kind;public final long size;
        public Ref(UUID id,String sha,String kind,long size){
            this.id=Objects.requireNonNull(id);this.sha=Objects.requireNonNull(sha);this.kind=Objects.requireNonNull(kind);this.size=size;
            if(!sha.matches("[0-9a-f]{64}")||size<1||size>ProfileLimits.maxBytes(kind)||!(FORMATS.contains(kind)||Arrays.asList("image/png","image/jpeg","application/json",LEGACY_DERIVED_KIND,ProductLegacyDerivedV2.KIND,ProfileLimits.CBR_PACK_KIND).contains(kind)))throw new IllegalArgumentException("Invalid media ref");
        }
        @Override public boolean equals(Object o){if(!(o instanceof Ref))return false;Ref r=(Ref)o;return id.equals(r.id)&&sha.equals(r.sha)&&kind.equals(r.kind)&&size==r.size;}
        @Override public int hashCode(){return Objects.hash(id,sha,kind,size);}
    }
    public static final class Book {
        public final UUID id,incarnation;public final String title,format,legacyMetadata,readerRecord;public final int page;
        public final Representation representation;
        public final List<String> aliases,collections;public final Map<String,Ref> refs;
        public Book(UUID id,UUID incarnation,String title,String format,List<String> aliases,List<String> collections,int page,String readerRecord,String legacyMetadata,Map<String,Ref> refs){
            this.id=Objects.requireNonNull(id);this.incarnation=Objects.requireNonNull(incarnation);this.title=bounded(title,200);this.format=format;
            if(!FORMATS.contains(format)||page<0)throw new IllegalArgumentException("Invalid book");
            this.aliases=boundedList(aliases,32,512);this.collections=boundedList(collections,16,512);this.page=page;
            this.readerRecord=bounded(readerRecord,32768);this.legacyMetadata=bounded(legacyMetadata,32768);
            if(refs==null||!refs.containsKey("source")||refs.size()>SLOTS.size()||!SLOTS.containsAll(refs.keySet())||refs.values().stream().anyMatch(Objects::isNull))throw new IllegalArgumentException("Incomplete refs");
            this.refs=Collections.unmodifiableMap(new TreeMap<>(refs));
            representation=sourceRepresentation(format,this.refs);
            validateSlots(format,representation,this.refs);

        }
        private static Representation sourceRepresentation(String format,Map<String,Ref> refs){
            String sourceKind=refs.get("source").kind;
            if(format.equals(sourceKind))return Representation.ORIGINAL;
            else if(LEGACY_DERIVED_KIND.equals(sourceKind)&&Arrays.asList("epub","cbz","cbr").contains(format))return Representation.LEGACY_DERIVED_V1;
            else if(ProductLegacyDerivedV2.KIND.equals(sourceKind)&&Arrays.asList("epub","cbz","cbr","txt").contains(format))return Representation.LEGACY_DERIVED_V2;
            else throw new IllegalArgumentException("Format mismatch");
        }
        private static void validateSlots(String format,Representation representation,Map<String,Ref> refs){
            for(Map.Entry<String,Ref> slot:refs.entrySet()){
                String key=slot.getKey(),kind=slot.getValue().kind;
                if((LEGACY_DERIVED_KIND.equals(kind)||ProductLegacyDerivedV2.KIND.equals(kind))&&!"source".equals(key))throw new IllegalArgumentException("Derived representation must own source slot");
                if(ProfileLimits.CBR_PACK_KIND.equals(kind)&&(!"comicPages".equals(key)||!"cbr".equals(format)||representation!=Representation.ORIGINAL))throw new IllegalArgumentException("CBR pack profile");
                if(key.startsWith("cover")&&!Arrays.asList("image/png","image/jpeg").contains(kind))throw new IllegalArgumentException("Cover profile");
                if(key.equals("notes")&&!kind.equals("application/json"))throw new IllegalArgumentException("Notes profile");
            }
        }
        Book progress(int p,String record){return new Book(id,incarnation,title,format,aliases,collections,p,record,legacyMetadata,refs);}
        Book move(List<String> target){return new Book(id,incarnation,title,format,aliases,target,page,readerRecord,legacyMetadata,refs);}
    }
    private static String bounded(String s,int bytes){if(s==null||s.getBytes(StandardCharsets.UTF_8).length>bytes)throw new IllegalArgumentException("Bound exceeded");return s;}
    private static List<String> boundedList(List<String> list,int max,int bytes){
        if(list==null||list.size()>max)throw new IllegalArgumentException("Bound exceeded");List<String> out=new ArrayList<>();
        for(String item:list)out.add(bounded(item,bytes));return Collections.unmodifiableList(out);
    }
    public static final class State {
        public final long revision;public final Mode mode;public final String exportDigest;
        public final Map<UUID,Book> books,pending,retired;
        public State(long revision,Mode mode,String exportDigest,Map<UUID,Book> books,Map<UUID,Book> pending){this(revision,mode,exportDigest,books,pending,Collections.emptyMap());}
        public State(long revision,Mode mode,String exportDigest,Map<UUID,Book> books,Map<UUID,Book> pending,Map<UUID,Book> retired){
            if(revision<0||revision==Long.MAX_VALUE||books.size()+retired.size()>MAX_BOOKS||pending.size()>MAX_PENDING)throw new IllegalArgumentException("Catalog limit");
            this.revision=revision;this.mode=Objects.requireNonNull(mode);this.exportDigest=exportDigest;
            this.books=Collections.unmodifiableMap(new LinkedHashMap<>(books));this.pending=Collections.unmodifiableMap(new LinkedHashMap<>(pending));this.retired=Collections.unmodifiableMap(new LinkedHashMap<>(retired));
            validateMode(mode,exportDigest,books,pending,retired);
            validateKeys(books,pending,retired);
            List<Book> all=new ArrayList<>(books.values());all.addAll(retired.values());allRefs(all,pending.values());
        }
        private static void validateMode(Mode mode,String exportDigest,Map<UUID,Book> books,Map<UUID,Book> pending,Map<UUID,Book> retired){
            if(mode==Mode.EMPTY&&(!books.isEmpty()||!pending.isEmpty()||!retired.isEmpty()||exportDigest!=null))throw new IllegalArgumentException("Invalid empty catalog");
            if(mode==Mode.SHADOW&&(!pending.isEmpty()||!retired.isEmpty()||exportDigest==null))throw new IllegalArgumentException("Invalid shadow catalog");
            if(exportDigest!=null&&!exportDigest.matches("[0-9a-f]{64}"))throw new IllegalArgumentException("Invalid export digest");
        }
        private static void validateKeys(Map<UUID,Book> books,Map<UUID,Book> pending,Map<UUID,Book> retired){
            for(Map.Entry<UUID,Book> b:books.entrySet())if(!b.getKey().equals(b.getValue().id))throw new IllegalArgumentException("Wrong book key");
            Set<UUID> ids=new HashSet<>(books.keySet());for(Book b:pending.values())if(!ids.add(b.id))throw new IllegalArgumentException("Duplicate entry");
            for(Map.Entry<UUID,Book> b:retired.entrySet())if(!b.getKey().equals(b.getValue().id)||!ids.add(b.getKey()))throw new IllegalArgumentException("Duplicate retired entry");
        }
        public static State empty(){return new State(0,Mode.EMPTY,null,Collections.emptyMap(),Collections.emptyMap());}
        State next(Mode m,String digest,Map<UUID,Book> b,Map<UUID,Book> p){return new State(revision+1,m,digest,b,p,retired);}
    }
    /** CAS must be one SQLite transaction and return only after durable completion. */
    public interface Store { State read()throws IOException;void compareAndSet(long expected,State next)throws IOException; }
    public interface ListingStore extends Store { Listing listPage(long revision,int offset)throws IOException; }
    public static final class Receipt {
        public final UUID op,entry,incarnation;
        public final long before,after;
        public final String digest,kind;
        public Receipt(UUID op,UUID entry,UUID incarnation,long before,String digest,String kind){
            this.op=Objects.requireNonNull(op);this.entry=Objects.requireNonNull(entry);this.incarnation=Objects.requireNonNull(incarnation);
            if(before<0||before>=9007199254740991L||!digest.matches("[0-9a-f]{64}")||!Arrays.asList("page","text","graphic","remove","cbr-import","cover").contains(kind))throw new IllegalArgumentException("Receipt bounds");
            this.before=before;this.after=before+1;this.digest=digest;this.kind=kind;
        }
        boolean matches(Receipt other){return op.equals(other.op)&&entry.equals(other.entry)&&incarnation.equals(other.incarnation)&&before==other.before&&digest.equals(other.digest)&&kind.equals(other.kind);}
    }
    public interface ReceiptStore extends Store {
        Receipt receipt(UUID operation)throws IOException;
        void compareAndSetReceipt(long expected,State next,Receipt receipt)throws IOException;
    }
    public static final class RestoreRecord {
        public final UUID op,removal,oldEntry,oldIncarnation,newEntry,newIncarnation,media;
        public final long before,size;public final String sha,kind;public final boolean done;
        public RestoreRecord(UUID op,UUID removal,UUID oldEntry,UUID oldIncarnation,UUID newEntry,UUID newIncarnation,UUID media,long before,String sha,String kind,long size,boolean done){
            this.op=Objects.requireNonNull(op);this.removal=Objects.requireNonNull(removal);this.oldEntry=Objects.requireNonNull(oldEntry);this.oldIncarnation=Objects.requireNonNull(oldIncarnation);this.newEntry=Objects.requireNonNull(newEntry);this.newIncarnation=Objects.requireNonNull(newIncarnation);this.media=Objects.requireNonNull(media);
            if(before<0||before>9007199254740989L||!sha.matches("[0-9a-f]{64}")||!(FORMATS.contains(kind)||ProductLegacyDerivedV2.KIND.equals(kind))||size<1||size>ProfileLimits.maxBytes(kind)||new HashSet<>(Arrays.asList(oldEntry,oldIncarnation,newEntry,newIncarnation,media)).size()!=5)throw new IllegalArgumentException("Restoration bounds");
            this.before=before;this.sha=sha;this.kind=kind;this.size=size;this.done=done;
        }
        RestoreRecord completed(){return new RestoreRecord(op,removal,oldEntry,oldIncarnation,newEntry,newIncarnation,media,before,sha,kind,size,true);}
        boolean same(RestoreRecord r){return r!=null&&op.equals(r.op)&&removal.equals(r.removal)&&oldEntry.equals(r.oldEntry)&&oldIncarnation.equals(r.oldIncarnation)&&newEntry.equals(r.newEntry)&&newIncarnation.equals(r.newIncarnation)&&media.equals(r.media)&&before==r.before&&sha.equals(r.sha)&&kind.equals(r.kind)&&size==r.size;}
    }
    public interface RestoreStore extends ReceiptStore {
        RestoreRecord restore(UUID op)throws IOException;
        RestoreRecord restorationForRemoval(UUID removal)throws IOException;
        RestoreRecord pendingRestore()throws IOException;
        default boolean abandonedOperation(UUID op)throws IOException{return false;}
        void compareAndSetRestore(long expected,State next,RestoreRecord record)throws IOException;
    }
    public interface Blobs {
        boolean verify(Ref ref)throws IOException;
        void ingest(Ref ref,MediaLab.Source source)throws IOException;
        void repair(Ref ref,MediaLab.Source source)throws IOException;
        InputStream range(Ref ref,long start,long length)throws IOException;
    }
    /** Native resolver only: bound to operation/media; never accepts path/URI from renderer. */
    public interface Sources { MediaLab.Source consume(UUID token,UUID operation,UUID media)throws IOException; }
    public static final class LegacyExport {
        public final Map<UUID,Book> books;public final String digest;
        // Exact synthetic legacy metadata/reader record bytes live in Book, not renderer serialization.
        public LegacyExport(List<Book> items)throws IOException{
            Map<UUID,Book> map=new LinkedHashMap<>();for(Book b:items)if(map.put(b.id,b)!=null)throw new IOException("Ambiguous entry identity");
            State validated=new State(0,Mode.SHADOW,repeatZeroHash(),map,Collections.emptyMap());this.books=validated.books;
            this.digest=Codec.digestBooks(books);
        }
        private static String repeatZeroHash(){return String.join("",Collections.nCopies(64,"0"));}
    }
    private final Store store; private final Blobs blobs; private final Sources sources;
    public LogicalRepository(Store store,Blobs blobs,Sources sources){this.store=store;this.blobs=blobs;this.sources=sources;}
    private static Map<UUID,Ref> allRefs(Collection<Book> a,Collection<Book> b){
        Map<UUID,Ref> out=new LinkedHashMap<>();
        for(Collection<Book> group:Arrays.asList(a,b))for(Book book:group)for(Ref ref:book.refs.values()){
            Ref previous=out.put(ref.id,ref);if(previous!=null&&!previous.equals(ref))throw new IllegalArgumentException("Conflicting media identity");
        }
        return out;
    }
    private static void require(boolean v,String message)throws IOException{if(!v)throw new IOException(message);}
    private void health(State s)throws IOException{for(Ref ref:allRefs(s.books.values(),Collections.emptyList()).values())require(blobs.verify(ref),"Read-only: missing source");}
    private State checked(long expected)throws IOException{State s=store.read();require(s.mode==Mode.ACTIVE&&s.revision==expected,"Stale/inactive catalog");return s;}
    private State writable(long expected)throws IOException{State s=checked(expected);health(s);return s;}
    private void save(State before,State after)throws IOException{store.compareAndSet(before.revision,after);}

    /** First durable step only. Source bytes never appear in this request. */
    void begin(long rev,UUID operation,Book book)throws IOException{
        State s=writable(rev);require(!s.pending.containsKey(operation)&&(!(store instanceof RestoreStore)||((RestoreStore)store).restore(operation)==null&&!((RestoreStore)store).abandonedOperation(operation)),"Operation already exists");
        List<Book> all=new ArrayList<>(s.books.values());all.addAll(s.retired.values());Map<UUID,Ref> reserved=allRefs(all,s.pending.values());
        for(Ref ref:book.refs.values())require(!reserved.containsKey(ref.id),"Media already reserved; explicit alias required");
        Map<UUID,Book> p=new LinkedHashMap<>(s.pending);p.put(operation,book);
        save(s,s.next(s.mode,s.exportDigest,s.books,p));
    }
    private RestoreStore restoreStore()throws IOException{require(store instanceof RestoreStore,"Restore authority required");return (RestoreStore)store;}
    private Book retiredForRestore(State s,Receipt removed)throws IOException{
        require(removed!=null&&"remove".equals(removed.kind)&&removed.after<=s.revision,"Restore removal receipt");
        Receipt actual=restoreStore().receipt(removed.op);require(actual!=null&&actual.matches(removed),"Unverified restoration receipt");
        Book old=s.retired.get(actual.entry);require(old!=null&&old.incarnation.equals(actual.incarnation)&&restorableOriginal(old),"Unsupported retired owner");require(actual.digest.equals(Codec.digestBooks(Collections.singletonMap(old.id,old))),"Retired removal digest");return old;
    }
    /** R50.5 removes cached and assigned covers, retaining only reader and collection history. */
    static boolean restorableOriginal(Book old)throws IOException{
        if(old.representation!=Representation.ORIGINAL||"cbr".equals(old.format))return false;
        for(String role:old.refs.keySet())if(!Arrays.asList("source","coverFront","coverBack").contains(role))return false;
        if("pdf".equals(old.format))try{
            return !new JSONObject(old.readerRecord).has("text"); // a fresh prepared page must prove old text anchors first
        }catch(JSONException failure){throw new IOException("Retired PDF record unavailable",failure);}
        return true;
    }
    static String restoredMetadata(Book old)throws IOException{
        require(restorableOriginal(old),"Retired source restoration profile unavailable");return retiredCoverMetadata(old);
    }
    static String retiredCoverMetadata(Book old)throws IOException{
        if(old.refs.size()==1)return old.legacyMetadata;
        try{
            JSONObject metadata=new JSONObject(old.legacyMetadata);
            for(String role:Arrays.asList("coverFront","coverBack"))dropRetiredCover(metadata,old,role);
            return metadata.toString();
        }catch(JSONException failure){throw new IOException("Retired cover metadata unavailable",failure);}
    }
    private static void dropRetiredCover(JSONObject metadata,Book old,String role)throws IOException,JSONException{
        if(!old.refs.containsKey(role)){
            require(!metadata.has(role)&&!metadata.has(role+"Kind")&&!metadata.has(role+"Color"),"Unbound retired cover metadata");return;
        }
        // Historical migration may preserve the old browser key, not the native UUID.
        // The verified removal digest binds that metadata and the exact native ref together.
        Object key=metadata.get(role);require(key instanceof String&&!((String)key).isEmpty(),"Missing retired cover metadata");
        for(String field:Arrays.asList(role,role+"Kind",role+"Color"))metadata.remove(field);
    }
    static boolean sameRestoredBook(Book old,Book next,Ref source)throws IOException{
        return old.title.equals(next.title)&&old.format.equals(next.format)&&old.page==next.page&&old.readerRecord.equals(next.readerRecord)&&old.collections.equals(next.collections)&&old.aliases.equals(next.aliases)&&restoredMetadata(old).equals(next.legacyMetadata)&&next.refs.size()==1&&source.sha.equals(next.refs.get("source").sha)&&source.kind.equals(next.refs.get("source").kind)&&source.size==next.refs.get("source").size;
    }
    static void distinctRestore(State s,Book next,Ref source)throws IOException{
        Set<UUID> ids=new HashSet<>(Arrays.asList(next.id,next.incarnation,source.id));require(ids.size()==3,"Restore identity collision");
        List<Book> all=new ArrayList<>(s.books.values());all.addAll(s.retired.values());all.addAll(s.pending.values());
        for(Book existing:all){require(!ids.contains(existing.id)&&!ids.contains(existing.incarnation),"Restore reused book identity");for(Ref ref:existing.refs.values())require(!ids.contains(ref.id),"Restore reused media identity");}
        for(Book live:s.books.values())require(!live.refs.get("source").sha.equals(source.sha),"Already live source");
    }
    RestoreRecord beginRestore(long rev,UUID operation,Receipt removed,Book next)throws IOException{
        State s=writable(rev);RestoreStore backing=restoreStore();Book old=retiredForRestore(s,removed);
        require(s.pending.isEmpty()&&backing.restore(operation)==null&&backing.receipt(operation)==null&&!backing.abandonedOperation(operation)&&backing.restorationForRemoval(removed.op)==null,"Restore operation or retirement already used");
        Ref ref=next.refs.get("source"),prior=old.refs.get("source");require(sameRestoredBook(old,next,prior),"Restored data mismatch");distinctRestore(s,next,ref);
        RestoreRecord record=new RestoreRecord(operation,removed.op,old.id,old.incarnation,next.id,next.incarnation,ref.id,rev,ref.sha,ref.kind,ref.size,false);
        Map<UUID,Book> pending=new LinkedHashMap<>(s.pending);pending.put(operation,next);
        backing.compareAndSetRestore(rev,s.next(s.mode,s.exportDigest,s.books,pending),record);return record;
    }
    RestoreRecord commitRestore(RestoreRecord record)throws IOException{
        RestoreStore backing=restoreStore();RestoreRecord actual=backing.restore(record.op);require(actual!=null&&actual.same(record),"Restore intent mismatch");
        if(actual.done){retiredForRestore(store.read(),backing.receipt(record.removal));return actual;}
        State s=writable(record.before+1);Receipt receipt=backing.receipt(record.removal);Book old=retiredForRestore(s,receipt),next=s.pending.get(record.op);
        require(next!=null&&s.pending.size()==1&&old.id.equals(record.oldEntry)&&old.incarnation.equals(record.oldIncarnation)&&next.id.equals(record.newEntry)&&next.incarnation.equals(record.newIncarnation),"Restore pending identity");
        Ref ref=next.refs.get("source");require(ref.id.equals(record.media)&&ref.sha.equals(record.sha)&&ref.kind.equals(record.kind)&&ref.size==record.size&&sameRestoredBook(old,next,old.refs.get("source"))&&blobs.verify(ref),"Restore source/reader mismatch");
        Map<UUID,Book> books=new LinkedHashMap<>(s.books),pending=new LinkedHashMap<>(s.pending);books.put(next.id,next);pending.remove(record.op);
        RestoreRecord result=record.completed();backing.compareAndSetRestore(s.revision,s.next(s.mode,s.exportDigest,books,pending),result);return result;
    }
    /** Separate native-only packed restoration: no generic import or single-ref restore may commit it. */
    interface CbrRestoreMetadataProof { void verify(Book retired,Book replacement)throws IOException; }
    private Book retiredCbrForRestore(State s,Receipt removed)throws IOException{
        require(removed!=null&&"remove".equals(removed.kind)&&removed.after<=s.revision,"CBR restoration receipt");
        Receipt actual=restoreStore().receipt(removed.op);require(actual!=null&&actual.matches(removed),"Unverified CBR removal");
        Book old=s.retired.get(actual.entry);require(old!=null&&old.incarnation.equals(actual.incarnation)&&hasCbrPack(old)&&old.refs.size()==2&&old.representation==Representation.ORIGINAL,"Unsupported retired CBR owner");return old;
    }
    static UUID cbrPackIdentity(Ref source,Ref pack){return UUID.nameUUIDFromBytes(("CBR-PACK:"+source.id+":"+pack.sha).getBytes(StandardCharsets.UTF_8));}
    private static boolean sameMedia(Ref a,Ref b){return a!=null&&b!=null&&a.sha.equals(b.sha)&&a.kind.equals(b.kind)&&a.size==b.size;}
    private static void exactCbrReplacement(Book old,Book next,CbrRestoreMetadataProof metadata)throws IOException{
        require(metadata!=null&&next.refs.size()==2&&hasCbrPack(next)&&next.representation==Representation.ORIGINAL,"Typed CBR replacement");
        require(old.title.equals(next.title)&&old.format.equals(next.format)&&old.page==next.page&&old.readerRecord.equals(next.readerRecord)&&old.collections.equals(next.collections)&&old.aliases.equals(next.aliases),"CBR reader/metadata mismatch");
        Ref source=next.refs.get("source"),pack=next.refs.get("comicPages");
        require(sameMedia(old.refs.get("source"),source)&&sameMedia(old.refs.get("comicPages"),pack)&&cbrPackIdentity(source,pack).equals(pack.id),"CBR exact source/pack witness");
        metadata.verify(old,next);
    }
    private static void distinctCbrRestore(State s,Book next)throws IOException{
        Ref source=next.refs.get("source"),pack=next.refs.get("comicPages");distinctRestore(s,next,source);
        Set<UUID> ids=new HashSet<>(Arrays.asList(next.id,next.incarnation,source.id,pack.id));require(ids.size()==4,"CBR restoration identity collision");
        List<Book> all=new ArrayList<>(s.books.values());all.addAll(s.retired.values());all.addAll(s.pending.values());
        for(Book b:all){require(!pack.id.equals(b.id)&&!pack.id.equals(b.incarnation),"CBR pack reused owner");for(Ref ref:b.refs.values())require(!pack.id.equals(ref.id),"CBR pack reused media");}
    }
    RestoreRecord beginCbrRestore(long rev,UUID operation,Receipt removed,Book next,CbrRestoreMetadataProof metadata)throws IOException{
        State s=writable(rev);RestoreStore backing=restoreStore();Book old=retiredCbrForRestore(s,removed);
        require(s.pending.isEmpty()&&backing.restore(operation)==null&&backing.receipt(operation)==null&&!backing.abandonedOperation(operation)&&backing.restorationForRemoval(removed.op)==null,"CBR restore operation or retirement already used");
        exactCbrReplacement(old,next,metadata);distinctCbrRestore(s,next);Ref ref=next.refs.get("source");
        RestoreRecord record=new RestoreRecord(operation,removed.op,old.id,old.incarnation,next.id,next.incarnation,ref.id,rev,ref.sha,ref.kind,ref.size,false);
        Map<UUID,Book> pending=new LinkedHashMap<>(s.pending);pending.put(operation,next);
        backing.compareAndSetRestore(rev,s.next(s.mode,s.exportDigest,s.books,pending),record);return record;
    }
    private static void validateCbrRestoreOwner(State s,Book old,Book next,RestoreRecord record,CbrRestoreMetadataProof metadata)throws IOException{
        require(s.mode==Mode.ACTIVE&&next!=null&&old.id.equals(record.oldEntry)&&old.incarnation.equals(record.oldIncarnation)&&next.id.equals(record.newEntry)&&next.incarnation.equals(record.newIncarnation),"CBR restore owner mismatch");
        exactCbrReplacement(old,next,metadata);Ref ref=next.refs.get("source");
        require(ref.id.equals(record.media)&&ref.sha.equals(record.sha)&&ref.kind.equals(record.kind)&&ref.size==record.size,"CBR restore source mismatch");
    }
    RestoreRecord commitCbrRestore(RestoreRecord record,CbrRestoreMetadataProof metadata,CbrCommitProof proof)throws IOException{
        RestoreStore backing=restoreStore();RestoreRecord actual=backing.restore(record.op);
        require(actual!=null&&actual.same(record)&&"cbr".equals(record.kind)&&proof!=null,"CBR restore intent mismatch");
        State s=actual.done?store.read():writable(record.before+1);Receipt removed=backing.receipt(record.removal);Book old=retiredCbrForRestore(s,removed);
        Book next=actual.done?s.books.get(record.newEntry):s.pending.get(record.op);
        validateCbrRestoreOwner(s,old,next,record,metadata);
        for(Ref media:next.refs.values())require(blobs.verify(media),"CBR restored media missing");proof.verify(next);
        if(actual.done)return actual;
        require(s.pending.size()==1,"CBR restore pending authority");Map<UUID,Book> books=new LinkedHashMap<>(s.books),pending=new LinkedHashMap<>(s.pending);books.put(next.id,next);pending.remove(record.op);
        RestoreRecord result=record.completed();backing.compareAndSetRestore(s.revision,s.next(s.mode,s.exportDigest,books,pending),result);return result;
    }
    void ingest(long rev,UUID operation,UUID media,UUID token)throws IOException{
        State s=writable(rev);Book b=s.pending.get(operation);require(b!=null,"Missing intent");
        Ref ref=findRef(b,media);require(ref!=null,"Media outside intent");
        blobs.ingest(ref,sources.consume(token,operation,media));require(blobs.verify(ref),"No verified media receipt");
    }
    Book commit(long rev,UUID operation)throws IOException{
        require(!(store instanceof RestoreStore)||((RestoreStore)store).restore(operation)==null,"Explicit restoration commit required");
        State s=writable(rev);Book b=s.pending.get(operation);require(b!=null,"Missing intent");
        require(!hasCbrPack(b),"Typed CBR commit required");
        for(Ref ref:b.refs.values())require(blobs.verify(ref),"Missing staged media");
        Map<UUID,Book> books=new LinkedHashMap<>(s.books),p=new LinkedHashMap<>(s.pending);books.put(b.id,b);p.remove(operation);
        save(s,s.next(s.mode,s.exportDigest,books,p));return b;
    }
    private static boolean hasCbrPack(Book book){Ref ref=book.refs.get("comicPages");return ref!=null&&ProfileLimits.CBR_PACK_KIND.equals(ref.kind);}
    /** Native-only verifier must inspect exact immutable source+pack and trusted index witness. */
    interface CbrCommitProof { void verify(Book pending)throws IOException; }
    Book commitCbrPack(long rev,UUID operation,Book expected,CbrCommitProof proof)throws IOException{
        require(store instanceof ReceiptStore&&hasCbrPack(expected)&&proof!=null,"CBR typed receipt authority");
        require(!(store instanceof RestoreStore)||((RestoreStore)store).restore(operation)==null,"Explicit CBR restoration commit required");
        ReceiptStore backing=(ReceiptStore)store;
        String digest=Codec.digestBooks(Collections.singletonMap(expected.id,expected));
        Receipt receipt=new Receipt(operation,expected.id,expected.incarnation,rev,digest,"cbr-import");
        Receipt prior=backing.receipt(operation);
        if(prior!=null){
            require(prior.matches(receipt),"CBR immutable receipt mismatch");
            State current=store.read();Book live=current.books.get(expected.id);
            require(current.mode==Mode.ACTIVE&&live!=null&&live.incarnation.equals(expected.incarnation)&&live.refs.equals(expected.refs),"CBR owner retired or changed");
            proof.verify(live);return live;
        }
        State s=writable(rev);Book pending=s.pending.get(operation);
        require(pending!=null&&Codec.digestBooks(Collections.singletonMap(pending.id,pending)).equals(digest),"CBR pending mismatch");
        for(Ref ref:pending.refs.values())require(blobs.verify(ref),"CBR staged media missing");
        proof.verify(pending);
        Map<UUID,Book> books=new LinkedHashMap<>(s.books),p=new LinkedHashMap<>(s.pending);books.put(pending.id,pending);p.remove(operation);
        backing.compareAndSetReceipt(rev,s.next(s.mode,s.exportDigest,books,p),receipt);
        return pending;
    }
    void remove(long rev,UUID id,UUID incarnation)throws IOException{
        State s=writable(rev);Book book=s.books.get(id);require(book!=null&&book.incarnation.equals(incarnation),"Stale book");
        Map<UUID,Book> books=new LinkedHashMap<>(s.books),retired=new LinkedHashMap<>(s.retired);books.remove(id);retired.put(id,book);
        save(s,new State(s.revision+1,s.mode,s.exportDigest,books,s.pending,retired)); // durable mark only, no file deletion
    }
    /** Durable removal receipt. Retirement preserves identity, source refs and reader data.
     * Physical collection is separately authorized only after an authoritative ref check. */
    Receipt removeReceipt(Receipt requested)throws IOException{
        require("remove".equals(requested.kind),"Removal receipt kind");
        Receipt found=priorReceipt(requested);if(found!=null)return found;
        State s=writable(requested.before);Book book=s.books.get(requested.entry);
        require(s.pending.isEmpty()&&book!=null&&book.incarnation.equals(requested.incarnation),"Stale or busy removal");
        Map<UUID,Book> books=new LinkedHashMap<>(s.books),retired=new LinkedHashMap<>(s.retired);books.remove(book.id);retired.put(book.id,book);
        ((ReceiptStore)store).compareAndSetReceipt(s.revision,new State(s.revision+1,s.mode,s.exportDigest,books,s.pending,retired),requested);
        return requested;
    }
    /** Eligibility witness only, not deletion authority. Caller must hold logical-owner
     * until media generation/lease and durable intent are checked under the vault lock. */
    static final class CollectionWitness{
        final Ref ref;final Receipt receipt;final Object lockToken;private CollectionWitness(Ref ref,Receipt receipt){this.ref=ref;this.receipt=receipt;lockToken=lab.bookhaven.LogicalOperationLock.token();}
    }
    Ref retiredRefForCollection(long rev,UUID operation,UUID entry,UUID incarnation,UUID media)throws IOException{return collectionWitness(rev,operation,entry,incarnation,media).ref;}
    CollectionWitness collectionWitness(long rev,UUID operation,UUID entry,UUID incarnation,UUID media)throws IOException{
        State s=checked(rev);require(s.pending.isEmpty()&&store instanceof ReceiptStore,"Collection busy or missing receipts");
        Receipt r=((ReceiptStore)store).receipt(operation);
        require(r!=null&&"remove".equals(r.kind)&&r.entry.equals(entry)&&r.incarnation.equals(incarnation)&&r.after<=rev,"Collection receipt mismatch");
        Book retired=s.retired.get(entry);require(retired!=null&&retired.incarnation.equals(incarnation),"Retired owner mismatch");
        Ref ref=findRef(retired,media);require(ref!=null,"Media not owned by retired entry");
        require(!allRefs(s.books.values(),s.pending.values()).containsKey(media),"Media still live or pending");
        return new CollectionWitness(ref,r);
    }
    void progress(long rev,UUID id,UUID incarnation,int page,String reader)throws IOException{
        State s=writable(rev);Book b=s.books.get(id);require(b!=null&&b.incarnation.equals(incarnation),"Stale book");
        Map<UUID,Book> books=new LinkedHashMap<>(s.books);books.put(id,b.progress(page,reader));
        save(s,s.next(s.mode,s.exportDigest,books,s.pending));
    }
    Receipt priorReceipt(Receipt requested)throws IOException{
        require(store instanceof ReceiptStore,"Receipt store required");
        require(!(store instanceof RestoreStore)||((RestoreStore)store).restore(requested.op)==null,"Restoration operation collision");
        Receipt found=((ReceiptStore)store).receipt(requested.op);
        require(found==null||found.matches(requested),"Operation ID collision");
        return found;
    }
    static final class ProgressCommit{
        final Receipt receipt;final State verifiedState;
        private ProgressCommit(Receipt receipt,State verifiedState){this.receipt=receipt;this.verifiedState=verifiedState;}
    }
    Receipt progressReceipt(Receipt requested,int page,String reader)throws IOException{
        return progressCommit(requested,page,reader,false).receipt;
    }
    ProgressCommit progressCommit(Receipt requested,int page,String reader,boolean project)throws IOException{
        require(Arrays.asList("page","text","graphic").contains(requested.kind),"Reader receipt kind");
        Receipt found=priorReceipt(requested);if(found!=null)return new ProgressCommit(found,null);
        State s=writable(requested.before);Book b=s.books.get(requested.entry);
        require(b!=null&&b.incarnation.equals(requested.incarnation),"Stale book");
        Map<UUID,Book> books=new LinkedHashMap<>(s.books);books.put(b.id,b.progress(page,reader));
        State next=s.next(s.mode,s.exportDigest,books,s.pending);
        ((ReceiptStore)store).compareAndSetReceipt(s.revision,next,requested);
        if(!project)return new ProgressCommit(requested,null);
        Receipt committed=priorReceipt(requested);
        require(committed!=null,"Committed receipt unavailable");
        State actual=store.read();
        // Any other writer or malfunction makes this projection unavailable; the existing full snapshot must reconcile.
        return new ProgressCommit(committed,Arrays.equals(Codec.encode(next),Codec.encode(actual))?actual:null);
    }
    void move(long rev,UUID id,UUID incarnation,List<String> path)throws IOException{
        State s=writable(rev);Book b=s.books.get(id);require(b!=null&&b.incarnation.equals(incarnation),"Stale book");
        Map<UUID,Book> books=new LinkedHashMap<>(s.books);books.put(id,b.move(path));
        save(s,s.next(s.mode,s.exportDigest,books,s.pending));
    }
    void repairExact(long rev,UUID entry,UUID incarnation,UUID media,UUID token)throws IOException{
        State s=checked(rev);Book b=s.books.get(entry);require(s.pending.isEmpty()&&b!=null&&b.incarnation.equals(incarnation),"Stale repair owner");
        repair(rev,entry,media,token);
    }
    void repair(long rev,UUID entry,UUID media,UUID token)throws IOException{
        State s=checked(rev);Book b=s.books.get(entry);require(b!=null,"Missing record");Ref ref=findRef(b,media);require(ref!=null&&!blobs.verify(ref),"No damaged reference");
        blobs.repair(ref,sources.consume(token,entry,media));require(blobs.verify(ref),"Repair not verified");
        // Existing metadata, page, aliases and incarnation are untouched. Native media generation changes.
    }
    private static Ref findRef(Book b,UUID media){for(Ref r:b.refs.values())if(r.id.equals(media))return r;return null;}

    /** Explicit authenticated/native migration control only, not a renderer command. */
    public void prepareShadow(LegacyExport export)throws IOException{
        State s=store.read();
        if(s.mode==Mode.SHADOW){require(export.digest.equals(s.exportDigest),"Different/ambiguous export");return;}
        require(s.mode==Mode.EMPTY&&s.books.isEmpty(),"Native authority already exists");
        save(s,s.next(Mode.SHADOW,export.digest,export.books,Collections.emptyMap()));
    }
    public void copyShadow(String digest,UUID media,MediaLab.Source source)throws IOException{
        State s=store.read();require(s.mode==Mode.SHADOW&&digest.equals(s.exportDigest),"Shadow mismatch");
        Ref ref=allRefs(s.books.values(),Collections.emptyList()).get(media);require(ref!=null,"Unlisted media");
        if(!blobs.verify(ref)){blobs.ingest(ref,source);require(blobs.verify(ref),"Hash mismatch");}
    }
    /** Call only after separate owner approval; old authority untouched. */
    public void activate(String approvedDigest,boolean approval)throws IOException{
        State s=store.read();require(s.mode==Mode.SHADOW&&approval&&approvedDigest.equals(s.exportDigest),"Explicit activation required");
        require(approvedDigest.equals(Codec.digestBooks(s.books)),"Metadata parity failed");health(s);
        save(s,s.next(Mode.ACTIVE,s.exportDigest,s.books,s.pending));
    }
    public static final class Summary {
        public final UUID id,incarnation;public final String title,format;public final int page;
        Summary(Book b){this(b.id,b.incarnation,b.title,b.format,b.page);}
        Summary(UUID id,UUID incarnation,String title,String format,int page){this.id=id;this.incarnation=incarnation;this.title=title;this.format=format;this.page=page;}
    }
    public static final class Listing {
        public final long revision;public final int nextOffset;public final List<Summary> books;
        Listing(long rev,int next,List<Summary> books){revision=rev;nextOffset=next;this.books=Collections.unmodifiableList(books);}
    }
    Listing list(long revision,int offset)throws IOException{
        if(store instanceof ListingStore)return ((ListingStore)store).listPage(revision,offset);
        State s=store.read();require(s.mode==Mode.ACTIVE&&(revision==-1||s.revision==revision),"Stale/inactive catalog");
        require(offset>=0&&offset<=s.books.size(),"Invalid offset");List<Book> records=new ArrayList<>(s.books.values());List<Summary> rows=new ArrayList<>();
        for(int i=offset;i<Math.min(offset+5,records.size());i++)rows.add(new Summary(records.get(i)));
        int next=offset+rows.size();return new Listing(s.revision,next==records.size()?-1:next,rows);
    }
    /** Main-frame admission evidence must originate from real WebKit callback, not parsed request fields. */
    private static final class ReadGrant {
        final UUID entry,incarnation;final Ref ref;final long issued;
        ReadGrant(Book book,Ref ref,long issued){entry=book.id;incarnation=book.incarnation;this.ref=ref;this.issued=issued;}
        boolean matches(Book book){return book!=null&&entry.equals(book.id)&&incarnation.equals(book.incarnation)&&book.refs.containsValue(ref);}
    }
    public static final class Session {
        private final String navigation;private final java.util.function.LongSupplier clock;private boolean active=true;private final Set<String> seen=new HashSet<>();
        private final Map<UUID,ReadGrant> reads=new LinkedHashMap<>();
        public Session(String navigation){this(navigation,System::nanoTime);}
        Session(String navigation,java.util.function.LongSupplier clock){if(navigation==null||!navigation.matches("[a-f0-9-]{36}"))throw new IllegalArgumentException();this.navigation=navigation;this.clock=Objects.requireNonNull(clock);}
        public synchronized void admit(boolean feature,boolean owned,boolean mainFrame,String origin,String nativeNavigation,String requestId,int bytes)throws IOException{
            require(active&&feature&&owned&&mainFrame&&ORIGIN.equals(origin)&&navigation.equals(nativeNavigation),"Denied transport");
            require(requestId!=null&&requestId.matches("[A-Za-z0-9_-]{1,32}")&&bytes>=1&&bytes<=8192&&seen.size()<128&&seen.add(requestId),"Denied request");
        }
        synchronized void grant(UUID token,Book book,Ref ref)throws IOException{reads.values().removeIf(g->!valid(g));require(active&&reads.size()<16,"Read capability limit");reads.put(token,new ReadGrant(book,ref,clock.getAsLong()));}
        synchronized boolean valid(ReadGrant grant){return active&&clock.getAsLong()-grant.issued<30_000_000_000L;}
        synchronized ReadGrant take(UUID token){ReadGrant grant=reads.remove(token);return grant!=null&&valid(grant)?grant:null;}
        public synchronized void revoke(){active=false;seen.clear();reads.clear();}
        synchronized boolean active(){return active;}
    }
    /** Exact local origin and UUID capability: no direct FS path or arbitrary URL. One bounded request. */
    UUID readCapability(long rev,UUID entry,UUID media,Session session)throws IOException{
        State s=checked(rev);Book book=s.books.get(entry);require(book!=null,"No entry");Ref ref=findRef(book,media);require(ref!=null&&blobs.verify(ref),"No verified media");
        UUID token=UUID.randomUUID();session.grant(token,book,ref);return token;
    }
    private RangeResponse grantRange(Session session,String method,String url,boolean mainFrame,long start,long length)throws IOException{
        require(!mainFrame&&"GET".equals(method)&&url!=null&&url.matches("https://appassets\\.androidplatform\\.net/__native_book/[a-f0-9-]{36}"),"Invalid request route");
        UUID token;try{token=UUID.fromString(url.substring(url.lastIndexOf('/')+1));}catch(IllegalArgumentException e){throw new IOException("Invalid token",e);}
        ReadGrant grant=session.take(token);require(grant!=null,"Expired capability");Ref ref=grant.ref;
        require(start>=0&&length>0&&length<=MAX_RANGE&&start<=ref.size-length,"Invalid range");
        // Recheck logical reference; no API to delete physical generations yet.
        State s=store.read();require(s.mode==Mode.ACTIVE&&grant.matches(s.books.get(grant.entry))&&blobs.verify(ref),"Reference revoked or missing");
        InputStream body=new FilterInputStream(blobs.range(ref,start,length)) {
            long remaining=length;
            private void check()throws IOException{if(!session.valid(grant))throw new IOException("Revoked or expired route");State latest=store.read();require(latest.mode==Mode.ACTIVE&&grant.matches(latest.books.get(grant.entry)),"Read owner removed");}
            @Override public int read()throws IOException{check();if(remaining==0)return -1;int value=super.read();if(value<0)throw new EOFException("Incomplete range");remaining--;return value;}
            @Override public int read(byte[] b,int off,int len)throws IOException{check();if(len==0)return 0;if(remaining==0)return -1;int n=super.read(b,off,(int)Math.min(remaining,len));if(n<0)throw new EOFException("Incomplete range");remaining-=n;return n;}
            @Override public long skip(long n)throws IOException{check();long skipped=super.skip(Math.min(remaining,Math.max(0,n)));remaining-=skipped;return skipped;}
        };
        return new RangeResponse(ref,start,length,body);
    }
    public static final class RangeResponse implements AutoCloseable {
        public final int status=206;public final String mime;public final Map<String,String> headers;public final InputStream body;
        @Override public void close()throws IOException{body.close();}
        RangeResponse(Ref ref,long start,long length,InputStream body){
            this(mimeFor(ref.kind),ref.size,start,length,body);
        }
        RangeResponse(String mime,long total,long start,long length,InputStream body){
            this.body=body;this.mime=mime;
            Map<String,String> h=new LinkedHashMap<>();h.put("Cache-Control","no-store");h.put("X-Content-Type-Options","nosniff");
            h.put("Accept-Ranges","bytes");h.put("Content-Length",Long.toString(length));h.put("Content-Range","bytes "+start+"-"+(start+length-1)+"/"+total);
            headers=Collections.unmodifiableMap(h);
        }
    }
    private static String mimeFor(String kind){
        switch(kind){case "pdf":return "application/pdf";case "epub":return "application/epub+zip";case "cbz":return "application/vnd.comicbook+zip";case "cbr":return "application/vnd.comicbook-rar";case "txt":return "text/plain";default:return kind;}
    }
    /** OfflineRequestRouter-compatible response DTO. Strict one explicit inclusive range. */
    public RangeResponse respondRange(Session session,String method,String url,boolean mainFrame,String header)throws IOException{
        require(header!=null&&header.matches("bytes=[0-9]{1,10}-[0-9]{1,10}"),"Invalid Range");
        int dash=header.indexOf('-');long start=Long.parseLong(header.substring(6,dash)),end=Long.parseLong(header.substring(dash+1));
        require(end>=start,"Invalid Range");return grantRange(session,method,url,mainFrame,start,end-start+1);
    }
    InputStream range(Session session,String method,String url,boolean mainFrame,long start,long length)throws IOException{return grantRange(session,method,url,mainFrame,start,length).body;}
    static String sha256(byte[] bytes)throws IOException{
        try{StringBuilder s=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(bytes))s.append(String.format(Locale.ROOT,"%02x",b&255));return s.toString();}
        catch(java.security.NoSuchAlgorithmException impossible){throw new IOException(impossible);}
    }
}
