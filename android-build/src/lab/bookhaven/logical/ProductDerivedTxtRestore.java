package lab.bookhaven.logical;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import org.json.*;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Native-only TXT/EPUB reflow and CBZ/CBR decoded-page legacy rebind. Original archives are never reconstructed. */
final class ProductDerivedTxtRestore {
    static final String KIND=ProductLegacyDerivedV2.KIND;
    private final NormalizedStateStore store;private final NativeBlobPort blobs;private final ProductMigrationJournal journal;
    ProductDerivedTxtRestore(NormalizedStateStore store,NativeBlobPort blobs,ProductMigrationJournal journal){this.store=store;this.blobs=blobs;this.journal=journal;}
    static void need(boolean ok,String reason)throws IOException{if(!ok)throw new IOException(reason);}
    static boolean textFormat(String format){return "txt".equals(format)||"epub".equals(format);}
    static boolean rebindFormat(String format){return textFormat(format)||"cbz".equals(format)||"cbr".equals(format);}
    static boolean profile(Book b){
        if(b==null||b.representation!=Representation.LEGACY_DERIVED_V2)return false;
        if("txt".equals(b.format))return b.refs.size()==1;
        return ("epub".equals(b.format)||"cbz".equals(b.format)||"cbr".equals(b.format))&&Arrays.asList("source","coverFront","coverBack").containsAll(b.refs.keySet());
    }
    private static String restoredMetadata(Book old)throws IOException{
        if(!"cbz".equals(old.format)&&!"epub".equals(old.format)&&!"cbr".equals(old.format))return old.legacyMetadata;
        if(old.refs.size()==1)try{
            JSONObject m=new JSONObject(old.legacyMetadata);for(String role:Arrays.asList("coverFront","coverBack"))need(!m.has(role)&&!m.has(role+"Kind")&&!m.has(role+"Color"),"Unbound retired derived cover metadata");
        }catch(JSONException e){throw new IOException("Retired derived cover metadata",e);}
        return LogicalRepository.retiredCoverMetadata(old);
    }
    static boolean sameRestored(Book old,Book next)throws IOException{
        return profile(old)&&profile(next)&&next.refs.size()==1&&old.format.equals(next.format)&&old.title.equals(next.title)&&old.page==next.page&&old.readerRecord.equals(next.readerRecord)&&restoredMetadata(old).equals(next.legacyMetadata)&&old.aliases.equals(next.aliases)&&old.collections.equals(next.collections);
    }
    private static String field(Book b,String name)throws IOException{
        try{return new JSONObject(b.legacyMetadata).getString(name);}catch(JSONException e){throw new IOException("Derived TXT metadata",e);}
    }
    private static final class Payload{
        final JSONObject header;final byte[] body;final ProductDerivedPages pages;final String raw,key;
        Payload(JSONObject header,byte[] body,ProductDerivedPages pages,String raw,String key){this.header=header;this.body=body;this.pages=pages;this.raw=raw;this.key=key;}
        boolean same(Payload other){return raw.equals(other.raw)&&key.equals(other.key)&&(pages==null?other.pages==null&&Arrays.equals(body,other.body):pages.same(other.pages));}
    }
    static String epubProfileHint(JSONObject metadata){
        boolean comic=!metadata.isNull("comicKey"),text=!metadata.isNull("textKey");
        if(comic==text)return null;
        return comic?"decoded-pages":"semantic-text";
    }
    static boolean verifiedEpubGraphic(Book book,JSONObject header)throws IOException{
        try{
            JSONObject metadata=new JSONObject(book.legacyMetadata);String type=header.getString("profile");boolean graphic="decoded-pages".equals(type);
            need("epub".equals(book.format)&&type.equals(epubProfileHint(metadata))&&header.getString("legacyKey").equals(metadata.getString(graphic?"comicKey":"textKey"))&&header.getString("historicalHash").equals(metadata.getString("contentHash")),"Derived EPUB profile/key mismatch");
            return graphic;
        }catch(JSONException failure){throw new IOException("Derived EPUB profile/key",failure);}
    }
    private static boolean graphical(Book b,JSONObject header)throws IOException,JSONException{
        return "epub".equals(b.format)?verifiedEpubGraphic(b,header):"decoded-pages".equals(header.getString("profile"));
    }
    private static void verifyCbrKey(Book b,JSONObject header)throws IOException,JSONException{
        JSONObject metadata=new JSONObject(b.legacyMetadata);
        need("decoded-pages".equals(header.getString("profile"))&&metadata.isNull("textKey")
            &&header.getString("legacyKey").equals(metadata.getString("comicKey"))&&header.getString("historicalHash").equals(metadata.getString("contentHash")),
            "Derived CBR profile/key mismatch");
    }
    private Payload payload(Book b)throws IOException{
        need(profile(b),"Derived rebind source profile");
        boolean needsPermit="cbz".equals(b.format)||"epub".equals(b.format)||"cbr".equals(b.format);
        NativeBlobPort.DerivedReadPermit permit=needsPermit?blobs.verifyDerivedRead(b):null;
        ProductLegacyDerivedV2.Header h=needsPermit?permit.header():blobs.verifyProductDerived(b);
        try{
            JSONObject j=h.descriptor;String raw=j.getString("historicalHash"),key=j.getString("legacyKey");
            boolean graphic=graphical(b,j);
            if("cbr".equals(b.format))verifyCbrKey(b,j);
            need(raw.matches("[a-f0-9]{64}")&&raw.equals(field(b,"contentHash"))&&key.equals(field(b,graphic?"comicKey":"textKey")),"Derived historical identity");
            if(graphic){need(permit!=null,"Derived graphic permit");return new Payload(j,null,new ProductDerivedPages(blobs,b,permit),raw,key);}
            need("semantic-text".equals(j.getString("profile")),"Derived reflow profile");int size=j.getInt("size");need(size>0&&size<=8*1024*1024,"Derived TXT bound");
            byte[] body=readPayload(b.refs.get("source"),h.payloadOffset,size);need(CatalogTranscriptStore.digest(body).equals(j.getString("sha")),"Derived TXT payload changed");verifyReader(b,body);return new Payload(j,body,null,raw,key);
        }catch(JSONException e){throw new IOException("Derived payload",e);}
    }
    private byte[] readPayload(Ref ref,long offset,int size)throws IOException{
        byte[] bytes=new byte[size];try(VerifiedRangeReader reader=blobs.openVerifiedRead(ref)){
            for(int at=0;at<size;){int n=Math.min(size-at,512*1024);try(InputStream in=reader.range(offset+at,n)){new DataInputStream(in).readFully(bytes,at,n);}at+=n;}
        }return bytes;
    }
    private static int integer(JSONObject o,String key)throws IOException,JSONException{
        Object value=o.get(key);need(value instanceof Number,"Derived TXT integer");double n=((Number)value).doubleValue();need(Double.isFinite(n)&&n>=0&&n<=Integer.MAX_VALUE&&n==Math.floor(n),"Derived TXT integer bounds");return (int)n;
    }
    private static String blockKind(JSONObject block,String format)throws IOException,JSONException{
        String kind=block.getString("kind");need(block.length()==7&&Arrays.asList("paragraph","heading","page-number","note").contains(kind)&&block.has("sourcePage")&&block.isNull("sourcePage")&&block.has("sourceRef"),"Derived TXT block shape");
        verifySourceRef(block,format);return kind;
    }
    private static void verifySourceRef(JSONObject block,String format)throws IOException,JSONException{
        if(block.isNull("sourceRef"))return;
        Object value=block.get("sourceRef");need("epub".equals(format)&&value instanceof String&&safeLocalRef((String)value),"Derived EPUB sourceRef is not a canonical local archive path");
    }
    private static boolean safeLocalRef(String path){
        if(path.isEmpty()||path.length()>512||path.startsWith("/")||path.indexOf('\\')>=0||path.indexOf(':')>=0)return false;
        for(int i=0;i<path.length();i++)if(path.charAt(i)<32||path.charAt(i)==127)return false;
        for(String part:path.split("/",-1))if(part.isEmpty()||".".equals(part)||"..".equals(part))return false;
        return true;
    }
    private static void chapter(JSONObject b,String current)throws IOException,JSONException{
        need(b.has("chapter")&&(current==null?b.isNull("chapter"):current.equals(b.get("chapter"))),"Derived TXT chapter link");
    }
    private static void chapterEntry(JSONArray chapters,int at,String id,String text)throws IOException,JSONException{
        need(at<chapters.length(),"Derived TXT chapter count");JSONObject c=chapters.getJSONObject(at);need(c.length()==2&&id.equals(c.get("id"))&&text.equals(c.get("title")),"Derived TXT chapter identity");
    }
    private static Map<String,Integer> blocks(JSONObject doc,String format)throws IOException,JSONException{
        need(doc.length()==5&&integer(doc,"version")==1&&format.equals(doc.get("format")),"Derived TXT document");JSONArray rows=doc.getJSONArray("blocks"),chapters=doc.getJSONArray("chapters");Map<String,Integer> result=new HashMap<>();int cursor=0,heading=0;String current=null;
        for(int i=0;i<rows.length();i++){
            JSONObject b=rows.getJSONObject(i);String id=b.getString("id"),text=b.getString("text"),kind=blockKind(b,format);
            need(id.equals("b"+i)&&!text.isEmpty()&&integer(b,"offset")==cursor&&result.put(id,text.length())==null,"Derived TXT block identity");
            if("heading".equals(kind)){current=id;chapterEntry(chapters,heading++,id,text);}chapter(b,current);cursor=Math.addExact(cursor,text.length()+2);
        }
        need(!result.isEmpty()&&integer(doc,"length")==cursor&&heading==chapters.length(),"Derived TXT document length");return result;
    }
    private static void checkAnchor(JSONObject a,Map<String,Integer> blocks,String offset)throws IOException,JSONException{
        Integer length=blocks.get(a.getString("block"));int n=integer(a,offset);need(length!=null&&n>=0&&n<=length,"Derived TXT anchor outside retained block");
    }
    private static void verifyAnnotations(JSONObject text,Map<String,Integer> blocks)throws IOException,JSONException{
        for(String k:Arrays.asList("anchor","audio"))if(text.has(k)&&!text.isNull(k))checkAnchor(text.getJSONObject(k),blocks,"offset");
        if(text.has("magic")&&!text.isNull("magic"))checkAnchor(text.getJSONObject("magic").getJSONObject("page"),blocks,"offset");
        JSONArray marks=text.optJSONArray("marks"),notes=text.optJSONArray("notes");
        if(marks!=null)for(int i=0;i<marks.length();i++)checkAnchor(marks.getJSONObject(i),blocks,"offset");
        if(notes!=null)for(int i=0;i<notes.length();i++){JSONObject n=notes.getJSONObject(i);checkAnchor(n,blocks,"start");checkAnchor(n,blocks,"end");}
    }
    private static void verifyReader(Book b,byte[] payload)throws IOException,JSONException{
        JSONObject semantic=new JSONObject(new String(payload,StandardCharsets.UTF_8)),record=new JSONObject(b.readerRecord);
        Map<String,Integer> blockIndex=blocks(semantic.getJSONObject("structure"),b.format);need(record.length()==(record.has("text")?1:0),"Derived TXT reader profile");
        if(record.has("text")){JSONObject text=record.getJSONObject("text");ReaderDelta.merge("{}",b.format,b.page,"text",text,1200);verifyAnnotations(text,blockIndex);}
    }
    private static Receipt removal(State s,NormalizedStateStore store,Book old)throws IOException{
        Receipt r=store.removalForOwner(old.id,old.incarnation);need("remove".equals(r.kind)&&r.after<=s.revision&&r.digest.equals(Codec.digestBooks(Collections.singletonMap(old.id,old))),"Derived TXT retired receipt");return r;
    }
    private static void edge(State s,NormalizedStateStore store,Book child,Book ancestor,RestoreRecord r)throws IOException{
        Ref ref=child.refs.get("source");Receipt rm=removal(s,store,ancestor);
        need(r.done&&KIND.equals(r.kind)&&r.oldEntry.equals(ancestor.id)&&r.oldIncarnation.equals(ancestor.incarnation)&&r.removal.equals(rm.op),"Derived TXT ancestry receipt");
        need(r.newEntry.equals(child.id)&&r.newIncarnation.equals(child.incarnation)&&r.media.equals(ref.id)&&r.sha.equals(ref.sha)&&r.size==ref.size&&rm.after<=r.before&&r.before<=s.revision-2,"Derived TXT ancestry chronology/source");
    }
    private static final class Lineage{
        final Book root;final Map<UUID,Book> ancestors;
        Lineage(Book root,Map<UUID,Book> ancestors){this.root=root;this.ancestors=ancestors;}
    }
    private Lineage lineage(State s,Book leaf)throws IOException{
        Set<UUID> seen=new HashSet<>();Book current=leaf;Map<UUID,Book> ancestors=new LinkedHashMap<>();
        for(;;){need(seen.add(current.id)&&seen.size()<=MAX_BOOKS,"Derived TXT ancestry cycle/bound");RestoreRecord link=store.restorationForEntry(current.id);if(link==null)return new Lineage(current,ancestors);
            Book ancestor=s.retired.get(link.oldEntry);need(profile(ancestor)&&ancestor.format.equals(current.format),"Derived TXT ancestor missing");edge(s,store,current,ancestor,link);ancestors.put(ancestor.id,ancestor);current=ancestor;}
    }
    private Payload proven(State s,Book old)throws IOException{return proven(s,old,lineage(s,old));}
    private Payload proven(State s,Book old,Lineage lineage)throws IOException{
        Payload p=payload(old);Book root=lineage.root;ProductMigrationJournal.Witness w=journal.read();
        need(w!=null&&"ACTIVE".equals(w.phase)&&w.export.equals(s.exportDigest),"Derived TXT migration authority");ProductLegacyHistory history=journal.inventory(s.exportDigest);need(history!=null,"Derived TXT inventory absent");
        UUID[] expected=history.uniqueDerivedRoot(old.format,p.raw,p.key,p.pages!=null);need(root.id.equals(expected[0])&&root.incarnation.equals(expected[1]),"Derived TXT root mismatch");
        if(!root.id.equals(old.id)){Payload original=payload(root);need(original.same(p),"Derived TXT ancestry payload changed");}return p;
    }
    private static ProductDerivedPages.Envelope rebound(Payload p,UUID entry,UUID incarnation,java.util.function.BooleanSupplier revoked)throws IOException{
        if(p.pages!=null)return p.pages.rebound(p.raw,p.key,entry,incarnation,revoked);
        try{JSONObject h=new JSONObject().put("version",2).put("representation","legacy-derived-v2").put("entryId",entry.toString()).put("incarnation",incarnation.toString()).put("format",p.header.getString("format")).put("historicalHash",p.raw).put("profile","semantic-text").put("legacyKey",p.key).put("size",p.header.getInt("size")).put("sha",p.header.getString("sha"));byte[] desc=h.toString().getBytes(StandardCharsets.UTF_8);
            ByteArrayOutputStream out=new ByteArrayOutputStream(8+desc.length+p.body.length);DataOutputStream wire=new DataOutputStream(out);wire.writeInt(0x42484c32);wire.writeInt(desc.length);wire.write(desc);wire.write(p.body);wire.flush();return ProductDerivedPages.Envelope.text(out.toByteArray());
        }catch(JSONException e){throw new IOException("Derived TXT rebind",e);}
    }
    enum Purpose{BEGIN,COMPLETE,ABANDON}
    static final class Witness{
        private final long revision;private final RestoreRecord record;private final String oldDigest,newDigest;private final Purpose purpose;
        private Witness(long revision,RestoreRecord r,Book old,Book next,Purpose purpose)throws IOException{this.revision=revision;record=r;oldDigest=Codec.digestBooks(Collections.singletonMap(old.id,old));newDigest=Codec.digestBooks(Collections.singletonMap(next.id,next));this.purpose=purpose;}
        void check(State s,RestoreRecord r,Book next,Purpose expected)throws IOException{
            Book old=s.retired.get(r.oldEntry);need(s.revision==revision&&record.same(r)&&purpose==expected&&old!=null&&next!=null,"Derived TXT witness binding");
            need(oldDigest.equals(Codec.digestBooks(Collections.singletonMap(old.id,old)))&&newDigest.equals(Codec.digestBooks(Collections.singletonMap(next.id,next))),"Derived TXT witness row changed");
        }
    }
    static final class Prepared{
        final Book book;final ProductDerivedPages.Envelope envelope;final RestoreRecord record;final Witness witness;final String rawSha;final long rawSize;final boolean graphic;
        Prepared(Book b,ProductDerivedPages.Envelope envelope,RestoreRecord r,Witness w,SourceProof raw,boolean graphic){book=b;this.envelope=envelope;record=r;witness=w;rawSha=raw.rawSha;rawSize=raw.size;this.graphic=graphic;}
    }
    static final class Duplicate{
        final UUID operation,rootEntry,rootIncarnation;final String rawSha;final long rawSize;final boolean graphic;
        Duplicate(UUID operation,Book root,SourceProof raw,boolean graphic){this.operation=operation;rootEntry=root.id;rootIncarnation=root.incarnation;rawSha=raw.rawSha;rawSize=raw.size;this.graphic=graphic;}
    }
    private static long rawLimit(String format){return "txt".equals(format)?1000000:"epub".equals(format)?25L*1024*1024:SourceProof.LEGACY_LIMIT;}
    private void verifyDuplicateLineage(State s,Lineage lineage,Payload current,List<Book> retired,ProductCatalogMutations.AbandonedImportProof abandoned)throws IOException{
        for(Book candidate:retired)if(!lineage.ancestors.containsKey(candidate.id)&&!abandoned.retry(candidate,s.revision))throw new IOException("Ambiguous derived live history");
        for(Book previous:lineage.ancestors.values())if(!previous.id.equals(lineage.root.id))need(payload(previous).same(current),"Derived duplicate ancestor payload changed");
    }
    private void verifyDuplicateCovers(Book current)throws IOException{
        if("cbz".equals(current.format)||"epub".equals(current.format)||"cbr".equals(current.format)){
            restoredMetadata(current); // validate exact metadata/slots without changing them
            for(Map.Entry<String,Ref> slot:current.refs.entrySet())if(!"source".equals(slot.getKey()))need(blobs.verify(slot.getValue()),"Derived duplicate cover unavailable");
        }
    }
    Duplicate duplicate(State s,Book current,Book admitted,ProductCatalogMutations.ClaimedOriginal source,List<Book> retired,ProductCatalogMutations.AbandonedImportProof abandoned,java.util.function.BooleanSupplier revoked)throws IOException{
        need(s.books.get(current.id)==current&&profile(current),"Derived duplicate live owner");
        Lineage chain=lineage(s,current);Payload p=proven(s,current,chain);
        verifyDuplicateLineage(s,chain,p,retired,abandoned);verifyDuplicateCovers(current);
        SourceProof proof=verifyRawClaim(current,p,admitted,source,revoked);
        return new Duplicate(source.operation(),chain.root,proof,p.pages!=null);
    }
    private SourceProof verifyRawClaim(Book historical,Payload p,Book admitted,ProductCatalogMutations.ClaimedOriginal source,java.util.function.BooleanSupplier revoked)throws IOException{
        Ref raw=admitted.refs.get("source");boolean cbr="cbr".equals(historical.format);
        need(admitted.representation==Representation.ORIGINAL&&historical.format.equals(admitted.format)&&admitted.refs.size()==(cbr?2:1)
            &&p.raw.equals(raw.sha)&&p.raw.equals(field(admitted,"contentHash"))&&raw.size<=rawLimit(historical.format),"Derived incoming raw fingerprint");
        if(cbr){need(source instanceof ProductCatalogMutations.ClaimedCbr&&p.pages!=null,"Derived CBR native pack capability");ProductCbrRestore.fresh(admitted);}
        SourceProof proof;try(InputStream in=source.consume(raw.id).open()){proof=SourceProof.read(in,raw.size,revoked);}
        need(proof.size==raw.size&&p.raw.equals(proof.rawSha)&&!revoked.getAsBoolean(),"Derived raw admission changed");
        if(cbr)verifyIncomingCbr(p,admitted,(ProductCatalogMutations.ClaimedCbr)source);
        need(!revoked.getAsBoolean(),"Derived admission revoked");return proof;
    }
    private static void verifyIncomingCbr(Payload p,Book admitted,ProductCatalogMutations.ClaimedCbr source)throws IOException{
        CbrPack.Index index=source.proveDerivedPack(admitted);
        p.pages.verifyCbr(index,admitted.refs.get("source"),admitted.refs.get("comicPages"));
        try{
            JSONObject metadata=new JSONObject(admitted.legacyMetadata);
            need(index.digest.equals(metadata.getString("cbrIndexSha"))&&index.pages.size()==metadata.getInt("cbrPageCount"),"Derived CBR native index metadata");
        }catch(JSONException e){throw new IOException("Derived CBR native index metadata",e);}
    }
    Prepared prepare(State s,Book old,Book admitted,ProductCatalogMutations.ClaimedOriginal source,java.util.function.BooleanSupplier revoked)throws IOException{
        Payload p=proven(s,old);Receipt removed=removal(s,store,old);
        SourceProof proof=verifyRawClaim(old,p,admitted,source,revoked);
        ProductDerivedPages.Envelope envelope=rebound(p,admitted.id,admitted.incarnation,revoked);Ref ref=new Ref(UUID.randomUUID(),envelope.sha,KIND,envelope.size);
        Book next=new Book(admitted.id,admitted.incarnation,old.title,old.format,old.aliases,old.collections,old.page,old.readerRecord,restoredMetadata(old),Collections.singletonMap("source",ref));
        LogicalRepository.distinctRestore(s,next,ref);RestoreRecord r=new RestoreRecord(source.operation(),removed.op,old.id,old.incarnation,next.id,next.incarnation,ref.id,s.revision,ref.sha,KIND,ref.size,false);
        return new Prepared(next,envelope,r,new Witness(s.revision,r,old,next,Purpose.BEGIN),proof,p.pages!=null);
    }
    Witness recheck(State s,RestoreRecord r,Book next,boolean complete,java.util.function.BooleanSupplier revoked)throws IOException{
        Book old=s.retired.get(r.oldEntry);need(profile(old)&&sameRestored(old,next)&&KIND.equals(r.kind)&&!r.done&&old.incarnation.equals(r.oldIncarnation),"Derived TXT pending owner");
        Receipt removed=removal(s,store,old);need(removed.op.equals(r.removal)&&removed.after<=r.before,"Derived TXT pending removal");
        Payload original=proven(s,old);ProductDerivedPages.Envelope expected=rebound(original,next.id,next.incarnation,revoked);Ref ref=next.refs.get("source");
        verifyReplacementRef(r,next,ref,expected);
        if(complete){Payload actual=payload(next);need(original.same(actual),"Derived TXT committed payload changed");}
        return new Witness(s.revision,r,old,next,complete?Purpose.COMPLETE:Purpose.ABANDON);
    }
    private static void verifyReplacementRef(RestoreRecord r,Book next,Ref ref,ProductDerivedPages.Envelope expected)throws IOException{
        need(ref.id.equals(r.media)&&next.id.equals(r.newEntry)&&next.incarnation.equals(r.newIncarnation)&&ref.sha.equals(r.sha)&&ref.size==r.size&&ref.sha.equals(expected.sha)&&ref.size==expected.size,"Derived TXT rebind proof changed");
    }
    void verifyConsumed(State s,Book old,Book child,RestoreRecord r)throws IOException{
        need(old.format.equals(child.format),"Derived reflow ancestry format");edge(s,store,child,old,r);Payload a=proven(s,old),b=proven(s,child);need(a.same(b),"Derived TXT consumed payload changed");
    }
}
