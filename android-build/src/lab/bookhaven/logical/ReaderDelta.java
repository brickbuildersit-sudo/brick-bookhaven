package lab.bookhaven.logical;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import org.json.*;

/** Strict synthetic reader record protocol. Only one reader kind can be changed at a time. */
final class ReaderDelta {
    private static final int MAX_BYTES=8192;
    private ReaderDelta(){}
    static void require(boolean ok,String message)throws IOException{if(!ok)throw new IOException(message);}
    private static JSONObject object(Object value)throws IOException{require(value instanceof JSONObject,"Expected object");return (JSONObject)value;}
    private static void keys(JSONObject j,String... allowed)throws IOException{
        Set<String> names=new HashSet<>(Arrays.asList(allowed));Iterator<String> it=j.keys();
        while(it.hasNext())require(names.contains(it.next()),"Unknown reader field");
    }
    private static String text(Object value,int size)throws IOException{
        require(value instanceof String,"Expected string");String s=(String)value;
        require(s.getBytes(StandardCharsets.UTF_8).length<=size,"Reader string bound");return s;
    }
    private static long whole(Object value,long max)throws IOException{
        require(value instanceof Number,"Expected integer");double n=((Number)value).doubleValue();
        require(Double.isFinite(n)&&n>=0&&n<=max&&n==Math.floor(n),"Reader integer bound");return (long)n;
    }
    private static void anchor(Object value)throws IOException,JSONException{
        if(value==JSONObject.NULL)return;JSONObject a=object(value);keys(a,"block","offset");
        require(!text(a.get("block"),128).isEmpty(),"Empty block");whole(a.get("offset"),1000000);
    }
    private static void note(Object value)throws IOException,JSONException{
        JSONObject n=object(value);keys(n,"block","start","end","text","created");
        require(!text(n.get("block"),128).isEmpty(),"Empty note block");
        long start=whole(n.get("start"),1000000),end=whole(n.get("end"),1000000);
        require(start<end,"Invalid note selection");text(n.get("text"),1024);whole(n.get("created"),9007199254740991L);
    }
    private static JSONArray array(JSONObject j,String key)throws IOException,JSONException{
        if(!j.has(key))return new JSONArray();Object value=j.get(key);require(value instanceof JSONArray,"Reader array type");
        JSONArray a=(JSONArray)value;require(a.length()<=64,"Reader array bound");return a;
    }
    private static void preservePrefix(JSONArray previous,JSONArray next)throws IOException,JSONException{
        require(next.length()>=previous.length(),"Reader append-only record");
        for(int i=0;i<previous.length();i++)require(canonical(previous.get(i)).equals(canonical(next.get(i))),"Reader annotation changed");
    }
    private static void textRecord(JSONObject previous,JSONObject next)throws IOException,JSONException{
        keys(next,"anchor","audio","marks","notes","magic","languageOverride");
        for(String k:new String[]{"anchor","audio"})if(next.has(k))anchor(next.get(k));
        JSONArray marks=array(next,"marks"),notes=array(next,"notes");
        for(int i=0;i<marks.length();i++){require(!marks.isNull(i),"Null mark");anchor(marks.get(i));}
        for(int i=0;i<notes.length();i++)note(notes.get(i));
        preservePrefix(array(previous,"marks"),marks);preservePrefix(array(previous,"notes"),notes);
        if(next.has("magic")&&!next.isNull("magic")){JSONObject m=object(next.get("magic"));keys(m,"page","index");require(!m.isNull("page"),"Invalid magic anchor");anchor(m.get("page"));whole(m.get("index"),1000000);}
        if(next.has("languageOverride")&&!next.isNull("languageOverride"))require(text(next.get("languageOverride"),35).matches("[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8}){0,3}"),"Language tag");
    }
    private static void graphicRecord(JSONObject value,int page,boolean comic,int pageCount)throws IOException,JSONException{
        keys(value,"index","mode","double","brightness","margin","graphic");
        require(pageCount>=1&&pageCount<=1000,"Graphic page-count bound");long index=whole(value.get("index"),pageCount-1);require(comic?page==0:index==page-1,"Graphic page mismatch");
        require(Arrays.asList("ltr","rtl","vertical").contains(text(value.get("mode"),8)),"Graphic mode");
        for(String k:new String[]{"double","margin","graphic"})if(value.has(k))require(value.get(k) instanceof Boolean,"Graphic boolean");
        Object raw=value.get("brightness");require(raw instanceof Number,"Brightness type");
        double b=((Number)raw).doubleValue();require(Double.isFinite(b)&&b>=.45&&b<=1,"Brightness bound");
    }
    private static boolean pageBound(String format,int page,int pageCount,boolean reflow,boolean comic){
        if(reflow)return page>=0&&page<=1200;if(comic)return page==0;return "pdf".equals(format)&&pageCount>=1&&pageCount<=1200&&page>=1&&page<=pageCount;
    }
    static String merge(String prior,String format,int page,String kind,Object delta)throws IOException,JSONException{
        return merge(prior,format,page,kind,delta,2);
    }
    static String merge(String prior,String format,int page,String kind,Object delta,int pageCount)throws IOException,JSONException{
        JSONObject reader=new JSONObject(prior);keys(reader,"text","graphic");
        boolean reflow="txt".equals(format)||"epub".equals(format),comic="cbz".equals(format)||"cbr".equals(format);require(pageBound(format,page,pageCount,reflow,comic),"Page bound");
        if("page".equals(kind)){require(delta==JSONObject.NULL,"Page delta must be null");return prior;}
        require("text".equals(kind)&&reflow||"graphic".equals(kind)&&("pdf".equals(format)||comic),"Reader kind/source mismatch");
        JSONObject value=object(delta);
        if("text".equals(kind))textRecord(reader.has("text")?object(reader.get("text")):new JSONObject(),value);else graphicRecord(value,page,comic,pageCount);
        reader.put(kind,value);return text(reader.toString(),MAX_BYTES);
    }
    /** Product prepared PDF text only after caller verifies exact sealed native source page. */
    static String mergePreparedPdf(String prior,int page,int pageCount,Object delta)throws IOException,JSONException{
        require(pageBound("pdf",page,pageCount,false,false),"Prepared physical page");
        JSONObject reader=new JSONObject(prior);keys(reader,"text","graphic");JSONObject value=object(delta);
        textRecord(reader.has("text")?object(reader.get("text")):new JSONObject(),value);
        reader.put("text",value);return text(reader.toString(),MAX_BYTES);
    }
    static String mergeFixedEpub(String prior,int page,int pageCount,Object delta)throws IOException,JSONException{
        require(page==0&&pageCount>=1&&pageCount<=1000,"Fixed EPUB page proof");
        JSONObject reader=new JSONObject(prior);keys(reader,"text","graphic");JSONObject value=object(delta);
        graphicRecord(value,page,true,pageCount);reader.put("graphic",value);return text(reader.toString(),MAX_BYTES);
    }
    static String canonical(Object v)throws JSONException,IOException{return canonical(v,0); }
    private static String canonical(Object v,int depth)throws JSONException,IOException{
        require(depth<=12,"JSON depth bound");
        if(v instanceof JSONObject){JSONObject o=(JSONObject)v;List<String> names=new ArrayList<>();require(o.length()<=16,"Object field bound");o.keys().forEachRemaining(names::add);Collections.sort(names);
            List<String> entries=new ArrayList<>();for(String n:names)entries.add(JSONObject.quote(n)+":"+canonical(o.get(n),depth+1));return "{"+String.join(",",entries)+"}";}
        if(v instanceof JSONArray){JSONArray a=(JSONArray)v;require(a.length()<=64,"Array item bound");List<String> entries=new ArrayList<>();for(int i=0;i<a.length();i++)entries.add(canonical(a.get(i),depth+1));return "["+String.join(",",entries)+"]";}
        if(v==JSONObject.NULL)return "null";if(v instanceof String)return JSONObject.quote((String)v);
        if(v instanceof Number)return JSONObject.numberToString((Number)v);if(v instanceof Boolean)return v.toString();throw new IOException("Invalid JSON value");
    }
    static String fingerprint(JSONArray arguments)throws IOException,JSONException{
        // Admission bounds the original message; canonical hash binds exact semantic request.
        try{byte[] bytes=canonical(arguments).getBytes(StandardCharsets.UTF_8);require(bytes.length<=16384,"Delta request bound");
            byte[] hash=MessageDigest.getInstance("SHA-256").digest(bytes);StringBuilder out=new StringBuilder();for(byte b:hash)out.append(String.format(Locale.ROOT,"%02x",b&255));return out.toString();
        }catch(java.security.NoSuchAlgorithmException impossible){throw new IOException(impossible);}
    }
}
