package lab.bookhaven.logical;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.Base64;
import android.util.JsonReader;
import android.util.JsonToken;
import java.io.*;
import java.nio.charset.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;
import org.json.*;
import lab.bookhaven.MediaLab;
import static lab.bookhaven.logical.LogicalRepository.LEGACY_DERIVED_KIND;

/** Synthetic legacy representation policy. Distinct media kind; never a raw archive. */
public final class LegacyDerivedPolicy implements MediaLab.ProfilePolicy {
    private final StrictDerivedPolicy ordinary=new StrictDerivedPolicy();
    private static final int LIMIT=512*1024;
    @Override public long limit(String kind){return LEGACY_DERIVED_KIND.equals(kind)?LIMIT:ordinary.limit(kind);}
    @Override public void validate(MediaLab.Intent intent,Path path)throws IOException{
        if(!LEGACY_DERIVED_KIND.equals(intent.format)){ordinary.validate(intent,path);return;}
        require(intent.size>0&&intent.size<=LIMIT&&Files.size(path)==intent.size,"Derived size");
        byte[] bytes=Files.readAllBytes(path);validateBytes(bytes);
    }
    private static void require(boolean value,String message)throws IOException{if(!value)throw new IOException(message);}
    private static void keys(JSONObject obj,String... names)throws IOException{require(obj.length()==names.length,"Derived fields");for(String name:names)require(obj.has(name),"Missing field");}
    private static String text(Object value,int max)throws IOException{require(value instanceof String&&((String)value).getBytes(StandardCharsets.UTF_8).length<=max,"Derived text");return (String)value;}
    private static int whole(Object raw,int max)throws IOException{require(raw instanceof Number,"Derived number");double n=((Number)raw).doubleValue();require(n>=0&&n<=max&&n==Math.floor(n),"Derived numeric bound");return (int)n;}
    static String hash(byte[] raw)throws IOException{try{StringBuilder out=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(raw))out.append(String.format(Locale.ROOT,"%02x",b&255));return out.toString();}catch(java.security.NoSuchAlgorithmException e){throw new IOException(e);}}
    private static void unique(JsonReader r,int depth,int[] budget)throws IOException{
        require(depth<=16&&++budget[0]<=4096,"JSON depth/token bound");switch(r.peek()){
            case BEGIN_OBJECT:r.beginObject();Set<String> keys=new HashSet<>();while(r.hasNext()){require(keys.add(r.nextName()),"Duplicate field");unique(r,depth+1,budget);}r.endObject();return;
            case BEGIN_ARRAY:r.beginArray();while(r.hasNext())unique(r,depth+1,budget);r.endArray();return;
            case STRING:case NUMBER:r.nextString();return;
            case BOOLEAN:r.nextBoolean();return;
            case NULL:r.nextNull();return;
            default:throw new IOException("JSON token");
        }
    }
    static JSONObject validateBytes(byte[] raw)throws IOException{
        require(raw.length>0&&raw.length<=LIMIT,"Derived envelope limit");String source;
        try{source=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(java.nio.ByteBuffer.wrap(raw)).toString();}catch(CharacterCodingException e){throw new IOException(e);}
        try(JsonReader reader=new JsonReader(new StringReader(source))){reader.setLenient(false);unique(reader,0,new int[1]);require(reader.peek()==JsonToken.END_DOCUMENT,"Trailing JSON");}
        catch(IllegalStateException e){throw new IOException("Malformed derived JSON",e);}
        try{
            JSONObject doc=new JSONObject(source);String format=text(doc.get("originalFormat"),4),kind=text(doc.get("kind"),32);
            require(whole(doc.get("version"),1)==1&&"legacy-derived-v1".equals(doc.get("representation"))&&Arrays.asList("cbz","cbr","epub").contains(format),"Derived representation");
            for(String field:new String[]{"entryId","incarnation"})require(text(doc.get(field),36).matches("[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}"),"Identity");
            require(text(doc.get("historicalHash"),64).matches("[0-9a-f]{64}"),"Historical alias");
            if("decoded-pages".equals(kind)){payloadKeys(doc,"pages");pages(doc.getJSONArray("pages"));}
            else{require("semantic-text".equals(kind)&&"epub".equals(format),"Semantic format");payloadKeys(doc,"content","structure");text(doc.get("content"),128*1024);semantic(doc.getJSONObject("structure"));}
            if(doc.has("covers"))covers(doc.getJSONObject("covers"));
            return doc;
        }catch(JSONException|IllegalArgumentException e){throw new IOException("Invalid derived payload",e);}
    }
    private static void payloadKeys(JSONObject doc,String... fields)throws IOException{
        List<String> names=new ArrayList<>(Arrays.asList("version","representation","kind","entryId","incarnation","originalFormat","historicalHash"));names.addAll(Arrays.asList(fields));if(doc.has("covers"))names.add("covers");keys(doc,names.toArray(new String[0]));
    }
    private static void covers(JSONObject map)throws IOException,JSONException{
        require(map.length()>0&&map.length()<=2,"Cover count");Iterator<String> roles=map.keys();Set<String> ids=new HashSet<>();while(roles.hasNext()){
            String role=roles.next();require("front".equals(role)||"back".equals(role),"Cover role");JSONObject p=map.getJSONObject(role);keys(p,"key","width","height","mime","size","sha256","bytes");String id=text(p.get("key"),36);require(id.matches("[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}")&&ids.add(id),"Cover key");
            int w=whole(p.get("width"),480),h=whole(p.get("height"),660);require(w>0&&h>0&&"image/jpeg".equals(p.get("mime")),"Cover MIME/dimensions");String encoded=text(p.get("bytes"),LIMIT);byte[] raw=Base64.decode(encoded,Base64.NO_WRAP);require(raw.length>0&&raw.length==whole(p.get("size"),350*1024)&&Base64.encodeToString(raw,Base64.NO_WRAP).equals(encoded)&&hash(raw).equals(p.get("sha256")),"Cover hash");decodeImage(raw,w,h,"image/jpeg");
        }
    }
    private static void pages(JSONArray rows)throws IOException,JSONException{
        require(rows.length()>0&&rows.length()<=4,"Page bound");for(int i=0;i<rows.length();i++)page(rows.getJSONObject(i),i+1);
    }
    private static void page(JSONObject p,int ordinal)throws IOException,JSONException{
        keys(p,"ordinal","name","width","height","mime","size","sha256","bytes");require(whole(p.get("ordinal"),4)==ordinal,"Page order");text(p.get("name"),256);
        int w=whole(p.get("width"),4096),h=whole(p.get("height"),4096);require(w>0&&h>0&&(long)w*h<=4194304,"Pixel limit");String mime=text(p.get("mime"),32);require(Arrays.asList("image/png","image/jpeg","image/webp").contains(mime),"Image type");
        String encoded=text(p.get("bytes"),LIMIT);byte[] raw=Base64.decode(encoded,Base64.NO_WRAP);require(Base64.encodeToString(raw,Base64.NO_WRAP).equals(encoded)&&raw.length==whole(p.get("size"),LIMIT)&&hash(raw).equals(p.get("sha256")),"Page hash");
        decodeImage(raw,w,h,mime);
    }
    private static void decodeImage(byte[] raw,int w,int h,String mime)throws IOException{
        BitmapFactory.Options opts=new BitmapFactory.Options();opts.inJustDecodeBounds=true;BitmapFactory.decodeByteArray(raw,0,raw.length,opts);require(w==opts.outWidth&&h==opts.outHeight&&mime.equals(opts.outMimeType),"Decoded dimensions/MIME");
        opts.inJustDecodeBounds=false;Bitmap bitmap=BitmapFactory.decodeByteArray(raw,0,raw.length,opts);require(bitmap!=null,"Decoded image");try{require(bitmap.getWidth()==w&&bitmap.getHeight()==h,"Bitmap dimensions");}finally{bitmap.recycle();}
    }
    private static void semantic(JSONObject s)throws IOException,JSONException{
        keys(s,"version","format","blocks","chapters","length");require(whole(s.get("version"),1)==1&&"epub".equals(s.get("format")),"Structure version");JSONArray blocks=s.getJSONArray("blocks"),chapters=s.getJSONArray("chapters");require(blocks.length()<=128&&chapters.length()<=128,"Block count");
        Set<String> ids=new HashSet<>();int offset=0;
        for(int i=0;i<blocks.length();i++){
            JSONObject b=blocks.getJSONObject(i);keys(b,"id","kind","text","sourcePage","chapter","offset","sourceRef");String id=text(b.get("id"),128);require(!id.isEmpty()&&ids.add(id)&&whole(b.get("offset"),LIMIT)==offset,"Block identity/offset");
            require(Arrays.asList("heading","paragraph","note","annotation","page-number","running-header","running-footer").contains(text(b.get("kind"),32)),"Block kind");offset+=text(b.get("text"),32768).length()+2;
            if(!b.isNull("sourcePage"))require(whole(b.get("sourcePage"),1200)>0,"Source page");for(String field:new String[]{"chapter","sourceRef"})if(!b.isNull(field))text(b.get(field),512);
        }
        require(whole(s.get("length"),LIMIT)==offset,"Structure length");for(int i=0;i<chapters.length();i++){JSONObject c=chapters.getJSONObject(i);keys(c,"id","title");require(ids.contains(text(c.get("id"),128)),"Chapter identity");text(c.get("title"),4096);}
    }
}
