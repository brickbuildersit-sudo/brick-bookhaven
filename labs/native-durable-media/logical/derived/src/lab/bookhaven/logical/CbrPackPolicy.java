package lab.bookhaven.logical;
import java.io.*;
import java.nio.channels.FileChannel;
import java.nio.file.*;
import lab.bookhaven.MediaLab;

/** Explicit fresh native CBR profile. Self-validation is structural; a logical
 * commit must bind a separately trusted source/index witness. */
public final class CbrPackPolicy implements MediaLab.ProfilePolicy {
    private final StrictDerivedPolicy existing=new StrictDerivedPolicy();
    public long limit(String kind){return CbrPack.KIND.equals(kind)?CbrPack.MAX_PACK:existing.limit(kind);}
    public void validate(MediaLab.Intent intent,Path file)throws IOException{
        if(!CbrPack.KIND.equals(intent.format)){existing.validate(intent,file);return;}
        try(FileChannel channel=FileChannel.open(file,StandardOpenOption.READ,LinkOption.NOFOLLOW_LINKS)){
            CbrPack.Index index=CbrPack.inspect(channel);
            if(index.packSize!=intent.size)throw new IOException("Pack intent size");
            OutputStream discard=new OutputStream(){@Override public void write(int x){}@Override public void write(byte[] b,int offset,int length){}};
            for(int i=0;i<index.pages.size();i++)CbrPack.copyPage(channel,index,i,discard);
        }
    }
}
