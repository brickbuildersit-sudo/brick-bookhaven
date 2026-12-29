package lab.bookhaven.transcript;

import java.io.ByteArrayOutputStream;
import java.io.DataOutputStream;
import java.io.IOException;
import java.nio.ByteBuffer;
import java.nio.CharBuffer;
import java.nio.charset.CharacterCodingException;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;

/**
 * Pure typed contract for a future, opt-in native transcript authority.
 * NOT a production admission API. Owner fields come from trusted native source
 * verification, never a request's claimed page count. Existing LAB20 unchanged.
 */
public final class TranscriptV2 {
    public static final int MAX_SOURCE_PAGES=1200; // existing PDF import limit
    public static final int MAX_SOURCE_BYTES=4*1024*1024; // existing synthetic lab limit
    public static final int MAX_RECORD_BYTES=16384; // existing per-record limit
    public static final int MAX_BLOCKS=32, MAX_BLOCK_CHARS=4000, MAX_PAGE_CHARS=16000;
    private static final Set<String> KINDS=Collections.unmodifiableSet(new HashSet<>(Arrays.asList(
        "heading","paragraph","note","annotation","page-number","running-header","running-footer")));

    private TranscriptV2(){}
    private static void require(boolean yes,String error)throws IOException{if(!yes)throw new IOException(error);}
    public static final class Owner {
        public final UUID entry,incarnation,source;
        public final String sha;
        public final int size,total;
        /** Native adapter must independently verify the PDF page count from the same immutable source. */
        public Owner(UUID entry,UUID incarnation,UUID source,String sha,int size,int total)throws IOException{
            require(entry!=null&&incarnation!=null&&source!=null&&sha!=null&&sha.matches("[0-9a-f]{64}"),"Owner identity");
            require(size>0&&size<=MAX_SOURCE_BYTES&&total>=1&&total<=MAX_SOURCE_PAGES,"Native source bound");
            this.entry=entry;this.incarnation=incarnation;this.source=source;this.sha=sha;this.size=size;this.total=total;
        }
        public boolean same(Owner b){return b!=null&&entry.equals(b.entry)&&incarnation.equals(b.incarnation)&&source.equals(b.source)&&sha.equals(b.sha)&&size==b.size&&total==b.total;}
    }
    public enum Extraction { NATIVE, OCR, EMPTY }
    public enum Status { PREPARING, READY, NO_TEXT }
    public static final class Block {
        public final String id,kind,text,chapter,sourceRef;
        public final int page,offset;
        public Block(String id,String kind,String text,int page,String chapter,int offset,String sourceRef){
            this.id=id;this.kind=kind;this.text=text;this.page=page;this.chapter=chapter;this.offset=offset;this.sourceRef=sourceRef;
        }
    }
    public static final class Chapter {
        public final String id,title;
        public Chapter(String id,String title){this.id=id;this.title=title;}
    }
    public static final class Page {
        public final Owner owner;
        public final int page,regions,length;
        public final String language;
        public final Extraction extraction;
        public final Integer confidence;
        public final List<Block> blocks;
        public final List<Chapter> chapters;
        public final boolean narrable;
        private final byte[] canonical;
        private Page(Owner owner,int page,String language,Extraction extraction,Integer confidence,int regions,List<Block> blocks,List<Chapter> chapters,int length)throws IOException{
            require(owner!=null&&page>=1&&page<=owner.total,"Page outside verified source");
            validateLanguage(language);
            require(extraction!=null&&(confidence==null||confidence>=0&&confidence<=100),"OCR confidence");
            require(extraction==Extraction.NATIVE?confidence==null&&regions==0:extraction==Extraction.OCR?regions==1||regions==2:confidence==null&&regions>=0&&regions<=2,"Extraction metadata");
            require(blocks!=null&&chapters!=null&&blocks.size()<=MAX_BLOCKS&&chapters.size()<=MAX_BLOCKS,"Block bound");
            require(extraction==Extraction.EMPTY||!blocks.isEmpty(),"Empty non-empty extraction");
            // Copy after checking size before examining fields. Do not retain mutable caller lists.
            this.blocks=Collections.unmodifiableList(new ArrayList<>(blocks));
            this.chapters=Collections.unmodifiableList(new ArrayList<>(chapters));
            this.owner=owner;this.page=page;this.language=language;this.extraction=extraction;this.confidence=confidence;this.regions=regions;this.length=length;
            String chapter=null;int offset=0,ci=0;boolean speaks=false;
            for(int i=0;i<this.blocks.size();i++){
                Block b=this.blocks.get(i);require(b!=null&&("p"+page+"-b"+i).equals(b.id)&&b.page==page&&b.offset==offset&&KINDS.contains(b.kind),"Stable source block identity");
                require(b.text!=null&&!b.text.trim().isEmpty()&&b.text.length()<=MAX_BLOCK_CHARS,"Text bound");
                // Same UTF-16 offset semantics as the existing JavaScript model (including surrogate pairs).
                strictUtf8(b.text);
                if(b.sourceRef!=null){require(b.sourceRef.length()<=128,"Source reference bound");strictUtf8(b.sourceRef);}
                if("heading".equals(b.kind)){
                    chapter=b.id;require(ci<this.chapters.size(),"Missing chapter");
                    Chapter c=this.chapters.get(ci++);require(c!=null&&chapter.equals(c.id)&&b.text.equals(c.title),"Chapter mismatch");
                }
                require(Objects.equals(chapter,b.chapter),"Chapter anchor mismatch");
                offset+=b.text.length()+2;require(offset<=MAX_PAGE_CHARS,"Page character bound");
                speaks|="heading".equals(b.kind)||"paragraph".equals(b.kind)||"note".equals(b.kind);
            }
            require(ci==this.chapters.size()&&length==offset,"Page declared length");
            narrable=speaks;
            canonical=canonicalPage(this);
            require(canonical.length<=MAX_RECORD_BYTES,"Canonical record bound");
        }
    }
    /** Transport adapter must separately check actual UTF-8 raw JSON envelope <=16384 before decoding. */
    public static Page page(Owner owner,int page,String language,Extraction extraction,Integer confidence,int regions,List<Block> blocks,List<Chapter> chapters,int length,int rawEnvelopeBytes)throws IOException{
        require(rawEnvelopeBytes>0&&rawEnvelopeBytes<=MAX_RECORD_BYTES,"Wire record bound");
        return new Page(owner,page,language,extraction,confidence,regions,blocks,chapters,length);
    }
    private static void validateLanguage(String v)throws IOException{
        require(v!=null&&v.length()<=35&&(v.isEmpty()||v.matches("(?i)[a-z]{2,3}(?:-[a-z0-9]{2,8}){0,3}")),"Language tag");
    }
    private static byte[] strictUtf8(String s)throws IOException{
        try{ByteBuffer b=StandardCharsets.UTF_8.newEncoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).encode(CharBuffer.wrap(s));byte[] bytes=new byte[b.remaining()];b.get(bytes);return bytes;}
        catch(CharacterCodingException e){throw new IOException("Invalid UTF-16",e);}
    }
    private static void str(DataOutputStream out,String value)throws IOException{
        if(value==null){out.writeInt(-1);return;}
        byte[] bytes=strictUtf8(value);out.writeInt(bytes.length);out.write(bytes);
    }
    private static byte[] canonicalPage(Page p)throws IOException{
        ByteArrayOutputStream buffer=new ByteArrayOutputStream();
        try(DataOutputStream d=new DataOutputStream(buffer)){
            d.writeInt(p.page);str(d,p.language);str(d,p.extraction.name());d.writeInt(p.confidence==null?-1:p.confidence);d.writeInt(p.regions);d.writeInt(p.length);d.writeInt(p.blocks.size());
            for(Block b:p.blocks){str(d,b.id);str(d,b.kind);str(d,b.text);d.writeInt(b.page);str(d,b.chapter);d.writeInt(b.offset);str(d,b.sourceRef);}
            // Chapters are derived exactly from headings, so not duplicated in digest.
        }
        return buffer.toByteArray();
    }
    public static final class Cursor {
        public final Owner owner;
        public final int done,textPages,emptyPages,chars,ocrPages,attempted,lowConfidence,unknownConfidence;
        public final String language,detectedLanguage;
        public final Status status;
        private Cursor(Owner owner,int done,int textPages,int emptyPages,int chars,int ocrPages,int attempted,int lowConfidence,int unknownConfidence,String language,String detectedLanguage,Status status){
            this.owner=owner;this.done=done;this.textPages=textPages;this.emptyPages=emptyPages;this.chars=chars;this.ocrPages=ocrPages;this.attempted=attempted;this.lowConfidence=lowConfidence;this.unknownConfidence=unknownConfidence;this.language=language;this.detectedLanguage=detectedLanguage;this.status=status;
        }
    }
    public static Cursor initial(Owner owner,String language)throws IOException{
        require(owner!=null,"Owner required");validateLanguage(language);
        return new Cursor(owner,0,0,0,0,0,0,0,0,language,"",Status.PREPARING);
    }
    /** Load only trusted durable projection; validate all cross-counter invariants. */
    public static Cursor restore(Owner owner,int done,int textPages,int emptyPages,int chars,int ocrPages,int attempted,int lowConfidence,int unknownConfidence,String language,String detected,Status status)throws IOException{
        require(owner!=null&&done>=0&&done<=owner.total&&textPages>=0&&textPages<=done&&emptyPages==done-textPages&&chars>=0&&chars<=(long)done*MAX_PAGE_CHARS&&ocrPages>=0&&ocrPages<=attempted&&attempted<=done&&lowConfidence>=0&&unknownConfidence>=0&&(long)lowConfidence+unknownConfidence<=ocrPages,"Cursor invariants");
        validateLanguage(language);validateLanguage(detected);require(detected.isEmpty()||detected.equals(language),"Detected language binding");
        require(status==(done<owner.total?Status.PREPARING:textPages>0?Status.READY:Status.NO_TEXT),"Cursor status");
        return new Cursor(owner,done,textPages,emptyPages,chars,ocrPages,attempted,lowConfidence,unknownConfidence,language,detected,status);
    }
    public static Cursor advance(Cursor prior,Owner current,Page p,String detected)throws IOException{
        require(prior!=null&&prior.owner.same(current)&&p!=null&&p.owner.same(current)&&prior.status==Status.PREPARING&&p.page==prior.done+1&&p.page<=current.total,"Stale or nonsequential transcript");
        validateLanguage(detected);require((prior.detectedLanguage.isEmpty()||prior.detectedLanguage.equals(detected))&&(detected.isEmpty()||detected.equals(p.language)),"Detected language drift");
        int text=prior.textPages+(p.narrable?1:0);
        int ocr=prior.ocrPages+(p.extraction==Extraction.OCR?1:0);
        return restore(current,p.page,text,p.page-text,prior.chars+p.length,ocr,
            prior.attempted+(p.extraction==Extraction.NATIVE?0:1),
            prior.lowConfidence+(p.extraction==Extraction.OCR&&p.confidence!=null&&p.confidence<75?1:0),
            prior.unknownConfidence+(p.extraction==Extraction.OCR&&p.confidence==null?1:0),
            p.language,detected,p.page<current.total?Status.PREPARING:text>0?Status.READY:Status.NO_TEXT);
    }
    /** Receipt includes immutable source identity and the exact persisted page/cursor. */
    public static String receipt(Owner owner,Page p,Cursor next)throws IOException{
        require(next!=null&&owner.same(next.owner)&&p!=null&&p.owner.same(owner)&&p.page==next.done,"Receipt owner");
        ByteArrayOutputStream buffer=new ByteArrayOutputStream();
        try(DataOutputStream out=new DataOutputStream(buffer)){
            str(out,"bookhaven-transcript-v2");str(out,owner.entry.toString());str(out,owner.incarnation.toString());str(out,owner.source.toString());str(out,owner.sha);out.writeInt(owner.size);out.writeInt(owner.total);
            out.writeInt(p.canonical.length);out.write(p.canonical);
            out.writeInt(next.done);out.writeInt(next.textPages);out.writeInt(next.emptyPages);out.writeInt(next.chars);out.writeInt(next.ocrPages);
            out.writeInt(next.attempted);out.writeInt(next.lowConfidence);out.writeInt(next.unknownConfidence);str(out,next.language);str(out,next.detectedLanguage);str(out,next.status.name());
        }
        try{StringBuilder result=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(buffer.toByteArray()))result.append(String.format(Locale.ROOT,"%02x",b&255));return result.toString();}
        catch(NoSuchAlgorithmException e){throw new IOException(e);}
    }
}
