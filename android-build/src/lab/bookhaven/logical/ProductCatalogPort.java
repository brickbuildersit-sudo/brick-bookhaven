package lab.bookhaven.logical;

import java.io.IOException;
import java.nio.file.Path;
import java.util.*;
import org.json.*;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Thin authenticated-channel adapter. Worker queue is owned by the native host,
 * all catalog mutations and lease revocation MUST use this single queue. */
public final class ProductCatalogPort implements ProductCatalogTransport {
    private final ProductCatalogAuthority authority;
    private final ProductCatalogMigration migration;
    private final Path privateStage;
    private ProductCatalogMutations mutations;
    public interface NativePageProof {int pageCount(Book book)throws IOException;}
    private NativePageProof pageProof;
    private ProductCatalogMutations.NativeCoverAdmission coverAdmission;
    public void enableCoverAdmission(ProductCatalogMutations.NativeCoverAdmission admission){coverAdmission=Objects.requireNonNull(admission);}
    public void enableMutations(ProductCatalogMutations mutations,NativePageProof pageProof){this.mutations=Objects.requireNonNull(mutations);this.pageProof=Objects.requireNonNull(pageProof);}
    private ProductMigrationUpload upload;
    private static final int MANIFEST_MAX_BYTES=16*1024*1024;
    private static final class Manifest {
        final UUID session=UUID.randomUUID();final String browser,expectation;final int count;
        final List<Book> rows=new ArrayList<>();final Set<UUID> ids=new HashSet<>();int bytes;
        Manifest(String browser,String expectation,int count){this.browser=browser;this.expectation=expectation;this.count=count;}
    }
    private Manifest manifest;
    private String uploadDigest;private UUID uploadMedia;private boolean inventoryUpload;
    public ProductCatalogPort(ProductCatalogAuthority authority,ProductCatalogMigration migration,Path privateStage){
        this.authority=Objects.requireNonNull(authority);this.migration=Objects.requireNonNull(migration);this.privateStage=Objects.requireNonNull(privateStage);
    }
    static UUID uuid(Object value)throws IOException{
        if(!(value instanceof String))throw new IOException("UUID required");String s=(String)value;
        try{UUID id=UUID.fromString(s);if(!id.toString().equals(s))throw new IOException("UUID canonical");return id;}catch(IllegalArgumentException e){throw new IOException("UUID invalid",e);}
    }
    static long integer(Object value,long max)throws IOException{
        if(!(value instanceof Number))throw new IOException("Integer required");double n=((Number)value).doubleValue();
        if(!Double.isFinite(n)||n<0||n>max||n!=Math.floor(n))throw new IOException("Integer bounds");return (long)n;
    }
    private static String str(Object value)throws IOException{
        if(!(value instanceof String))throw new IOException("String required");return (String)value;
    }
    private static void arity(JSONArray args,int count)throws IOException{if(args.length()!=count)throw new IOException("Invalid arity");}
    private static void keys(JSONObject value,String...fields)throws IOException{
        Set<String> expected=new HashSet<>(Arrays.asList(fields));if(value.length()!=expected.size())throw new IOException("Invalid keys");
        Iterator<String> keys=value.keys();while(keys.hasNext())if(!expected.remove(keys.next()))throw new IOException("Unknown field");
    }
    private static List<String> strings(JSONArray values,int max)throws IOException,JSONException {
        if(values.length()>max)throw new IOException("Array cap");List<String> result=new ArrayList<>();
        for(int i=0;i<values.length();i++)result.add(str(values.get(i)));return result;
    }
    private static Book decodeBook(JSONObject json)throws IOException,JSONException{
        keys(json,"id","incarnation","title","format","aliases","collections","page","readerRecord","legacyMetadata","refs");
        JSONObject rs=json.getJSONObject("refs");Map<String,Ref> refs=new TreeMap<>();Iterator<String> iter=rs.keys();
        while(iter.hasNext()){String slot=iter.next();JSONObject r=rs.getJSONObject(slot);keys(r,"id","sha","kind","size");refs.put(slot,new Ref(uuid(r.get("id")),str(r.get("sha")),str(r.get("kind")),integer(r.get("size"),ProductCatalogWindow.MAX_SAFE)));}
        return new Book(uuid(json.get("id")),uuid(json.get("incarnation")),str(json.get("title")),str(json.get("format")),strings(json.getJSONArray("aliases"),32),strings(json.getJSONArray("collections"),16),(int)integer(json.get("page"),Integer.MAX_VALUE),str(json.get("readerRecord")),str(json.get("legacyMetadata")),refs);
    }
    static JSONObject bookProjection(Book b)throws IOException,JSONException{
        Ref source=b.refs.get("source");
        JSONObject projected=new JSONObject().put("id",b.id.toString()).put("incarnation",b.incarnation.toString()).put("title",b.title).put("format",b.format).put("page",b.page)
            .put("aliases",new JSONArray(b.aliases)).put("collections",new JSONArray(b.collections)).put("representation",b.representation.name())
            .put("source",new JSONObject().put("id",source.id.toString()).put("sha",source.sha).put("kind",source.kind).put("size",source.size));
        JSONObject metadata=new JSONObject(b.legacyMetadata);
        // Exact initial catalog identity/dedup fields; large details remain separate.
        JSONObject summary=new JSONObject();for(String key:Arrays.asList("contentHash","driveId","driveIds","collectionPath","metadata","author","sourceName","language","coverFront","coverBack","coverFrontKind","coverBackKind","coverFrontColor","coverBackColor"))if(metadata.has(key))summary.put(key,metadata.get(key));
        if("epub".equals(b.format)&&b.representation==Representation.LEGACY_DERIVED_V2){
            String hint=ProductDerivedTxtRestore.epubProfileHint(metadata);if(hint!=null)summary.put("derivedProfile",hint);
        }
        JSONObject progress=metadata.optJSONObject("legacyShelfProgress");
        if(progress!=null&&!progress.isNull("bookmark"))summary.put("legacyBookmark",integer(progress.get("bookmark"),Integer.MAX_VALUE));
        if(summary.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length>8192)throw new JSONException("Catalog summary bound");
        return projected.put("summary",summary);
    }
    @Override public Object invoke(String operation,JSONArray args)throws Exception{
        if(operation.startsWith("catalogMigration"))return invokeMigration(operation,args);
        if(Arrays.asList("catalogImport","catalogRecoverComplete","catalogAbandonIncomplete","catalogMove","catalogRemove","catalogProgress","catalogAssignCover").contains(operation))return invokeMutation(operation,args);
        return invokeRead(operation,args);
    }
    private Object invokeRead(String operation,JSONArray args)throws Exception{
        switch(operation){
            case "catalogStatus":{arity(args,0);return invokeUncheckedStatus();}
            case "catalogLegacyRoomPreferences":case "catalogLegacyDemo":return legacyRead(operation,args);
            case "catalogList":return list(args);
            case "catalogOpenSource":case "catalogOpenDerived":{arity(args,4);long rev=integer(args.get(0),ProductCatalogWindow.MAX_SAFE);UUID entry=uuid(args.get(1)),inc=uuid(args.get(2)),media=uuid(args.get(3));
                Book book=authority.admit(new SourceRangeSession.Owner(authority.navigation(),entry,inc,media,rev));Ref ref=book.refs.get("source");
                UUID handle="catalogOpenDerived".equals(operation)?authority.openDerived(rev,entry,inc,media):authority.openOriginal(rev,entry,inc,media);return new JSONObject().put("handle",handle.toString()).put("revision",rev).put("size",ref.size).put("sha",ref.sha);}
            case "catalogOpenCover":{arity(args,4);long rev=integer(args.get(0),ProductCatalogWindow.MAX_SAFE);ProductCatalogAuthority.CoverLease cover=authority.openCover(rev,uuid(args.get(1)),uuid(args.get(2)),str(args.get(3)));return new JSONObject().put("handle",cover.handle.toString()).put("revision",rev).put("size",cover.ref.size).put("sha",cover.ref.sha).put("kind",cover.ref.kind);}
            case "catalogCloseSource":arity(args,1);authority.closeOriginal(uuid(args.get(0)));return new JSONObject().put("closed",true);
            case "catalogBookMetadata":{arity(args,3);Book b=ownedBook(args);return new JSONObject().put("metadata",b.legacyMetadata);}
            case "catalogReaderRecord":{arity(args,3);return readerRecord(ownedBook(args));}
            default:throw new IOException("Catalog read denied");
        }
    }
    private JSONObject readerRecord(Book book)throws IOException,JSONException{
        JSONObject result=new JSONObject().put("readerRecord",book.readerRecord).put("page",book.page);
        if(mutations!=null&&pageProof!=null){
            ProductPreparedHistory.Status status=mutations.preparedHistory(book,pageProof);
            result.put("preparedRestore",status.kind).put("preparedAnchorPage",status.anchorPage);
        }
        return result;
    }
    private Object legacyRead(String operation,JSONArray args)throws IOException,JSONException{
        arity(args,0);State s=authority.status();if(s.mode!=Mode.ACTIVE)throw new IOException("Inactive legacy inventory");
        ProductLegacyHistory history=authority.journal().inventory(s.exportDigest);
        if(history==null)return JSONObject.NULL;
        return "catalogLegacyDemo".equals(operation)?history.demo():history.roomPreferences();
    }
    private JSONObject list(JSONArray args)throws IOException,JSONException{arity(args,2);State s=authority.status();long rev=integer(args.get(0),ProductCatalogWindow.MAX_SAFE);int offset=(int)integer(args.get(1),MAX_BOOKS);
                if(s.mode!=Mode.ACTIVE||s.revision!=rev||offset>s.books.size())throw new IOException("Catalog list owner");
                JSONArray rows=new JSONArray();int i=0;for(Book b:s.books.values()){if(i++<offset)continue;if(rows.length()==5)break;rows.put(bookProjection(b));}
                int next=offset+rows.length();return new JSONObject().put("revision",rev).put("nextOffset",next==s.books.size()?-1:next).put("books",rows);}
    private JSONObject importAcknowledgment(ProductCatalogMutations.ImportResult result,JSONArray args)throws Exception{
        JSONObject ack=new JSONObject().put("revision",authority.status().revision).put("duplicate",result.duplicate).put("book",bookProjection(result.book));
        ProductDerivedTxtRestore.Prepared p=result.derived;
        if(p!=null)ack.put("derivedRebind",new JSONObject().put("kind","legacy-derived-"+derivedAckFormat(result.book,p.graphic)+"-rebind").put("origin",str(args.get(1))).put("receipt",str(args.get(2))).put("generation",integer(args.get(3),ProductCatalogWindow.MAX_SAFE)).put("op",p.record.op.toString()).put("oldEntry",p.record.oldEntry.toString()).put("oldIncarnation",p.record.oldIncarnation.toString()).put("rawSha",p.rawSha).put("rawSize",p.rawSize));
        ProductDerivedTxtRestore.Duplicate d=result.derivedDuplicate;
        if(d!=null)ack.put("derivedDuplicate",new JSONObject().put("kind","legacy-derived-"+derivedAckFormat(result.book,d.graphic)+"-duplicate").put("origin",str(args.get(1))).put("receipt",str(args.get(2))).put("generation",integer(args.get(3),ProductCatalogWindow.MAX_SAFE)).put("op",d.operation.toString()).put("rootEntry",d.rootEntry.toString()).put("rootIncarnation",d.rootIncarnation.toString()).put("rawSha",d.rawSha).put("rawSize",d.rawSize));
        if(result.embedded!=null)ack.put("embeddedCover",embeddedAcknowledgment(result.embedded));
        if(result.originalCbrCover!=null)ack.put("originalCbrCover",originalCbrCoverAcknowledgment(result.originalCbrCover,args));
        return ack;
    }
    private static String derivedAckFormat(Book book,boolean graphic){return "epub".equals(book.format)&&graphic?"epub-graphic":book.format;}
    private static JSONObject originalCbrCoverAcknowledgment(ProductCatalogMutations.OriginalCbrCover result,JSONArray args)throws IOException,JSONException{
        return embeddedAcknowledgment(result.cover).put("kind","original-cbr-cover").put("origin",str(args.get(1))).put("receiptId",str(args.get(2)))
            .put("generation",integer(args.get(3),ProductCatalogWindow.MAX_SAFE)).put("sourceOperation",result.sourceOp.toString()).put("sourceRevision",result.sourceRevision);
    }
    private static JSONObject embeddedAcknowledgment(ProductCatalogMutations.EmbeddedResult result)throws JSONException{
        JSONObject ack=new JSONObject().put("status",result.status);
        if(result.receipt!=null){
            Receipt r=result.receipt;Ref ref=result.ref;
            ack.put("imageSha",result.imageSha).put("receipt",receipt(r).put("before",r.before).put("entry",r.entry.toString()).put("incarnation",r.incarnation.toString()))
                .put("ref",new JSONObject().put("id",ref.id.toString()).put("sha",ref.sha).put("size",ref.size).put("kind",ref.kind));
        }
        return ack;
    }
    private Object invokeMutation(String operation,JSONArray args)throws Exception{
        switch(operation){
            case "catalogImport":{arity(args,4);requireMutations();long rev=integer(args.get(0),ProductCatalogWindow.MAX_SAFE);
                ProductCatalogMutations.ImportResult result=mutations.importOriginal(rev,str(args.get(1)),uuid(args.get(2)),integer(args.get(3),ProductCatalogWindow.MAX_SAFE));
                return importAcknowledgment(result,args);}
            case "catalogRecoverComplete":{arity(args,2);requireMutations();Book b=mutations.recoverComplete(integer(args.get(0),ProductCatalogWindow.MAX_SAFE),uuid(args.get(1)));return new JSONObject().put("revision",authority.status().revision).put("book",bookProjection(b));}
            case "catalogAssignCover":{arity(args,6);requireMutations();if(coverAdmission==null)throw new IOException("Native cover admission unavailable");return receipt(mutations.assignCover(integer(args.get(0),ProductCatalogWindow.MAX_SAFE),uuid(args.get(1)),uuid(args.get(2)),str(args.get(3)),uuid(args.get(4)),integer(args.get(5),ProductCatalogWindow.MAX_SAFE),coverAdmission));}
            case "catalogAbandonIncomplete":{arity(args,2);requireMutations();mutations.abandonIncomplete(integer(args.get(0),ProductCatalogWindow.MAX_SAFE),uuid(args.get(1)));return revisionReceipt();}
            case "catalogMove":{arity(args,4);requireMutations();mutations.move(integer(args.get(0),ProductCatalogWindow.MAX_SAFE),uuid(args.get(1)),uuid(args.get(2)),strings(args.getJSONArray(3),16));return revisionReceipt();}
            case "catalogRemove":{arity(args,4);requireMutations();Receipt receipt=mutations.remove(integer(args.get(0),ProductCatalogWindow.MAX_SAFE),uuid(args.get(1)),uuid(args.get(2)),uuid(args.get(3)));return receipt(receipt);}
            case "catalogProgress":{arity(args,6);requireMutations();long rev=integer(args.get(0),ProductCatalogWindow.MAX_SAFE);UUID op=uuid(args.get(1)),entry=uuid(args.get(2)),inc=uuid(args.get(3));
                int page=(int)integer(args.get(4),Integer.MAX_VALUE);JSONObject change=args.getJSONObject(5);keys(change,"kind","delta");
                State state=authority.status();Book book=state.books.get(entry);if(state.revision!=rev||book==null||!book.incarnation.equals(inc))throw new IOException("Reader owner");
                int pages=pageProof.pageCount(book);return receipt(mutations.progress(rev,op,entry,inc,page,str(change.get("kind")),change.get("delta"),pages));}
            default:throw new IOException("Catalog mutation denied");
        }
    }
    private Object invokeMigration(String operation,JSONArray args)throws Exception{
        if(Arrays.asList("catalogMigrationPlanBegin","catalogMigrationRow","catalogMigrationPlanSeal").contains(operation))return invokeManifest(operation,args);
        if(operation.startsWith("catalogMigrationInventory"))return invokeInventory(operation,args);
        return invokeUpload(operation,args);
    }
    private Object invokeManifest(String operation,JSONArray args)throws Exception{
        switch(operation){
            case "catalogMigrationPlanBegin":{arity(args,3);State s=authority.status();
                if(s.mode==Mode.ACTIVE||manifest!=null)throw new IOException("Migration manifest busy");
                String browser=str(args.get(0)),expectation=str(args.get(1));if(!browser.matches("[a-f0-9]{64}")||!expectation.matches("[a-f0-9]{64}"))throw new IOException("Migration witness");
                manifest=new Manifest(browser,expectation,(int)integer(args.get(2),MAX_BOOKS));
                return new JSONObject().put("session",manifest.session.toString()).put("count",manifest.count);}
            case "catalogMigrationRow":return manifestRow(args);
            case "catalogMigrationPlanSeal":{arity(args,1);authority.status();Manifest m=manifest;
                if(m==null||!m.session.equals(uuid(args.get(0)))||m.rows.size()!=m.count)throw new IOException("Incomplete migration manifest");
                try{LegacyExport export=new LegacyExport(m.rows);migration.begin(m.browser,m.expectation,export);
                    return new JSONObject().put("exportDigest",export.digest).put("revision",authority.status().revision);}
                finally{manifest=null;}}
            default:throw new IOException("Migration manifest denied");
        }
    }
    private JSONObject manifestRow(JSONArray args)throws IOException,JSONException{arity(args,2);authority.status();Manifest m=manifest;
                if(m==null||!m.session.equals(uuid(args.get(0)))||m.rows.size()>=m.count)throw new IOException("Migration manifest owner");
                JSONObject raw=args.getJSONObject(1);int bytes=raw.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length;
                if(bytes>MANIFEST_MAX_BYTES-m.bytes)throw new IOException("Migration manifest metadata budget");
                Book book=decodeBook(raw);if(!m.ids.add(book.id))throw new IOException("Duplicate migration entry");
                m.rows.add(book);m.bytes+=bytes;return new JSONObject().put("received",m.rows.size());}
    private Object invokeInventory(String operation,JSONArray args)throws Exception{
        switch(operation){
            case "catalogMigrationInventoryBegin":{arity(args,2);State state=authority.status();if(upload!=null||state.mode!=Mode.SHADOW)throw new IOException("Inventory upload busy");
                String export=str(args.get(0));ProductMigrationJournal.Witness witness=authority.journal().read();
                if(witness==null||!export.equals(witness.export)||!"COPYING".equals(witness.phase))throw new IOException("Inventory owner");
                long size=integer(args.get(1),ProductLegacyHistory.MAX_INVENTORY);Ref ref=new Ref(UUID.randomUUID(),witness.browser,"application/json",size);
                upload=new ProductMigrationUpload(privateStage,ref,state.revision,authority::documentCurrent);uploadDigest=export;inventoryUpload=true;
                return new JSONObject().put("handle",upload.handle.toString()).put("revision",state.revision).put("size",ref.size);}
            case "catalogMigrationInventoryFinish":{arity(args,1);authority.status();if(upload==null||!inventoryUpload||!upload.handle.equals(uuid(args.get(0))))throw new IOException("Inventory handle");
                try(java.io.InputStream in=upload.finish().open()){
                    java.io.ByteArrayOutputStream raw=new java.io.ByteArrayOutputStream();byte[] bytes=new byte[65536];int n;
                    while((n=in.read(bytes))!=-1){if(n<=0||raw.size()>ProductLegacyHistory.MAX_INVENTORY-n)throw new IOException("Inventory payload");raw.write(bytes,0,n);}
                    authority.journal().saveInventory(uploadDigest,raw.toByteArray());return new JSONObject().put("verified",true);
                }finally{closeUpload();}}
            default:throw new IOException("Migration inventory denied");
        }
    }
    private Object invokeUpload(String operation,JSONArray args)throws Exception{
        switch(operation){
            case "catalogMigrationBegin":{arity(args,3);authority.status();if(manifest!=null)throw new IOException("Migration manifest busy");JSONArray rows=args.getJSONArray(2);if(rows.length()>128)throw new IOException("Migration manifest page cap; requires paginated importer");
                List<Book> books=new ArrayList<>();for(int i=0;i<rows.length();i++)books.add(decodeBook(rows.getJSONObject(i)));
                LegacyExport export=new LegacyExport(books);migration.begin(str(args.get(0)),str(args.get(1)),export);
                return new JSONObject().put("exportDigest",export.digest).put("revision",authority.status().revision);}
            case "catalogMigrationMedia":{arity(args,2);State s=authority.status();if(upload!=null)throw new IOException("Migration upload busy");
                String digest=str(args.get(0));UUID media=uuid(args.get(1));Ref ref=migration.listed(digest,media);
                upload=new ProductMigrationUpload(privateStage,ref,s.revision,authority::documentCurrent);uploadDigest=digest;uploadMedia=media;
                return new JSONObject().put("handle",upload.handle.toString()).put("revision",s.revision).put("size",ref.size);}
            case "catalogMigrationFinish":{arity(args,1);authority.status();if(upload==null||inventoryUpload||!upload.handle.equals(uuid(args.get(0))))throw new IOException("Migration handle");
                try{migration.stage(uploadDigest,uploadMedia,upload.finish());return new JSONObject().put("verified",true).put("media",uploadMedia.toString());}finally{closeUpload();}}
            default:throw new IOException("Migration upload denied");
        }
    }
    JSONObject invokeUncheckedStatus()throws IOException,JSONException{State s=authority.status();return new JSONObject().put("mode",s.mode.name()).put("revision",s.revision).put("pending",s.pending.size()).put("books",s.books.size()).put("pendingOperations",new JSONArray(s.pending.keySet().stream().map(UUID::toString).collect(java.util.stream.Collectors.toList())));}
    private void requireMutations()throws IOException{if(mutations==null)throw new IOException("Native mutation adapter unavailable");}
    private JSONObject revisionReceipt()throws IOException,JSONException{return new JSONObject().put("revision",authority.status().revision);}
    private static JSONObject receipt(Receipt r)throws JSONException{return new JSONObject().put("operation",r.op.toString()).put("revision",r.after).put("digest",r.digest).put("kind",r.kind);}
    private Book ownedBook(JSONArray args)throws IOException,JSONException{
        State s=authority.status();long rev=integer(args.get(0),ProductCatalogWindow.MAX_SAFE);UUID id=uuid(args.get(1)),inc=uuid(args.get(2));Book b=s.books.get(id);
        if(s.mode!=Mode.ACTIVE||s.revision!=rev||b==null||!b.incarnation.equals(inc))throw new IOException("Catalog record owner");return b;
    }
    @Override public ProductCatalogWindow readWindow(String purpose,UUID handle,long revision,long offset,int count)throws Exception{return authority.readWindow(purpose,handle,revision,offset,count);}
    @Override public boolean deliverWindow(ProductCatalogWindow window,Runnable post){return authority.deliverWindow(window,post);}
    @Override public Object appendWindow(ProductCatalogWindow window)throws Exception{
        State s=authority.status();if(upload==null||s.mode!=Mode.SHADOW||s.revision!=window.revision)throw new IOException("Migration window owner");
        return new JSONObject().put("received",upload.append(window));
    }
    public void retireWindow(ProductCatalogWindow window){authority.retireWindow(window);}
    @Override public void revokeDocument(){authority.revokeDocument();}
    private void closeUpload()throws IOException{ProductMigrationUpload old=upload;upload=null;uploadDigest=null;uploadMedia=null;inventoryUpload=false;if(old!=null)old.close();}
    @Override public void close()throws Exception{authority.revokeDocument();manifest=null;try{closeUpload();}finally{authority.close();}}
}
