package lab.bookhaven.logical;

import java.io.*;
import java.nio.*;
import java.nio.charset.*;
import java.security.MessageDigest;
import java.util.*;
import org.json.*;
import static lab.bookhaven.logical.LogicalRepository.Ref;

/** Bounded content preflight for future derived-media vault. Not a decoder or storage adapter.
 * Native MediaLab remains unchanged and still refuses these profiles.
 */
public final class DerivedProfilePreflight {
    private static final int HEADER=256*1024, MAX_PIXELS=40_000_000;
    private DerivedProfilePreflight(){}
    public static void validate(Ref ref,InputStream source)throws IOException{
        if(!Arrays.asList("image/png","image/jpeg","application/json").contains(ref.kind)||ref.size>ProfileLimits.maxBytes(ref.kind))throw new IOException("Not a derived profile");
        int keep=ref.kind.equals("application/json")?(int)ref.size:Math.min(HEADER,(int)ref.size);
        ByteArrayOutputStream prefix=new ByteArrayOutputStream(Math.min(keep,65536));long count=0;int prev=-1,last=-1;
        try(InputStream in=source){
            MessageDigest digest=MessageDigest.getInstance("SHA-256");byte[] buf=new byte[64*1024];int n;
            while((n=in.read(buf))!=-1){if(n==0||n>ref.size-count)throw new IOException("Derived length mismatch");count+=n;digest.update(buf,0,n);int add=Math.min(n,keep-prefix.size());if(add>0)prefix.write(buf,0,add);for(int i=0;i<n;i++){prev=last;last=buf[i]&255;}}
            StringBuilder sha=new StringBuilder();for(byte b:digest.digest())sha.append(String.format(Locale.ROOT,"%02x",b&255));
            if(count!=ref.size||!ref.sha.equals(sha.toString()))throw new IOException("Derived SHA mismatch");
            byte[] bytes=prefix.toByteArray();
            if(ref.kind.equals("image/png"))png(bytes);
            else if(ref.kind.equals("image/jpeg"))jpeg(bytes,prev,last);
            else transcript(bytes);
        }catch(java.security.NoSuchAlgorithmException impossible){throw new IOException(impossible);}
    }
    private static void dimensions(long w,long h)throws IOException{if(w<1||h<1||w>16384||h>16384||w*h>MAX_PIXELS)throw new IOException("Derived image dimensions");}
    private static void png(byte[] b)throws IOException{
        byte[] magic={(byte)137,80,78,71,13,10,26,10};if(b.length<33||!Arrays.equals(magic,Arrays.copyOf(b,8)))throw new IOException("Invalid PNG signature");
        ByteBuffer v=ByteBuffer.wrap(b).order(ByteOrder.BIG_ENDIAN);
        if(v.getInt(8)!=13||v.getInt(12)!=0x49484452)throw new IOException("PNG missing IHDR");
        dimensions(v.getInt(16)&0xffffffffL,v.getInt(20)&0xffffffffL);
        int depth=b[24]&255,color=b[25]&255;
        boolean valid=color==0&&Arrays.asList(1,2,4,8,16).contains(depth)||color==3&&Arrays.asList(1,2,4,8).contains(depth)||Arrays.asList(2,4,6).contains(color)&&Arrays.asList(8,16).contains(depth);
        if(!valid||b[26]!=0||b[27]!=0||b[28]<0||b[28]>1)throw new IOException("PNG IHDR unsupported");
    }
    private static void validateJpegEnvelope(byte[] b,int prev,int last)throws IOException{
        if(b.length<4||(b[0]&255)!=255||(b[1]&255)!=216||prev!=255||last!=217)throw new IOException("Invalid JPEG envelope");
    }
    private static int jpegMarkerPosition(byte[] b,int pos)throws IOException{
        if((b[pos++]&255)!=255)throw new IOException("JPEG marker");
        while(pos<b.length&&(b[pos]&255)==255)pos++;
        return pos;
    }
    private static boolean standaloneJpegMarker(int marker){
        return marker==1||marker>=0xD0&&marker<=0xD7;
    }
    private static int jpegSegmentLength(byte[] b,int pos)throws IOException{
        int len=((b[pos]&255)<<8)|(b[pos+1]&255);
        if(len<2||pos+len>b.length)throw new IOException("JPEG header bound");
        return len;
    }
    private static boolean jpegDimensions(byte[] b,int marker,int pos,int len)throws IOException{
        if(marker!=0xC0&&marker!=0xC1&&marker!=0xC2)return false;
        if(len<8)throw new IOException("JPEG SOF");
        int h=((b[pos+3]&255)<<8)|(b[pos+4]&255),w=((b[pos+5]&255)<<8)|(b[pos+6]&255);
        dimensions(w,h);return true;
    }
    private static void jpeg(byte[] b,int prev,int last)throws IOException{
        validateJpegEnvelope(b,prev,last);
        int pos=2;
        while(pos+4<=b.length){
            pos=jpegMarkerPosition(b,pos);
            if(pos>=b.length)break;
            int marker=b[pos++]&255;
            if(marker==0xDA||marker==0xD9)break;
            if(standaloneJpegMarker(marker))continue;
            if(pos+2>b.length)break;
            int len=jpegSegmentLength(b,pos);
            if(jpegDimensions(b,marker,pos,len))return;
            pos+=len;
        }
        throw new IOException("JPEG dimensions missing");
    }
    private static final class JsonDepthScan {
        int depth;boolean quoted,escaped;
        void quotedCharacter(char c)throws IOException{
            if(escaped)escaped=false;
            else if(c=='\\')escaped=true;
            else if(c=='"')quoted=false;
            else if(c<32)throw new IOException("Control in JSON string");
        }
        void structuralCharacter(char c)throws IOException{
            if(c=='"')quoted=true;
            else if(c=='{'||c=='['){if(++depth>32)throw new IOException("JSON nesting limit");}
            else if(c=='}'||c==']'){if(--depth<0)throw new IOException("JSON structure");}
        }
        void accept(char c)throws IOException{
            if(quoted)quotedCharacter(c);else structuralCharacter(c);
        }
        void finish()throws IOException{
            if(quoted||depth!=0)throw new IOException("JSON structure");
        }
    }
    private static void boundedJsonDepth(String text)throws IOException{
        JsonDepthScan scan=new JsonDepthScan();
        for(int i=0;i<text.length();i++)scan.accept(text.charAt(i));
        scan.finish();
    }
    private static void transcript(byte[] b)throws IOException{
        try{
            String text=StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(b)).toString();
            boundedJsonDepth(text);JSONTokener t=new JSONTokener(text);Object raw=t.nextValue();if(!(raw instanceof JSONObject)||t.nextClean()!=0)throw new IOException("Expected transcript object");
            JSONObject obj=(JSONObject)raw;JSONArray blocks=obj.optJSONArray("blocks");
            if(!(obj.opt("version") instanceof Number)||!(obj.opt("format") instanceof String)||blocks==null||blocks.length()>10000)throw new IOException("Invalid transcript schema");
            long chars=0;for(int i=0;i<blocks.length();i++){JSONObject block=blocks.optJSONObject(i);if(block==null||!(block.opt("text") instanceof String)||!(block.opt("kind") instanceof String))throw new IOException("Invalid transcript block");String s=(String)block.opt("text");chars+=s.length();if(s.length()>100000||chars>900000)throw new IOException("Transcript text limit");}
        }catch(CharacterCodingException|JSONException malformed){throw new IOException("Invalid transcript encoding",malformed);}
    }
}
