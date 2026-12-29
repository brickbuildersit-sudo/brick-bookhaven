package lab.bookhaven.logical;
import org.json.*;
import java.io.IOException;
import java.util.*;
import java.security.MessageDigest;
import java.nio.charset.StandardCharsets;

/** Bounded digital-PDF lab, not a codec/OCR or arbitrary-document admission. */
final class TranscriptPage {
    private static void require(boolean yes,String error)throws IOException{if(!yes)throw new IOException(error);}
    static String digest(JSONObject d,JSONObject m)throws IOException{
        byte[] bytes=(d.toString()+"\n"+m.toString()).getBytes(StandardCharsets.UTF_8);require(bytes.length<=16384,"Transcript record bound");
        try{StringBuilder out=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(bytes))out.append(String.format(Locale.ROOT,"%02x",b&255));return out.toString();}catch(java.security.NoSuchAlgorithmException e){throw new IOException(e);}
    }
    private static int number(Object v,int max)throws IOException{require(v instanceof Number,"Integer");double n=((Number)v).doubleValue();require(n>=0&&n<=max&&n==Math.floor(n),"Integer bound");return (int)n;}
    private static String text(Object v,int cap)throws IOException{require(v instanceof String&&((String)v).length()<=cap,"String bound");return (String)v;}
    private static void keys(JSONObject o,String... names)throws IOException{require(o.length()==names.length,"Field count");for(String n:names)require(o.has(n),"Missing field");}
    private static void documentSchema(JSONObject d,int page)throws IOException,JSONException{
        keys(d,"version","format","sourcePage","language","extraction","ocrConfidence","ocrRegions","blocks","chapters","length");
        require(number(d.get("version"),1)==1&&"pdf".equals(d.get("format"))&&number(d.get("sourcePage"),2)==page&&"native".equals(d.get("extraction"))&&d.isNull("ocrConfidence")&&number(d.get("ocrRegions"),0)==0,"Source page schema");
        text(d.get("language"),35);
    }
    private static final class PageCursor{
        int offset,chapterIndex;String chapter;
        void accept(JSONObject b,JSONArray chapters,int page,int i)throws IOException,JSONException{
            keys(b,"id","kind","text","sourcePage","chapter","offset","sourceRef");
            String id="p"+page+"-b"+i,kind=text(b.get("kind"),24),body=text(b.get("text"),4000);
            require(id.equals(b.get("id"))&&number(b.get("sourcePage"),2)==page&&number(b.get("offset"),16000)==offset&&!body.isEmpty(),"Stable block identity");
            require(Arrays.asList("heading","paragraph","note","annotation","page-number","running-header","running-footer").contains(kind),"Block kind");
            if("heading".equals(kind)){chapter=id;JSONObject c=chapters.getJSONObject(chapterIndex++);keys(c,"id","title");require(id.equals(c.get("id"))&&body.equals(c.get("title")),"Chapter mismatch");}
            require(chapter==null?b.isNull("chapter"):chapter.equals(b.get("chapter")),"Chapter identity");
            if(!b.isNull("sourceRef"))text(b.get("sourceRef"),128);offset+=body.length()+2;
        }
    }
    static void document(JSONObject d,int page)throws IOException,JSONException{
        documentSchema(d,page);
        JSONArray blocks=d.getJSONArray("blocks"),chapters=d.getJSONArray("chapters");
        require(blocks.length()>0&&blocks.length()<=32&&chapters.length()<=32,"Block bound");
        PageCursor cursor=new PageCursor();
        for(int i=0;i<blocks.length();i++)cursor.accept(blocks.getJSONObject(i),chapters,page,i);
        require(cursor.chapterIndex==chapters.length()&&number(d.get("length"),16000)==cursor.offset,"Page length mismatch");
    }
    static void metadata(JSONObject m,JSONObject d,int page,long size,JSONObject previous)throws IOException,JSONException{
        Set<String> allowed=new HashSet<>(Arrays.asList("schema","total","size","done","textPages","emptyPages","charCount","language","status","ocrPages","ocrAttemptedPages","ocrLowConfidencePages","error","detectedLanguage"));Iterator<String> it=m.keys();while(it.hasNext())require(allowed.contains(it.next()),"Unknown metadata");
        require(number(m.get("schema"),2)==2&&number(m.get("total"),2)==2&&number(m.get("size"),4*1024*1024)==size&&number(m.get("done"),2)==page,"Cursor source mismatch");
        require((page==2?"ready":"preparing").equals(m.get("status"))&&number(m.get("emptyPages"),0)==0&&number(m.get("ocrAttemptedPages"),0)==0&&number(m.get("ocrLowConfidencePages"),0)==0&&m.getJSONArray("ocrPages").length()==0,"Digital-only scope");
        require(number(m.get("charCount"),32000)==(previous==null?0:previous.getInt("charCount"))+d.getInt("length"),"Character cursor");
        JSONArray pages=m.getJSONArray("textPages");require(pages.length()==page,"Page cursor");for(int i=0;i<page;i++)require(number(pages.get(i),2)==i+1,"Page sequence");
        require(text(m.get("language"),35).equals(d.get("language"))&&text(m.get("error"),256).isEmpty(),"Metadata language/error");if(m.has("detectedLanguage"))text(m.get("detectedLanguage"),35);
    }
}
