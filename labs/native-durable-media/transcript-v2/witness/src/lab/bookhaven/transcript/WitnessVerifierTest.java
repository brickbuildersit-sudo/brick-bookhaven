package lab.bookhaven.transcript;
import java.io.IOException;
import java.util.*;
import static lab.bookhaven.transcript.TranscriptV2.*;

public final class WitnessVerifierTest {
    private static int checks;
    interface Attempt{void run()throws IOException;}
    static void check(boolean okay,String msg){if(!okay)throw new AssertionError(msg);checks++;}
    static void deny(Attempt action)throws IOException{try{action.run();throw new AssertionError("Unexpected witness");}catch(IOException expected){checks++;}}
    private static Owner owner(int pages)throws IOException{return new Owner(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),String.join("",Collections.nCopies(64,"a")),1000,pages);}
    private static Page page(Owner owner,int n)throws IOException{
        String text="Original "+n;Extraction e=n%3==0?Extraction.EMPTY:n%2==0?Extraction.OCR:Extraction.NATIVE;
        return TranscriptV2.page(owner,n,"es",e,e==Extraction.OCR?74:null,e==Extraction.OCR?2:0,e==Extraction.EMPTY?Collections.emptyList():Collections.singletonList(new Block("p"+n+"-b0","paragraph",text,n,null,0,null)),Collections.emptyList(),e==Extraction.EMPTY?0:text.length()+2,512);
    }
    public static void main(String[] ignored)throws Exception{
        Owner book=owner(1200);
        // Simulates database: fixed-size witness per original page; only two
        // neighboring witnesses fetched per bounded historical verification.
        Map<Integer,CursorWitness> index=new HashMap<>();
        Cursor current=initial(book,"es");CursorWitness before=null;
        for(int n=1;n<=book.total;n++){
            Page p=page(book,n);CursorWitness w=CursorWitness.create(book,p,"es",before);
            current=advance(current,book,p,"es");
            check(CursorWitness.same(current,w.after)&&receipt(book,p,current).equals(w.receipt),"append exact");
            index.put(n,w);before=w;
        }
        int fetches=0;
        for(int n=1;n<=book.total;n++){
            CursorWitness past=n==1?null:index.get(n-1),now=index.get(n);fetches+=n==1?1:2;
            check(CursorWitness.same(CursorWitness.verify(book,page(book,n),"es",past,now,current),now.after),"historical exact");
        }
        check(fetches==2399,"bounded 1/2 witness reads per original page");
        check(current.done==1200&&current.status==Status.READY&&current.textPages==800&&current.ocrPages==400&&current.attempted==800&&current.lowConfidence==400,"final counts");
        final Cursor latest=current;
        CursorWitness p=index.get(1198),c=index.get(1199);
        deny(()->CursorWitness.verify(book,page(book,1199),"es",index.get(1197),c,latest));
        deny(()->CursorWitness.verify(book,page(book,1199),"es",null,c,latest));
        deny(()->CursorWitness.verify(book,page(book,1199),"es",p,CursorWitness.load(c.after,c.receipt,(c.priorReceipt.startsWith("0")?"1":"0")+c.priorReceipt.substring(1)),latest));
        deny(()->CursorWitness.verify(book,page(book,1199),"es",p,CursorWitness.load(c.after,(c.receipt.startsWith("0")?"1":"0")+c.receipt.substring(1),c.priorReceipt),latest));
        Cursor altered=restore(book,c.after.done,c.after.textPages,c.after.emptyPages,c.after.chars+1,c.after.ocrPages,c.after.attempted,c.after.lowConfidence,c.after.unknownConfidence,c.after.language,c.after.detectedLanguage,c.after.status);
        deny(()->CursorWitness.verify(book,page(book,1199),"es",p,CursorWitness.load(altered,c.receipt,c.priorReceipt),latest));
        deny(()->CursorWitness.verify(book,page(book,1200),"es",index.get(1199),index.get(1200),index.get(1199).after));
        Owner other=owner(1200);deny(()->CursorWitness.create(other,page(book,1),"",null));
        deny(()->CursorWitness.verify(book,page(book,1),"es",null,index.get(1),initial(other,"")));
        // Valid-looking latest counter corruption must be denied.
        Cursor alteredHead=restore(book,latest.done,latest.textPages,latest.emptyPages,latest.chars+1,latest.ocrPages,latest.attempted,latest.lowConfidence,latest.unknownConfidence,latest.language,latest.detectedLanguage,latest.status);
        deny(()->CursorWitness.verify(book,page(book,1200),"es",index.get(1199),index.get(1200),alteredHead));
        System.out.println("Witness JVM "+checks+" checks PASS, 1200 pages, "+fetches+" fixed-size witness fetches (simulated store)");
    }
}
