package org.brick.bookhaven.r13;

import java.io.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.zip.*;
import org.json.JSONObject;
import lab.bookhaven.MediaLab;
import lab.bookhaven.logical.ProductCatalogMutations;
import lab.bookhaven.logical.ProductOriginalPolicy;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Actual native receipt and normalizer, only synthetic archive bytes. */
public final class ProductEpubCoverNativeTest {
    public static final String MODERN_SHA="f8b4c4790ec641c6772e7156c15f68c1a429d60bd1b774314795f2d58d34eded";
    public static final String LEGACY_SHA="0cd5d3d4a236abafa09b70b435094869d16eec813f952020955aed35083461dc";
    private static final byte[] MODERN=Base64.getDecoder().decode("iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAADG0lEQVR4AQEQA+/8ACoqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKgAqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioAKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqACoqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKgAqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioAKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqACoqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKgAqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioAKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqACoqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKgAqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioAKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqACoqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKgAqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioAKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqACoqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKioqKv5QfgFxPejtAAAAAElFTkSuQmCC");
    private static final byte[] LEGACY=Base64.getDecoder().decode("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAA00lEQVR4AQHIADf/AAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQABAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQABAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEAAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQABAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQFLyADBmX8CAgAAAABJRU5ErkJggg==");
    private static void need(boolean ok,String message){if(!ok)throw new AssertionError(message);}
    private interface Checked{void run()throws Exception;}
    private static void denied(Checked action)throws Exception{try{action.run();throw new AssertionError("Unsafe EPUB cover accepted");}catch(IOException expected){}}
    private static void entry(ZipOutputStream zip,String name,byte[] bytes)throws IOException{
        CRC32 crc=new CRC32();crc.update(bytes);ZipEntry e=new ZipEntry(name);e.setMethod(ZipEntry.STORED);e.setSize(bytes.length);e.setCompressedSize(bytes.length);e.setCrc(crc.getValue());e.setTime(315532800000L);
        zip.putNextEntry(e);zip.write(bytes);zip.closeEntry();
    }
    private static void text(ZipOutputStream zip,String name,String value)throws IOException{entry(zip,name,value.getBytes(StandardCharsets.UTF_8));}
    private static String opf(int mode){
        String meta=mode==2?"":"<meta name=\"cover\" content=\"legacy\"/>";
        String modern=mode==0||mode==2?"":" properties=\"cover-image\"";
        String href=mode==3?"../../escape.png":"cover.png",mime=mode==4?"image/jpeg":"image/png";
        return "<package xmlns=\"http://www.idpf.org/2007/opf\" version=\""+(mode==0?"2.0":"3.0")+"\"><metadata>"+meta+"</metadata><manifest><item id=\"legacy\" href=\"images/1.png\" media-type=\"image/png\"/><item id=\"modern\" href=\""+href+"\" media-type=\""+mime+"\""+modern+"/><item id=\"c1\" href=\"c1.xhtml\" media-type=\"application/xhtml+xml\"/></manifest><spine><itemref idref=\"c1\"/></spine></package>";
    }
    public static byte[] fixture(int mode)throws IOException{
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        try(ZipOutputStream zip=new ZipOutputStream(out)){
            text(zip,"mimetype","application/epub+zip");
            text(zip,"META-INF/container.xml","<container xmlns=\"urn:oasis:names:tc:opendocument:xmlns:container\"><rootfiles><rootfile full-path=\"OEBPS/content.opf\"/></rootfiles></container>");
            text(zip,"OEBPS/content.opf",opf(mode));text(zip,"OEBPS/c1.xhtml","<html xmlns=\"http://www.w3.org/1999/xhtml\"><body><p>Primera pagina sintetica.</p></body></html>");
            entry(zip,"OEBPS/cover.png",MODERN);entry(zip,"OEBPS/images/1.png",LEGACY);
        }
        return out.toByteArray();
    }
    public static void extraction(Path root)throws Exception{
        for(int mode=0;mode<5;mode++){
            Path file=Files.createTempFile(root,"cover-fixture-",".epub");Files.write(file,fixture(mode));
            try{
                if(mode>=3){denied(()->ProductOriginalPolicy.embeddedEpubCover(file,()->false));continue;}
                ProductOriginalPolicy.EpubCover cover=ProductOriginalPolicy.embeddedEpubCover(file,()->false);
                if(mode==2){need(cover==null,"Coverless EPUB fabricated image");continue;}
                need(cover!=null&&"image/png".equals(cover.mime)&&cover.sha.equals(mode==0?LEGACY_SHA:MODERN_SHA)&&cover.path.equals(mode==0?"OEBPS/images/1.png":"OEBPS/cover.png"),"EPUB2/3 exact selected path/raw SHA");
                denied(()->ProductOriginalPolicy.embeddedEpubCover(file,()->true));
            }finally{Files.delete(file);}
        }
    }
    public static final class Admission implements ProductCatalogMutations.NativeAdmission,AutoCloseable {
        private final ProductNativeAdmission nativeAdmission=new ProductNativeAdmission(()->true,(source,ref,cancel)->{throw new IOException("No CBR in EPUB fixture");});
        private final Path root;private final boolean tamper;private final Runnable afterExtract;private Path selected;
        public Admission(Path root,boolean tamper){this(root,tamper,()->{});}
        public Admission(Path root,boolean tamper,Runnable afterExtract){this.root=root;this.tamper=tamper;this.afterExtract=afterExtract;}
        public UUID issue(byte[] bytes)throws Exception{
            selected=Files.createTempFile(root,"selected-",".epub");Files.write(selected,bytes);
            return nativeAdmission.issue("saf",1,selected.toFile(),"QA regenerated EPUB","epub",bytes.length,Collections.emptyList(),Collections.emptyList(),new JSONObject().toString(),()->true);
        }
        public ProductCatalogMutations.ClaimedOriginal claim(String origin,UUID id,long generation)throws IOException{
            ProductCatalogMutations.ClaimedEpub actual=(ProductCatalogMutations.ClaimedEpub)nativeAdmission.claim(origin,id,generation);
            return new ProductCatalogMutations.ClaimedEpub(){
                public Book book(){return actual.book();}public UUID operation(){return actual.operation();}
                public MediaLab.Source consume(UUID media)throws IOException{return actual.consume(media);}
                public ProductCatalogMutations.ClaimedEmbeddedCover extractEmbeddedCover(long revision,Book owner,UUID restoration,String rawSha,long rawSize)throws IOException{
                    if(tamper)try(RandomAccessFile file=new RandomAccessFile(selected.toFile(),"rw")){int old=file.read();file.seek(0);file.write(old^1);}
                    ProductCatalogMutations.ClaimedEmbeddedCover result=actual.extractEmbeddedCover(revision,owner,restoration,rawSha,rawSize);
                    if(result!=null){checkBinding(result,revision,owner,restoration,rawSha,rawSize);afterExtract.run();}
                    return result;
                }
                public void close()throws IOException{actual.close();}
            };
        }
        private static void checkBinding(ProductCatalogMutations.ClaimedEmbeddedCover result,long revision,Book owner,UUID restoration,String sha,long size)throws IOException{
            try{
                denied(()->result.verifyBinding(revision+1,owner,restoration,sha,size));
                denied(()->result.verifyBinding(revision,owner,UUID.randomUUID(),sha,size));
                denied(()->result.verifyBinding(revision,owner,restoration,sha,size+1));
                denied(()->result.verifyBinding(revision,owner,restoration,(sha.startsWith("0")?"1":"0")+sha.substring(1),size));
                Book foreign=new Book(UUID.randomUUID(),owner.incarnation,owner.title,owner.format,owner.aliases,owner.collections,owner.page,owner.readerRecord,owner.legacyMetadata,owner.refs);
                denied(()->result.verifyBinding(revision,foreign,restoration,sha,size));
            }catch(IOException failure){throw failure;}catch(Exception failure){throw new IOException("Cover binding test",failure);}
        }
        public void close(){nativeAdmission.close();}
    }
}
