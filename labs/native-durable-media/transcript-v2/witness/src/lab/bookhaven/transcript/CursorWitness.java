package lab.bookhaven.transcript;

import java.io.IOException;
import static lab.bookhaven.transcript.TranscriptV2.*;

/** Constant-size private witness for exact indexed ordinal reads/replay. */
public final class CursorWitness {
    public final Cursor after;
    public final String receipt,priorReceipt;
    private CursorWitness(Cursor after,String receipt,String priorReceipt){
        this.after=after;this.receipt=receipt;this.priorReceipt=priorReceipt;
    }
    private static void require(boolean okay,String error)throws IOException{if(!okay)throw new IOException(error);}
    private static boolean digest(String s){return s!=null&&s.matches("[0-9a-f]{64}");}
    public static CursorWitness load(Cursor after,String receipt,String priorReceipt)throws IOException{
        require(after!=null&&after.done>=1&&digest(receipt)&&priorReceipt!=null&&(after.done==1?priorReceipt.isEmpty():digest(priorReceipt)),"Cursor witness shape");
        return new CursorWitness(after,receipt,priorReceipt);
    }
    public static boolean same(Cursor a,Cursor b){
        return a!=null&&b!=null&&a.owner.same(b.owner)&&a.done==b.done&&a.textPages==b.textPages&&a.emptyPages==b.emptyPages&&a.chars==b.chars&&
            a.ocrPages==b.ocrPages&&a.attempted==b.attempted&&a.lowConfidence==b.lowConfidence&&a.unknownConfidence==b.unknownConfidence&&
            a.language.equals(b.language)&&a.detectedLanguage.equals(b.detectedLanguage)&&a.status==b.status;
    }
    /** Current and prior witness have been fetched by exact composite owner/page PK.
     * Current page must be redecoded and receipt recomputed. No long prefix scan.
     * Prior witness is append-time verified and immutable in the private authority;
     * not a cryptographic attestation against adversarial database rewrite. */
    public static Cursor verify(Owner owner,Page page,String detected,CursorWitness previous,CursorWitness current,Cursor latest)throws IOException{
        require(owner!=null&&page!=null&&current!=null&&page.owner.same(owner)&&current.after.owner.same(owner)&&page.page==current.after.done,"Witness source/ordinal");
        require(latest==null||latest.owner.same(owner)&&latest.done>=page.page,"Witness ahead of durable head");
        Cursor before;
        if(page.page==1){require(previous==null&&current.priorReceipt.isEmpty(),"Unexpected predecessor");before=initial(owner,"");}
        else{
            require(previous!=null&&previous.after.owner.same(owner)&&previous.after.done==page.page-1&&previous.receipt.equals(current.priorReceipt),"Witness predecessor");
            before=previous.after;
        }
        Cursor actual=advance(before,owner,page,detected);
        require(same(actual,current.after)&&receipt(owner,page,actual).equals(current.receipt),"Witness receipt/projection mismatch");
        if(latest!=null&&latest.done==page.page)require(same(actual,latest),"Latest witness differs from head");
        return actual;
    }
    public static CursorWitness create(Owner owner,Page page,String detected,CursorWitness previous)throws IOException{
        require(page!=null&&(page.page==1&&previous==null||page.page>1&&previous!=null&&previous.after.done==page.page-1),"Witness chronology");
        Cursor before=previous==null?initial(owner,""):previous.after;
        Cursor next=advance(before,owner,page,detected);
        return load(next,receipt(owner,page,next),previous==null?"":previous.receipt);
    }
}
