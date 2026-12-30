package lab.bookhaven.logical;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.function.BooleanSupplier;
import org.json.*;
import lab.bookhaven.MediaLab;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Exact CBZ / CBR / graphical EPUB decoded-page provenance; original archives are never reconstructed. */
final class ProductDerivedPages {
    static final int WINDOW=512*1024;
    final NativeBlobPort.DerivedReadPermit permit;final JSONArray pages;final long offset,size;final String format;
    private final NativeBlobPort blobs;
    ProductDerivedPages(NativeBlobPort blobs,Book book,NativeBlobPort.DerivedReadPermit permit)throws IOException,JSONException{
        this.blobs=blobs;this.permit=permit;ProductLegacyDerivedV2.Header verified=permit.header();JSONObject header=verified.descriptor;
        require(permit.matches(book.id,book.incarnation,book.refs.get("source"))&&Arrays.asList("cbz","cbr","epub").contains(book.format)&&"decoded-pages".equals(header.getString("profile"))&&book.format.equals(header.getString("format")),"Derived graphic permit/profile");
        format=book.format;pages=canonicalPages(header.getJSONArray("pages"));offset=verified.payloadOffset;size=permit.ref.size-offset;
        require(size>0&&size<=400L*1024*1024,"Derived CBZ payload bound");verifyGraphic(book,pages.length());
    }
    private static void require(boolean ok,String label)throws IOException{if(!ok)throw new IOException(label);}
    private static JSONArray canonicalPages(JSONArray input)throws JSONException{
        JSONArray pages=new JSONArray();for(int i=0;i<input.length();i++){
            JSONObject p=input.getJSONObject(i);pages.put(new JSONObject().put("ordinal",p.get("ordinal")).put("name",p.get("name")).put("width",p.get("width")).put("height",p.get("height")).put("mime",p.get("mime")).put("offset",p.get("offset")).put("size",p.get("size")).put("sha",p.get("sha")));
        }return pages;
    }
    private static void verifyGraphic(Book book,int count)throws IOException,JSONException{
        JSONObject record=new JSONObject(book.readerRecord);require(book.page==0&&record.length()==(record.has("graphic")?1:0),"Derived CBZ reader profile");
        if(record.has("graphic")){
            if("epub".equals(book.format))ReaderDelta.mergeFixedEpub("{}",0,count,record.getJSONObject("graphic"));
            else ReaderDelta.merge("{}",book.format,0,"graphic",record.getJSONObject("graphic"),count);
        }
    }
    boolean same(ProductDerivedPages other){return other!=null&&format.equals(other.format)&&size==other.size&&pages.toString().equals(other.pages.toString());}
    /** Compare the independently admitted native RAR pack with the immutably
     * migrated ordered payload; native file offsets include the 48-byte header. */
    void verifyCbr(CbrPack.Index index,Ref raw,Ref pack)throws IOException{
        require("cbr".equals(format)&&index!=null&&index.source.sha.equals(raw.sha)&&index.source.size==raw.size
            &&index.packSize==pack.size&&index.pages.size()==pages.length(),"Derived CBR native source/count");
        try{
            long consumed=0;
            for(int i=0;i<pages.length();i++){
                JSONObject old=pages.getJSONObject(i);CbrPack.Page page=index.pages.get(i);
                verifyCbrPage(old,page,i,consumed);consumed+=page.size;
            }
            require(consumed==size,"Derived CBR native payload size");
        }catch(JSONException e){throw new IOException("Derived CBR native page descriptor",e);}
    }
    private static void verifyCbrPage(JSONObject old,CbrPack.Page page,int i,long consumed)throws IOException,JSONException{
        require(old.getInt("ordinal")==i+1&&old.getLong("offset")==consumed&&page.offset==48+consumed
            &&old.getString("name").equals(page.name)&&old.getString("mime").equals(page.mime)&&old.getInt("width")==page.width
            &&old.getInt("height")==page.height&&old.getInt("size")==page.size&&old.getString("sha").equals(page.sha),"Derived CBR exact ordered page mismatch");
    }
    static final class Envelope{
        final long size;final String sha;final MediaLab.Source source;
        Envelope(long size,String sha,MediaLab.Source source){this.size=size;this.sha=sha;this.source=source;}
        static Envelope text(byte[] bytes)throws IOException{return new Envelope(bytes.length,CatalogTranscriptStore.digest(bytes),()->new ByteArrayInputStream(bytes));}
    }
    Envelope rebound(String raw,String key,UUID entry,UUID incarnation,BooleanSupplier revoked)throws IOException{
        byte[] prefix=prefix(raw,key,entry,incarnation);long total=prefix.length+size;require(total<=ProductLegacyDerivedV2.MAX_SIZE,"Derived CBZ envelope bound");
        MediaLab.Source source=()->open(prefix,revoked);SourceProof proof;
        try(InputStream in=source.open()){proof=SourceProof.readVerifiedDerived(in,total,revoked);}
        require(proof.size==total&&!revoked.getAsBoolean(),"Derived CBZ rebind interrupted");return new Envelope(total,proof.rawSha,source);
    }
    private byte[] prefix(String raw,String key,UUID entry,UUID incarnation)throws IOException{
        try{JSONObject h=new JSONObject().put("version",2).put("representation","legacy-derived-v2").put("entryId",entry.toString()).put("incarnation",incarnation.toString()).put("format",format).put("historicalHash",raw).put("profile","decoded-pages").put("legacyKey",key).put("pages",pages);
            byte[] desc=h.toString().getBytes(StandardCharsets.UTF_8);require(desc.length<=1024*1024,"Derived CBZ header bound");ByteArrayOutputStream out=new ByteArrayOutputStream(desc.length+8);DataOutputStream wire=new DataOutputStream(out);wire.writeInt(0x42484c32);wire.writeInt(desc.length);wire.write(desc);wire.flush();return out.toByteArray();
        }catch(JSONException e){throw new IOException("Derived CBZ rebind header",e);}
    }
    /** Open before MediaLab.importNew takes its non-reentrant owner.lock. */
    private InputStream open(byte[] prefix,BooleanSupplier revoked)throws IOException{
        require(!revoked.getAsBoolean(),"Derived CBZ source revoked");VerifiedRangeReader reader=blobs.openVerifiedDerivedRead(permit);
        return new SequenceInputStream(new ByteArrayInputStream(prefix),new PayloadStream(reader,offset,size,revoked));
    }
    private static final class PayloadStream extends InputStream{
        private final VerifiedRangeReader reader;private final BooleanSupplier revoked;private long position,remaining;private InputStream window;private int inWindow;private boolean closed;
        PayloadStream(VerifiedRangeReader reader,long offset,long size,BooleanSupplier revoked){this.reader=reader;this.revoked=revoked;position=offset;remaining=size;}
        @Override public int read()throws IOException{byte[] one=new byte[1];return read(one,0,1)<0?-1:one[0]&255;}
        @Override public int read(byte[] bytes,int off,int len)throws IOException{
            if(off<0||len<0||off>bytes.length-len)throw new IndexOutOfBoundsException();if(len==0)return 0;
            try{return readWindow(bytes,off,len);}catch(IOException|RuntimeException failure){try{close();}catch(IOException close){failure.addSuppressed(close);}throw failure;}
        }
        private int readWindow(byte[] bytes,int off,int len)throws IOException{
            require(!closed&&!revoked.getAsBoolean(),"Derived CBZ stream revoked");if(remaining==0)return -1;
            if(window==null){inWindow=(int)Math.min(remaining,WINDOW);window=reader.range(position,inWindow);}
            int n=window.read(bytes,off,Math.min(len,inWindow));require(n>0&&n<=inWindow,"Derived CBZ payload truncated");position+=n;remaining-=n;inWindow-=n;
            if(inWindow==0){window.close();window=null;}return n;
        }
        @Override public long skip(long n)throws IOException{if(n<=0)return 0;throw new IOException("Complete decoded payload required");}
        @Override public void close()throws IOException{if(closed)return;closed=true;try{if(window!=null)window.close();}finally{reader.close();}}
    }
}
