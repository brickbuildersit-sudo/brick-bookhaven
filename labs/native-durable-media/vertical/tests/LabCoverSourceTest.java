package lab.bookhaven.logical;
import java.io.*;
import java.nio.file.*;
import java.util.Arrays;
public final class LabCoverSourceTest {
    interface Attempt{void run()throws IOException;}
    static void deny(Attempt attempt)throws Exception{try{attempt.run();throw new AssertionError("Unexpected cover admission");}catch(IOException expected){}}
    public static void main(String[] args)throws Exception{
        byte[] source=Files.readAllBytes(Paths.get(args[0]));
        byte[] png=LabCoverSource.read(new ByteArrayInputStream(source),LabCoverSource.SOURCE_HASH,LabCoverSource.SOURCE_SIZE);
        if(png.length!=LabCoverSource.COVER_SIZE)throw new AssertionError("Cover size");
        deny(()->LabCoverSource.read(new ByteArrayInputStream(source),LabCoverSource.COVER_HASH,LabCoverSource.SOURCE_SIZE));
        deny(()->LabCoverSource.read(new ByteArrayInputStream(Arrays.copyOf(source,source.length-1)),LabCoverSource.SOURCE_HASH,LabCoverSource.SOURCE_SIZE));
        byte[] tampered=source.clone();tampered[50]^=1;deny(()->LabCoverSource.read(new ByteArrayInputStream(tampered),LabCoverSource.SOURCE_HASH,LabCoverSource.SOURCE_SIZE));
        deny(()->LabCoverSource.read(new ByteArrayInputStream(Arrays.copyOf(source,source.length+1)),LabCoverSource.SOURCE_HASH,LabCoverSource.SOURCE_SIZE));
        System.out.println("PASS exact original cover page; wrong source, truncated, tampered and oversized sources denied");
    }
}
