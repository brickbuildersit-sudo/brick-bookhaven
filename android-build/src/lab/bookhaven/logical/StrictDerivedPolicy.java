package lab.bookhaven.logical;

import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.util.JsonReader;
import android.util.JsonToken;
import java.io.*;
import java.nio.charset.*;
import java.nio.file.*;
import java.util.*;
import java.util.zip.CRC32;
import lab.bookhaven.MediaLab;
import static lab.bookhaven.logical.LogicalRepository.Ref;

/** Lab-only typed decoder, called on staged AND recovered immutable bytes. */
public final class StrictDerivedPolicy implements MediaLab.ProfilePolicy {
    static final int MAX_PIXELS=4_194_304, MAX_DIM=4096, MAX_TOKENS=100_000;
    public long limit(String kind){return Arrays.asList("image/png","image/jpeg","application/json").contains(kind)?ProfileLimits.maxBytes(kind):0;}
    public void validate(MediaLab.Intent i,Path file)throws IOException{
        Ref ref=new Ref(i.entry,i.hash,i.format,i.size);
        if(limit(i.format)==0)throw new IOException("Derived type");
        if(i.format.equals("application/json")) {
            try(InputStream in=Files.newInputStream(file,LinkOption.NOFOLLOW_LINKS)){strictJson(in);}
        } else {
            try(InputStream in=Files.newInputStream(file,LinkOption.NOFOLLOW_LINKS)){DerivedProfilePreflight.validate(ref,in);}
            if(i.format.equals("image/png"))try(InputStream in=Files.newInputStream(file,LinkOption.NOFOLLOW_LINKS)){pngChunks(in);}
            decodeImage(file,i.format);
        }
    }
    static void decodeImage(Path file,String mime)throws IOException {
        BitmapFactory.Options bounds=new BitmapFactory.Options();bounds.inJustDecodeBounds=true;
        try(InputStream in=Files.newInputStream(file,LinkOption.NOFOLLOW_LINKS)){BitmapFactory.decodeStream(in,null,bounds);}
        long pixels=(long)bounds.outWidth*bounds.outHeight;
        if(bounds.outWidth<1||bounds.outHeight<1||bounds.outWidth>MAX_DIM||bounds.outHeight>MAX_DIM||pixels>MAX_PIXELS||!mime.equals(bounds.outMimeType))throw new IOException("Image bounds/MIME");
        BitmapFactory.Options opts=new BitmapFactory.Options();opts.inPreferredConfig=Bitmap.Config.ARGB_8888;opts.inScaled=false;
        Bitmap bitmap;
        try(InputStream in=Files.newInputStream(file,LinkOption.NOFOLLOW_LINKS)){bitmap=BitmapFactory.decodeStream(in,null,opts);}
        if(bitmap==null)throw new IOException("Bitmap decode failed");
        try{if(bitmap.getWidth()!=bounds.outWidth||bitmap.getHeight()!=bounds.outHeight)throw new IOException("Bitmap mismatch");}finally{bitmap.recycle();}
    }
    private static final class PngChunkState{
        boolean ihdr,idat;
        void acceptType(String type,int len)throws IOException{
            if(!type.matches("[A-Za-z]{4}")||(!ihdr&&!type.equals("IHDR"))||(ihdr&&type.equals("IHDR")))throw new IOException("PNG order/type");
            if(type.equals("IHDR")){
                if(len!=13)throw new IOException("PNG IHDR size");ihdr=true;
            }
            if(type.equals("IDAT"))idat=true;
        }
        void validateEnd(int len,DataInputStream in)throws IOException{
            if(len!=0||!idat||in.read()!=-1)throw new IOException("PNG end");
        }
    }
    private static void pngSignature(DataInputStream in)throws IOException{
        byte[] signature=new byte[8];in.readFully(signature);
        if(!Arrays.equals(signature,new byte[]{(byte)137,80,78,71,13,10,26,10}))throw new IOException("PNG signature");
    }
    private static void verifyChunkCrc(DataInputStream in,byte[] kind,byte[] data,int len)throws IOException{
        CRC32 crc=new CRC32();crc.update(kind);
        for(int left=len;left>0;){int n=Math.min(left,data.length);in.readFully(data,0,n);crc.update(data,0,n);left-=n;}
        if((in.readInt()&0xffffffffL)!=crc.getValue())throw new IOException("PNG CRC");
    }
    private static boolean readPngChunk(DataInputStream in,byte[] data,byte[] kind,PngChunkState state)throws IOException{
        int len=in.readInt();if(len<0||len>8*1024*1024)throw new IOException("PNG chunk size");
        in.readFully(kind);String type=new String(kind,StandardCharsets.US_ASCII);
        state.acceptType(type,len);verifyChunkCrc(in,kind,data,len);
        if(!type.equals("IEND"))return false;
        state.validateEnd(len,in);return true;
    }
    static void pngChunks(InputStream source)throws IOException{
        DataInputStream in=new DataInputStream(source);pngSignature(in);
        byte[] data=new byte[8192],kind=new byte[4];PngChunkState state=new PngChunkState();
        for(int chunks=1;chunks<=4096;chunks++)if(readPngChunk(in,data,kind,state))return;
        throw new IOException("PNG chunk limit");
    }
    static final class Budget{int tokens;long chars;void token()throws IOException{if(++tokens>MAX_TOKENS)throw new IOException("JSON token limit");}void text(String s)throws IOException{chars+=s.length();if(s.length()>100000||chars>1_000_000)throw new IOException("JSON text limit");for(int n=0;n<s.length();n++){char c=s.charAt(n);if(Character.isHighSurrogate(c)){if(++n>=s.length()||!Character.isLowSurrogate(s.charAt(n)))throw new IOException("Surrogate");}else if(Character.isLowSurrogate(c))throw new IOException("Surrogate");}}}
    private static final class JsonDocumentState{
        final Set<String> seen=new HashSet<>();String format;boolean version,blocks;
        String nextField(JsonReader r,Budget b)throws IOException{
            b.token();String k=r.nextName();b.text(k);
            if(!seen.add(k))throw new IOException("Duplicate JSON key");return k;
        }
        void readVersion(JsonReader r)throws IOException{
            if(r.peek()!=JsonToken.NUMBER||!"1".equals(r.nextString()))throw new IOException("Version");
            version=true;
        }
        void readFormat(JsonReader r,Budget b)throws IOException{
            if(r.peek()!=JsonToken.STRING)throw new IOException("Format");
            format=r.nextString();b.text(format);
        }
        void readBlocks(JsonReader r,Budget b)throws IOException{
            blocks=true;r.beginArray();int count=0;
            while(r.hasNext()){if(++count>10000)throw new IOException("Block limit");block(r,b);}r.endArray();
        }
        void readField(JsonReader r,Budget b,String key)throws IOException{
            switch(key){
                case "version":readVersion(r);break;
                case "format":readFormat(r,b);break;
                case "blocks":readBlocks(r,b);break;
                default:throw new IOException("Unknown document field");
            }
        }
        void validateEnd(JsonReader r)throws IOException{
            if(!version||!blocks||!Arrays.asList("transcript","notes").contains(format)||r.peek()!=JsonToken.END_DOCUMENT)throw new IOException("JSON document schema");
        }
    }
    static void strictJson(InputStream source)throws IOException{
        CharsetDecoder codec=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT);
        try(JsonReader r=new JsonReader(new InputStreamReader(source,codec))){
            r.setLenient(false);Budget b=new Budget();JsonDocumentState state=new JsonDocumentState();
            r.beginObject();while(r.hasNext())state.readField(r,b,state.nextField(r,b));
            r.endObject();state.validateEnd(r);
        }catch(IllegalStateException|NumberFormatException e){throw new IOException("Invalid JSON",e);}
    }
    static void block(JsonReader r,Budget b)throws IOException{
        b.token();r.beginObject();Set<String> keys=new HashSet<>();boolean text=false,kind=false;
        while(r.hasNext()){b.token();String key=r.nextName();b.text(key);if(!keys.add(key))throw new IOException("Duplicate block key");
            if(key.equals("text")||key.equals("kind")){if(r.peek()!=JsonToken.STRING)throw new IOException("Field type");String v=r.nextString();b.text(v);if(key.equals("text"))text=true;else{if(v.isEmpty()||v.length()>80)throw new IOException("Kind");kind=true;}}
            else if(key.equals("page")){if(r.peek()!=JsonToken.NUMBER||!r.nextString().matches("0|[1-9][0-9]{0,8}"))throw new IOException("Page");}
            else throw new IOException("Unknown block field");
        }r.endObject();if(!text||!kind)throw new IOException("Missing block field");
    }
}
