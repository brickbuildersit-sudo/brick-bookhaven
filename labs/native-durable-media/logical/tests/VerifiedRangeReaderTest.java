package lab.bookhaven.logical;

import java.io.*;
import java.nio.file.*;
import java.nio.channels.FileChannel;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicBoolean;
import java.security.MessageDigest;

public final class VerifiedRangeReaderTest {
    private static void require(boolean ok){if(!ok)throw new AssertionError();}
    private interface Action {void run()throws Exception;}
    private static void denied(Action action)throws Exception{try{action.run();throw new AssertionError("Expected denial");}catch(IOException expected){}}
    private static String hash(byte[] bytes)throws Exception{StringBuilder h=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(bytes))h.append(String.format("%02x",b&255));return h.toString();}
    public static void main(String[] args)throws Exception{
        Path path=Files.createTempFile("bh-verified-source-",".bin");
        byte[] sample=new byte[129];for(int i=0;i<sample.length;i++)sample[i]=(byte)i;
        Files.write(path,sample);
        AtomicBoolean lease=new AtomicBoolean(false),revoked=new AtomicBoolean(false);
        try {
            FileChannel fd=FileChannel.open(path,StandardOpenOption.READ);
            try(VerifiedRangeReader reader=new VerifiedRangeReader(fd,()->lease.set(true),hash(sample),sample.length,revoked::get)){
                require(reader.proof.rawSha.equals(reader.proof.fingerprint));require(!lease.get());
                denied(()->reader.range(0,0));denied(()->reader.range(120,10));denied(()->reader.range(0,VerifiedRangeReader.MAX_RANGE+1));
                InputStream first=reader.range(9,8);denied(()->reader.range(0,1));byte[] data=new byte[8];require(first.read(data)==8);require(Arrays.equals(data,Arrays.copyOfRange(sample,9,17)));
                require(first.read()==-1);try(InputStream second=reader.range(100,10)){require(second.read()==100);denied(()->second.skip(1));}
                InputStream next=reader.range(0,2);require(next.read()==0);revoked.set(true);denied(()->next.read());denied(()->reader.range(0,1));
            }
            require(lease.get()&&!fd.isOpen());
            AtomicBoolean badLease=new AtomicBoolean(false);FileChannel bad=FileChannel.open(path,StandardOpenOption.READ);
            denied(()->new VerifiedRangeReader(bad,()->badLease.set(true),"0".repeat(64),sample.length,()->false));require(badLease.get()&&!bad.isOpen());
            // A verified descriptor never adopts a different file found by path.
            Path replacement=Files.createTempFile("bh-replacement-source-",".bin");
            Files.write(replacement,new byte[sample.length]);
            try(FileChannel held=FileChannel.open(path,StandardOpenOption.READ);
                VerifiedRangeReader reader=new VerifiedRangeReader(held,()->{},hash(sample),sample.length,()->false)){
                boolean replaced=false;
                try{Files.move(replacement,path,StandardCopyOption.REPLACE_EXISTING);replaced=true;}catch(IOException deniedByHost){System.out.println("Host denied replacement of held file");}
                try(InputStream bytes=reader.range(9,8)){require(Arrays.equals(bytes.readAllBytes(),Arrays.copyOfRange(sample,9,17)));}
                if(replaced){FileChannel changed=FileChannel.open(path,StandardOpenOption.READ);denied(()->new VerifiedRangeReader(changed,()->{},hash(sample),sample.length,()->false));}
            }finally{Files.deleteIfExists(replacement);}
            Files.write(path,sample);
            try(VerifiedRangeReader reader=new VerifiedRangeReader(FileChannel.open(path,StandardOpenOption.READ),()->{},hash(sample),sample.length,()->false)){
                Files.write(path,new byte[]{99},StandardOpenOption.APPEND);denied(()->reader.range(0,1));
            }
            if(args.length==1){Path big=Path.of(args[0]);long size=Files.size(big);String expected="fcac4c966fb886f102c5503cbf53dfb191012908a2ab85a4f49bed192149b3d2";
                try(VerifiedRangeReader reader=new VerifiedRangeReader(FileChannel.open(big,StandardOpenOption.READ),()->{},expected,size,()->false)){
                    byte[] bytes=new byte[65536];long total=0;for(long offset=0;offset<size;offset+=VerifiedRangeReader.MAX_RANGE){
                        int count=(int)Math.min(size-offset,VerifiedRangeReader.MAX_RANGE);try(InputStream in=reader.range(offset,count)){int n;while((n=in.read(bytes))!=-1)total+=n;}
                    }
                    require(total==size);System.out.println("stream "+total+" "+reader.proof.fingerprint);
                }
            }
        }finally{Files.deleteIfExists(path);}
        System.out.println("PASS verified range window, bounds, exclusivity, close and owner revocation");
    }
}
