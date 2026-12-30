package org.brick.bookhaven.r13;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;
import org.json.*;
import lab.bookhaven.logical.CbrPack;
import lab.bookhaven.logical.CbrPackPreparer;
import lab.bookhaven.logical.ProductCatalogMutations;
import lab.bookhaven.logical.ProductOriginalPolicy;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Actual parser, native prepared receipt and projection; synthetic pinned archive
 * bytes/pages supplied at the worker boundary (not an isolated Binder test). */
public final class ProductCbrMetadataNativeTest {
    private static final String RAW="ea39ef567139853449f2f9723beff8be452b04f0c9ed1e786e4753c9b3fc2a26";
    private static final byte[] INFO="<ComicInfo><Title>QA RAR4</Title><Series>Fixture</Series></ComicInfo>".getBytes(StandardCharsets.UTF_8);
    private static void need(boolean ok,String why){if(!ok)throw new AssertionError(why);}
    private static byte[] xml(String text){return text.getBytes(StandardCharsets.UTF_8);}
    private static String sha(byte[] data)throws IOException{
        try{StringBuilder b=new StringBuilder();for(byte x:MessageDigest.getInstance("SHA-256").digest(data))b.append(String.format(Locale.ROOT,"%02x",x&255));return b.toString();}
        catch(java.security.NoSuchAlgorithmException e){throw new IOException(e);}
    }
    private static Map<String,String> parse(String text)throws IOException{byte[] bytes=xml(text);return ProductOriginalPolicy.comicInfo(bytes,sha(bytes));}
    public static void parser()throws Exception{
        Map<String,String> pinned=ProductOriginalPolicy.comicInfo(INFO,sha(INFO));
        need(pinned.size()==2&&"QA RAR4".equals(pinned.get("title"))&&"Fixture".equals(pinned.get("series")),"Pinned ComicInfo fields");
        Map<String,String> rich=parse("<ComicInfo><Title>  A &amp; B <Part>dos</Part>  </Title><Title>Ignore second</Title><Series>Saga</Series><Number>2.5</Number><Volume>3</Volume><Writer>Writer</Writer><Manga>YesAndRightToLeft</Manga><Unknown>not metadata</Unknown></ComicInfo>");
        need(rich.size()==6&&"A & B dos".equals(rich.get("title"))&&"Saga".equals(rich.get("series"))&&"2.5".equals(rich.get("number"))&&"3".equals(rich.get("volume"))&&"Writer".equals(rich.get("writer"))&&"YesAndRightToLeft".equals(rich.get("manga")),"ComicInfo first tags/fields");
        for(String invalid:Arrays.asList("<ComicInfo><Title>broken","<Other><Title>foreign</Title></Other>","<!DOCTYPE ComicInfo SYSTEM 'https://invalid.example/x'><ComicInfo><Title>unsafe</Title></ComicInfo>",
            "<!DOCTYPE ComicInfo [<!ENTITY ex SYSTEM 'file:///private/invalid'>]><ComicInfo><Title>&ex;</Title></ComicInfo>","<ComicInfo><Title>&unknown;</Title></ComicInfo>"))
            need(parse(invalid).isEmpty(),"Malformed/unsafe ComicInfo accepted");
        need(parse("<ComicInfo><Unknown>nothing</Unknown></ComicInfo>").isEmpty(),"Unknown field accepted");
        Map<String,String> firstBlank=parse("<ComicInfo><Title> </Title><Title>Ignored</Title><Series></Series><Series>Ignored</Series><Writer>Writer</Writer></ComicInfo>");
        need(firstBlank.size()==1&&"Writer".equals(firstBlank.get("writer")),"First blank tag must stay absent and hide later duplicates");
        try{ProductOriginalPolicy.comicInfo(INFO,RAW);throw new AssertionError("Wrong worker metadata SHA accepted");}catch(IOException expected){}
        byte[] tooLarge=new byte[65537];try{ProductOriginalPolicy.comicInfo(tooLarge,sha(tooLarge));throw new AssertionError("Oversize ComicInfo accepted");}catch(IOException expected){}
    }
    private static CbrPack.StagedPage page(Path stage,byte[] raw,int from,int size,String name,String expected)throws IOException{
        byte[] bytes=Arrays.copyOfRange(raw,from,from+size);if(!sha(bytes).equals(expected))throw new IOException("Pinned RAR PNG");
        Path file=Files.createTempFile(stage,"page-",".png");Files.write(file,bytes);return new CbrPack.StagedPage(file,name,"image/png",100,150,size,expected);
    }
    private static CbrPackPreparer.Prepared prepare(Path root,byte[] raw,CbrPack.Source source,Map<String,String> fields)throws IOException{
        if(!RAW.equals(source.sha)||source.size!=raw.length||!RAW.equals(sha(raw)))throw new IOException("Pinned RAR raw");
        Path stage=Files.createTempDirectory(root,"metadata-pack-");
        CbrPack.StagedPage p1=page(stage,raw,532,311,"pages/1.png","37eed28940b433845816a745f20a0145b5c98790c756412040a4a542059896cd"),p2=page(stage,raw,177,312,"pages/2.png","209b2260737cdcae9ec5d2eceab778fce55c13c4892261d08416064286c44fbc");
        Path packed=stage.resolve("pages.bhp");CbrPack.Built built=CbrPack.build(packed,source,Arrays.asList(p1,p2));
        return new CbrPackPreparer.Prepared(packed,built,fields);
    }
    private static Map<String,String> pinnedInfo(Path root,byte[] raw)throws IOException{
        byte[] bytes=Arrays.copyOfRange(raw,65,134);if(!Arrays.equals(bytes,INFO))throw new IOException("Pinned RAR ComicInfo bytes");
        File file=Files.createTempFile(root,"comic-info-",".xml").toFile();Files.write(file.toPath(),bytes);
        Map<String,String> parsed=ProductCbrPreparer.readComicInfo(file,sha(bytes));need(!file.exists(),"Worker metadata stage retained");return parsed;
    }
    public static final class Admission implements ProductCatalogMutations.NativeAdmission,AutoCloseable{
        final ProductNativeAdmission nativeAdmission;final Path root;final byte[] raw;
        public Admission(Path root,byte[] raw)throws Exception{
            this.root=root;this.raw=raw.clone();Map<String,String> fields=pinnedInfo(root,raw);
            nativeAdmission=new ProductNativeAdmission(()->true,(selected,source,cancelled)->{
                if(cancelled.getAsBoolean()||!RAW.equals(sha(this.raw)))throw new IOException("Synthetic CBR claim retired");
                return prepare(root,this.raw,source,fields);
            });
        }
        public UUID issue(String origin,String title,List<String> collections)throws Exception{
            Path selected=Files.createTempFile(root,"selected-cbr-",".cbr");Files.write(selected,raw);
            JSONObject metadata=new JSONObject().put("sourceName",title);
            if("drive".equals(origin))metadata.put("driveId","synthetic-drive-id");
            return nativeAdmission.issue(origin,1,selected.toFile(),title,"cbr",raw.length,Collections.emptyList(),collections,metadata.toString(),()->true);
        }
        public ProductCatalogMutations.ClaimedOriginal claim(String origin,UUID receipt,long generation)throws IOException{return nativeAdmission.claim(origin,receipt,generation);}
        public void close(){nativeAdmission.close();}
    }
    /** Same merge used by receivePages: later absent/blank fields never erase earlier populated values. */
    private static void mergeBlankWorkerRows(Path root)throws Exception{
        Map<String,String> merged=new LinkedHashMap<>();
        for(String text:Arrays.asList("<ComicInfo><Title>Earlier</Title><Series>Saga</Series></ComicInfo>","<ComicInfo><Title> </Title><Series></Series><Series>Ignored</Series><Writer>New Writer</Writer></ComicInfo>")){
            byte[] bytes=xml(text);File file=Files.createTempFile(root,"comic-info-merge-",".xml").toFile();Files.write(file.toPath(),bytes);
            merged.putAll(ProductCbrPreparer.readComicInfo(file,sha(bytes)));need(!file.exists(),"ComicInfo merge worker stage retained");
        }
        need(merged.size()==3&&"Earlier".equals(merged.get("title"))&&"Saga".equals(merged.get("series"))&&"New Writer".equals(merged.get("writer")),"Later blank ComicInfo erased valid metadata");
    }
    public static void display(Path root,byte[] raw)throws Exception{
        parser();mergeBlankWorkerRows(root);Map<String,String> fields=parse("<ComicInfo><Title>Comic title</Title><Series>Saga</Series><Number>2.5</Number><Volume>3</Volume><Writer>Writer</Writer><Manga>YesAndRightToLeft</Manga></ComicInfo>");
        CbrPackPreparer.Prepared rich=prepare(root,raw,new CbrPack.Source(RAW,raw.length),fields);JSONObject record=new JSONObject().put("contentHash",RAW);
        ProductCbrMetadata display=ProductCbrMetadata.apply("saf","file.cbr",Collections.emptyList(),record,rich);JSONObject metadata=record.getJSONObject("metadata");
        need(display.title.equals("Comic title")&&metadata.getString("number").equals("2.5")&&metadata.getString("volume").equals("3")&&metadata.getString("author").equals("Writer")&&metadata.getString("direction").equals("rtl")&&metadata.getInt("pages")==2&&record.getString("contentHash").equals(RAW),"ComicInfo rich presentation/identity");
        need(new JSONObject(display.collections.get(0)).getString("id").equals("series:Saga"),"ComicInfo series collection");
        List<String> explicit=Collections.singletonList(new JSONObject().put("id","chosen").put("title","Chosen").toString());
        need(ProductCbrMetadata.apply("saf","file.cbr",explicit,new JSONObject(),rich).collections.equals(explicit),"Explicit collection overwritten");
        ProductCbrMetadata drive=ProductCbrMetadata.apply("drive","Provider title",Collections.emptyList(),new JSONObject(),rich);
        need(drive.title.equals("Provider title")&&drive.collections.isEmpty(),"Drive title/path guessed");
        CbrPackPreparer.Prepared missing=new CbrPackPreparer.Prepared(rich.file,rich.built,Collections.emptyMap());ProductCbrMetadata fallback=ProductCbrMetadata.apply("saf","filename.cbr",Collections.emptyList(),new JSONObject(),missing);
        need(fallback.title.equals("filename")&&fallback.collections.isEmpty(),"Absent ComicInfo fallback");
        String longValue=String.join("",Collections.nCopies(140,"書"));Map<String,String> longInfo=parse("<ComicInfo><Title>"+longValue+"</Title><Series>"+longValue+"</Series></ComicInfo>");
        JSONObject longRecord=new JSONObject();ProductCbrMetadata bounded=ProductCbrMetadata.apply("saf","file.cbr",Collections.emptyList(),longRecord,new CbrPackPreparer.Prepared(rich.file,rich.built,longInfo));
        need(bounded.title.getBytes(StandardCharsets.UTF_8).length<=200&&bounded.collections.isEmpty()&&longRecord.getJSONObject("metadata").getString("series").equals(longValue),"Long metadata must not create truncated collection identity");
        Path stage=rich.file.getParent();if(!stage.getParent().equals(root))throw new IOException("Unexpected synthetic metadata stage");ProductCbrPreparer.deleteStage(stage,null);
    }
}
