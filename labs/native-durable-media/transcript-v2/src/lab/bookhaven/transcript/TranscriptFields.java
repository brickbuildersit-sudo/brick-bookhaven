package lab.bookhaven.transcript;

import java.io.IOException;
import java.util.*;
import static lab.bookhaven.transcript.TranscriptV2.*;

/** Strict projection of already parsed, independently size-bounded extractor JSON.
 * No arbitrary input parsing at this boundary; Android adapter must use its strict
 * duplicate-rejecting parser before conversion and measure raw UTF-8 itself. */
public final class TranscriptFields {
    private TranscriptFields(){}
    private static void require(boolean yes,String label)throws IOException{if(!yes)throw new IOException(label);}
    private static Map<?,?> object(Object value,String... names)throws IOException{
        require(value instanceof Map,"Object required");Map<?,?> row=(Map<?,?>)value;
        require(row.size()==names.length&&row.keySet().equals(new HashSet<>(Arrays.asList(names))),"Exact fields required");
        return row;
    }
    private static int integer(Object v,int max)throws IOException{
        require(v instanceof Number,"Integer required");
        double n=((Number)v).doubleValue();require(Double.isFinite(n)&&n>=0&&n<=max&&n==Math.floor(n),"Integer bound");
        return (int)n;
    }
    private static String text(Object v,int cap,boolean nullable)throws IOException{
        if(v==null&&nullable)return null;
        require(v instanceof String&&((String)v).length()<=cap,"String field");
        return (String)v;
    }
    private static List<?> list(Object v)throws IOException{
        require(v instanceof List&&((List<?>)v).size()<=MAX_BLOCKS,"List bound");
        return (List<?>)v;
    }
    public static Page decode(Owner owner,int requestedPage,Object raw,int actualEnvelopeUtf8Bytes)throws IOException{
        require(actualEnvelopeUtf8Bytes>0&&actualEnvelopeUtf8Bytes<=MAX_RECORD_BYTES,"Transport bytes");
        Map<?,?> d=object(raw,"version","format","sourcePage","language","extraction","ocrConfidence","ocrRegions","blocks","chapters","length");
        require(integer(d.get("version"),1)==1&&"pdf".equals(d.get("format"))&&integer(d.get("sourcePage"),MAX_SOURCE_PAGES)==requestedPage,"PDF page mapping");
        String method=text(d.get("extraction"),6,false);
        Extraction extraction;
        switch(method){case "native":extraction=Extraction.NATIVE;break;case "ocr":extraction=Extraction.OCR;break;case "empty":extraction=Extraction.EMPTY;break;default:throw new IOException("Extraction kind");}
        Object confidence=d.get("ocrConfidence");Integer conf=confidence==null?null:integer(confidence,100);
        List<Block> blocks=new ArrayList<>();
        for(Object v:list(d.get("blocks"))){
            Map<?,?> b=object(v,"id","kind","text","sourcePage","chapter","offset","sourceRef");
            blocks.add(new Block(text(b.get("id"),24,false),text(b.get("kind"),24,false),text(b.get("text"),MAX_BLOCK_CHARS,false),
                integer(b.get("sourcePage"),MAX_SOURCE_PAGES),text(b.get("chapter"),24,true),integer(b.get("offset"),MAX_PAGE_CHARS),text(b.get("sourceRef"),128,true)));
        }
        List<Chapter> chapters=new ArrayList<>();
        for(Object v:list(d.get("chapters"))){
            Map<?,?> c=object(v,"id","title");chapters.add(new Chapter(text(c.get("id"),24,false),text(c.get("title"),MAX_BLOCK_CHARS,false)));
        }
        return page(owner,requestedPage,text(d.get("language"),35,false),extraction,conf,integer(d.get("ocrRegions"),2),blocks,chapters,integer(d.get("length"),MAX_PAGE_CHARS),actualEnvelopeUtf8Bytes);
    }
}
