package lab.bookhaven.logical;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Recomputes the journal's ordered transcript commitment only from the shared
 * native catalog/vault and typed sealed pages. No renderer completion flag.
 * Provider must admit an exact SHADOW read-only lease (COPYING or SEALED).
 */
final class ShadowTranscriptWitness {
    interface ProofProvider {CatalogPdfLease open(Book book)throws Exception;}
    private static String hash(String... fields)throws IOException {
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        try(DataOutputStream data=new DataOutputStream(out)){
            for(String field:fields){byte[] bytes=field.getBytes(StandardCharsets.UTF_8);data.writeInt(bytes.length);data.write(bytes);}
        }
        return CatalogTranscriptStore.digest(out.toByteArray());
    }
    private static String n(long value){return Long.toString(value);}
    static boolean complete(CatalogTranscriptStore transcripts,State state,String export,String expected,ProofProvider proof)throws IOException{
        if(state.mode!=Mode.SHADOW||!export.equals(state.exportDigest)||!CatalogTranscriptStore.isSha(expected)||!transcripts.shadowCoverage(export,state.revision))return false;
        List<Book> ordered=new ArrayList<>();
        for(Book book:state.books.values())if("pdf".equals(book.format))ordered.add(book);
        ordered.sort(Comparator.comparing(b->b.id.toString()));
        String root=hash("bookhaven-shadow-transcripts-v1");
        for(Book book:ordered){
            try(CatalogPdfLease lease=proof.open(book)){
                CatalogTranscriptStore.Owner owner=lease.owner.shadow(export,true);
                String row=bookWitness(transcripts,book,owner);
                root=hash(root,row);
            }catch(IOException e){throw e;}catch(Exception e){throw new IOException("Shadow transcript proof",e);}
        }
        return root.equals(expected)&&transcripts.shadowCoverage(export,state.revision);
    }
    private static String bookWitness(CatalogTranscriptStore store,Book b,CatalogTranscriptStore.Owner o)throws IOException{
        Ref ref=b.refs.get("source");
        if(ref==null||!b.id.equals(o.entry)||!b.incarnation.equals(o.incarnation)||!ref.id.equals(o.source)||!ref.sha.equals(o.sha)||ref.size!=o.size)throw new IOException("Shadow transcript source witness");
        CatalogTranscriptStore.Head h=store.metadata(o);
        String prefix=hash(b.id.toString(),b.incarnation.toString(),ref.id.toString(),ref.sha,n(ref.size));
        if(h==null){
            if(store.hasLegacy(o))throw new IOException("Unmigrated native legacy transcript");
            return hash(prefix,"absent");
        }
        if(store.hasIncomplete(o,h.epoch))throw new IOException("Incomplete shadow transcript");
        String row=hash(prefix,"present",n(o.pages),n(h.done),h.language,h.detected,n(h.text),n(h.chars),n(h.ocr),n(h.attempted),n(h.low));
        for(int page=1;page<=h.done;page++){
            CatalogTranscriptStore.Seal seal=store.read(o,h.epoch,page);
            row=hash(row,n(page),seal.digest);
        }
        return row;
    }
}
