package lab.bookhaven.logical;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.List;
import java.util.function.BooleanSupplier;

/** Raw content identity is never conflated with the historical JS chunk fingerprint. */
final class SourceProof {
    static final int CHUNK=1024*1024, LEGACY_LIMIT=64*CHUNK, SOURCE_LIMIT=120*CHUNK;
    final long size;
    final String rawSha, fingerprint;
    private SourceProof(long size,String rawSha,String fingerprint){this.size=size;this.rawSha=rawSha;this.fingerprint=fingerprint;}
    private static MessageDigest sha()throws IOException{try{return MessageDigest.getInstance("SHA-256");}catch(NoSuchAlgorithmException failure){throw new IOException(failure);}}
    private static String hex(byte[] value){StringBuilder text=new StringBuilder(value.length*2);for(byte b:value){text.append(Character.forDigit((b>>>4)&15,16));text.append(Character.forDigit(b&15,16));}return text.toString();}
    private static void check(BooleanSupplier revoked)throws IOException{if(revoked.getAsBoolean())throw new IOException("Source owner revoked");}
    private static String fingerprint(long size,String raw,List<String> chunks)throws IOException{
        if(size<=LEGACY_LIMIT)return raw;
        String descriptor="BookHaven fingerprint v1\n"+size+"\n"+CHUNK+"\n"+String.join("\n",chunks);
        return "sha256-chunks-v1:"+size+":"+hex(sha().digest(descriptor.getBytes(StandardCharsets.UTF_8)));
    }
    static SourceProof read(InputStream in,long max,BooleanSupplier revoked)throws IOException{
        return readBounded(in,max,SOURCE_LIMIT,revoked);
    }
    /** Only for a native-verified immutable derived envelope; not original source admission. */
    static SourceProof readVerifiedDerived(InputStream in,long max,BooleanSupplier revoked)throws IOException{
        return readBounded(in,max,ProductLegacyDerivedV2.MAX_SIZE,revoked);
    }
    private static SourceProof readBounded(InputStream in,long max,long cap,BooleanSupplier revoked)throws IOException{
        if(max<1||max>cap)throw new IOException("Source limit");
        MessageDigest raw=sha(),chunk=sha();List<String> chunks=new ArrayList<>();
        byte[] buffer=new byte[64*1024];long size=0;int used=0;
        for(;;){
            check(revoked);int count=in.read(buffer);check(revoked);
            if(count<0)break;
            if(count==0||count>max-size)throw new IOException("Source size");
            raw.update(buffer,0,count);size+=count;
            for(int at=0;at<count;){
                int amount=Math.min(count-at,CHUNK-used);chunk.update(buffer,at,amount);at+=amount;used+=amount;
                if(used==CHUNK){chunks.add(hex(chunk.digest()));used=0;}
            }
        }
        if(size<1)throw new IOException("Empty source");
        if(used>0)chunks.add(hex(chunk.digest()));
        String digest=hex(raw.digest());return new SourceProof(size,digest,fingerprint(size,digest,chunks));
    }
}
