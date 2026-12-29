package lab.bookhaven.transcript;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import static lab.bookhaven.transcript.TranscriptV2.*;

/** Migration validation only, for the old exact two-page synthetic format.
 * Adapter must read under native authority lock, use strict duplicate-rejecting
 * JSON parser and supply identical stored byte strings; no writes by this class. */
public final class LegacyV1 {
    @FunctionalInterface public interface StrictParser { Object parse(String raw)throws IOException; }
    public static final class Verified {
        public final Page page;public final Cursor cursor;public final String receipt;
        private Verified(Page p,Cursor c,String receipt){page=p;cursor=c;this.receipt=receipt;}
    }
    private static final Set<String> REQUIRED=Collections.unmodifiableSet(new HashSet<>(Arrays.asList("schema","total","size","done","textPages","emptyPages","charCount","language","status","ocrPages","ocrAttemptedPages","ocrLowConfidencePages","error")));
    private LegacyV1(){}
    private static void require(boolean yes,String err)throws IOException{if(!yes)throw new IOException(err);}
    private static boolean exact(Object x,int expected){return x instanceof Number&&((Number)x).doubleValue()==expected;}
    private static String digest(byte[] bytes)throws IOException{
        try{StringBuilder s=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(bytes))s.append(String.format(Locale.ROOT,"%02x",b&255));return s.toString();}
        catch(NoSuchAlgorithmException e){throw new IOException(e);}
    }
    public static Verified validate(Owner owner,Cursor prior,int ordinal,String storedSourceHash,String rawDocument,String rawMetadata,String oldDigest,StrictParser parser)throws IOException{
        require(owner!=null&&owner.total==2&&prior!=null&&prior.owner.same(owner)&&ordinal==prior.done+1&&ordinal<=2&&owner.sha.equals(storedSourceHash),"Legacy source/revision conflict");
        require(rawDocument!=null&&rawMetadata!=null&&parser!=null&&rawDocument.length()+rawMetadata.length()+1<=MAX_RECORD_BYTES,"Legacy envelope");
        byte[] envelope=(rawDocument+"\n"+rawMetadata).getBytes(StandardCharsets.UTF_8);
        require(envelope.length<=MAX_RECORD_BYTES&&digest(envelope).equals(oldDigest),"Legacy stored digest");
        Page page=TranscriptFields.decode(owner,ordinal,parser.parse(rawDocument),envelope.length);
        require(page.extraction==Extraction.NATIVE&&page.narrable,"Legacy page needs manual reconciliation");
        Object obj=parser.parse(rawMetadata);require(obj instanceof Map,"Legacy metadata object");Map<?,?> m=(Map<?,?>)obj;
        Set<Object> keys=new HashSet<>(m.keySet());boolean hasDetected=keys.remove("detectedLanguage");require(keys.equals(REQUIRED),"Legacy metadata fields");
        require(exact(m.get("schema"),2)&&exact(m.get("total"),2)&&exact(m.get("size"),owner.size)&&exact(m.get("done"),ordinal)&&exact(m.get("emptyPages"),0)
            &&exact(m.get("ocrAttemptedPages"),0)&&exact(m.get("ocrLowConfidencePages"),0)&&page.language.equals(m.get("language"))&&"".equals(m.get("error")),"Legacy metadata mismatch");
        require((ordinal==2?"ready":"preparing").equals(m.get("status"))&&m.get("ocrPages") instanceof List&&((List<?>)m.get("ocrPages")).isEmpty(),"Legacy status");
        Object text=m.get("textPages");require(text instanceof List&&((List<?>)text).size()==ordinal,"Legacy text page index");
        for(int i=0;i<ordinal;i++)require(exact(((List<?>)text).get(i),i+1),"Legacy text page sequence");
        Object detected=hasDetected?m.get("detectedLanguage"):"";require(detected instanceof String,"Legacy detected language");
        Cursor next=advance(prior,owner,page,(String)detected);
        require(exact(m.get("charCount"),next.chars),"Legacy char cursor");
        return new Verified(page,next,receipt(owner,page,next));
    }
}
