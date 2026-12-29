package lab.bookhaven.logical;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.JsonReader;
import android.util.JsonToken;
import java.io.*;
import java.nio.*;
import java.nio.charset.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import org.json.*;

/** V2 immutable historical representation. Raw page/text assets are not an original archive.
 * Validate the ordered descriptor, exact SHA of each asset, size/offset, and bounded decode.
 * No full pack or base64 reconstruction. */
public final class ProductLegacyDerivedV2 {
    public static final String KIND="application/x-bh-legacy-v2";
    public static final long MAX_SIZE=401L*1024*1024;
    private static final int DESC_MAX=1024*1024,PAGE_MAX=22*1024*1024,TEXT_MAX=8*1024*1024;
    private static final long COMIC_MAX=400L*1024*1024;
    private static void require(boolean b,String label)throws IOException{if(!b)throw new IOException(label);}
    private static void keys(JSONObject j,String...names)throws IOException{require(j.length()==names.length,"Derived fields");for(String name:names)require(j.has(name),"Derived field");}
    private static String text(Object o,int max)throws IOException{require(o instanceof String&&((String)o).getBytes(StandardCharsets.UTF_8).length<=max,"Derived text");return (String)o;}
    private static long integer(Object o,long max)throws IOException{require(o instanceof Number,"Derived integer");double n=((Number)o).doubleValue();require(Double.isFinite(n)&&n>=0&&n<=max&&n==Math.floor(n),"Derived integer");return (long)n;}
    private static String uuid(Object o)throws IOException{String s=text(o,36);try{require(UUID.fromString(s).toString().equals(s),"Derived identity");return s;}catch(IllegalArgumentException e){throw new IOException("Derived identity");}}
    private static String hash(Object o)throws IOException{String s=text(o,64);require(s.matches("[0-9a-f]{64}"),"Derived hash");return s;}
    private static MessageDigest digest()throws IOException{try{return MessageDigest.getInstance("SHA-256");}catch(NoSuchAlgorithmException e){throw new IOException(e);}}
    private static String hex(byte[] raw){StringBuilder s=new StringBuilder(64);for(byte b:raw)s.append(String.format(Locale.ROOT,"%02x",b&255));return s.toString();}
    private static void duplicateGuard(JsonReader r,int depth,int[] budget)throws IOException{
        require(depth<=20&&++budget[0]<=250000,"Derived JSON bound");
        switch(r.peek()){
            case BEGIN_OBJECT:r.beginObject();Set<String> seen=new HashSet<>();while(r.hasNext()){require(seen.add(r.nextName()),"Derived duplicate field");duplicateGuard(r,depth+1,budget);}r.endObject();return;
            case BEGIN_ARRAY:r.beginArray();while(r.hasNext())duplicateGuard(r,depth+1,budget);r.endArray();return;
            case STRING:case NUMBER:r.nextString();return;
            case BOOLEAN:r.nextBoolean();return;
            case NULL:r.nextNull();return;
            default:throw new IOException("Derived JSON token");
        }
    }
    private static JSONObject json(byte[] bytes)throws IOException,JSONException{
        String source;
        try{source=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();}catch(CharacterCodingException e){throw new IOException(e);}
        try(JsonReader reader=new JsonReader(new StringReader(source))){reader.setLenient(false);duplicateGuard(reader,0,new int[1]);require(reader.peek()==JsonToken.END_DOCUMENT,"Derived trailing JSON");}
        return new JSONObject(source);
    }
    private static void rawHash(RandomAccessFile file,long offset,int size,String expected,java.util.function.BooleanSupplier cancelled)throws IOException{
        file.seek(offset);MessageDigest h=digest();byte[] buf=new byte[64*1024];int remain=size;
        while(remain>0){require(!cancelled.getAsBoolean(),"Derived cancelled");int n=file.read(buf,0,Math.min(remain,buf.length));require(n>0,"Derived asset truncated");h.update(buf,0,n);remain-=n;}
        require(expected.equals(hex(h.digest())),"Derived asset hash");
    }
    private static InputStream window(RandomAccessFile file,long offset,int size)throws IOException{
        file.seek(offset);
        return new InputStream(){int remain=size;
            @Override public int read()throws IOException{if(remain==0)return -1;int n=file.read();if(n<0)throw new EOFException("Derived asset");remain--;return n;}
            @Override public int read(byte[] b,int off,int len)throws IOException{if(len==0)return 0;if(remain==0)return -1;int n=file.read(b,off,Math.min(len,remain));if(n<=0)throw new EOFException("Derived asset");remain-=n;return n;}
        };
    }
    private static void bitmap(RandomAccessFile file,long offset,int size,int width,int height,String mime)throws IOException{
        BitmapFactory.Options opt=new BitmapFactory.Options();opt.inJustDecodeBounds=true;
        BitmapFactory.decodeStream(window(file,offset,size),null,opt);
        require(width==opt.outWidth&&height==opt.outHeight&&mime.equals(opt.outMimeType),"Derived image bounds/type");
        int sample=1;while(((width+(long)sample-1)/sample)*((height+(long)sample-1)/sample)>4_194_304L)sample*=2;
        opt.inJustDecodeBounds=false;opt.inSampleSize=sample;Bitmap image=BitmapFactory.decodeStream(window(file,offset,size),null,opt);
        require(image!=null,"Derived image decode");try{require(image.getWidth()>0&&image.getHeight()>0&&(long)image.getWidth()*image.getHeight()<=4_194_304L,"Derived sample bound");}finally{image.recycle();}
    }
    /** Verified descriptor has exact immutable asset offsets; caller binds entry/incarnation and alias. */
    public static final class Header {
        public final JSONObject descriptor;public final long payloadOffset;
        Header(JSONObject descriptor,long payloadOffset){this.descriptor=descriptor;this.payloadOffset=payloadOffset;}
    }
    private static void validatePages(RandomAccessFile file,JSONObject j,long base,long length,java.util.function.BooleanSupplier cancelled)throws IOException,JSONException{
                JSONArray pages=j.getJSONArray("pages");require(pages.length()>0&&pages.length()<=1000,"Derived pages");
                long consumed=0;Set<String> names=new HashSet<>();
                for(int i=0;i<pages.length();i++){
                    require(!cancelled.getAsBoolean(),"Derived cancelled");JSONObject p=pages.getJSONObject(i);keys(p,"ordinal","name","width","height","mime","offset","size","sha");
                    require(integer(p.get("ordinal"),1000)==i+1&&integer(p.get("offset"),COMIC_MAX)==consumed&&names.add(text(p.get("name"),511)),"Derived order");
                    int size=(int)integer(p.get("size"),PAGE_MAX),w=(int)integer(p.get("width"),40_000_000),h=(int)integer(p.get("height"),40_000_000);
                    String mime=text(p.get("mime"),10);require(size>0&&w>0&&h>0&&(long)w*h<=40_000_000L&&Arrays.asList("image/png","image/jpeg","image/webp").contains(mime),"Derived page shape");
                    require(consumed<=COMIC_MAX-size&&base+consumed<=length-size,"Derived range");long at=base+consumed;rawHash(file,at,size,hash(p.get("sha")),cancelled);bitmap(file,at,size,w,h,mime);require(!cancelled.getAsBoolean(),"Derived cancelled");consumed+=size;
                }
                require(base+consumed==length,"Derived trailing bytes");
    }
    public static Header validate(Path path)throws IOException{return validate(path,()->false);}
    public static Header validate(Path path,java.util.function.BooleanSupplier cancelled)throws IOException{
        require(!cancelled.getAsBoolean(),"Derived cancelled");
        require(Files.isRegularFile(path,LinkOption.NOFOLLOW_LINKS),"Derived file");
        try(RandomAccessFile file=new RandomAccessFile(path.toFile(),"r")){
            long length=file.length();require(length>=9&&length<=MAX_SIZE,"Derived size");
            require(file.readInt()==0x42484c32,"Derived magic");int n=file.readInt();require(n>0&&n<=DESC_MAX&&n<=length-8,"Derived descriptor");
            byte[] descriptor=new byte[n];file.readFully(descriptor);JSONObject j=json(descriptor);long base=8L+n;
            require(integer(j.get("version"),2)==2&&"legacy-derived-v2".equals(j.get("representation")),"Derived version");
            uuid(j.get("entryId"));uuid(j.get("incarnation"));uuid(j.get("legacyKey"));
            String format=text(j.get("format"),4),old=text(j.get("historicalHash"),120),profile=text(j.get("profile"),32);
            require(old.matches("(?:[a-f0-9]{64}|sha256-chunks-v1:[1-9][0-9]{0,8}:[a-f0-9]{64})"),"Derived historical alias");
            if("decoded-pages".equals(profile)){
                keys(j,"version","representation","entryId","incarnation","format","historicalHash","profile","legacyKey","pages");
                require(Arrays.asList("cbz","cbr","epub").contains(format),"Derived profile");
                validatePages(file,j,base,length,cancelled);
            }else if("semantic-text".equals(profile)){
                keys(j,"version","representation","entryId","incarnation","format","historicalHash","profile","legacyKey","size","sha");require(Arrays.asList("epub","txt").contains(format),"Derived text profile");
                int size=(int)integer(j.get("size"),TEXT_MAX);require(size>0&&base+size==length,"Derived text size");rawHash(file,base,size,hash(j.get("sha")),cancelled);
                byte[] text=new byte[size];file.seek(base);file.readFully(text);JSONObject semantic=json(text);keys(semantic,"content","structure");
                Object content=semantic.get("content");require(content instanceof String&&((String)content).length()<=900000,"Derived content");
                // Structural compatibility must also pass the existing canonical product reader contract before activation.
                Object structure=semantic.get("structure");require(structure==JSONObject.NULL||structure instanceof JSONObject,"Derived structure");
            }else throw new IOException("Derived profile");
            require(!cancelled.getAsBoolean(),"Derived cancelled");return new Header(j,base);
        }catch(JSONException|RuntimeException ex){throw new IOException("Invalid derived media",ex);}
    }
    public static void bind(Header h,LogicalRepository.Book book)throws IOException{
        try{JSONObject j=h.descriptor;require(book.id.toString().equals(j.getString("entryId"))&&book.incarnation.toString().equals(j.getString("incarnation"))&&book.format.equals(j.getString("format"))&&book.aliases.contains(j.getString("historicalHash")),"Derived owner/provenance");}
        catch(JSONException e){throw new IOException(e);}
    }
}
