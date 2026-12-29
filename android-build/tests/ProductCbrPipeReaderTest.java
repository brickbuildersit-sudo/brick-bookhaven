package lab.bookhaven.cbr;
import java.io.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicInteger;
/** Actual product bounded spool parser, not native archive decompression proof. */
public final class ProductCbrPipeReaderTest {
    private static void require(boolean v){if(!v)throw new AssertionError();}
    private static void row(DataOutputStream out,String name,int role,int size,byte[] bytes)throws IOException{byte[] n=name.getBytes(StandardCharsets.UTF_8);out.writeByte(1);out.writeByte(role);out.writeShort(n.length);out.writeInt(size);out.write(n);out.write(bytes);}
    private static byte[] fixture(String name,int role,int size,boolean duplicate,int pages,int rows)throws IOException{ByteArrayOutputStream raw=new ByteArrayOutputStream();DataOutputStream out=new DataOutputStream(raw);row(out,name,role,size,new byte[]{1,2,3});if(duplicate)row(out,name,role,size,new byte[]{1,2,3});out.writeByte(255);out.writeShort(pages);out.writeShort(rows);return raw.toByteArray();}
    private static void clean(Path dir)throws IOException{try(DirectoryStream<Path> entries=Files.newDirectoryStream(dir)){for(Path p:entries)Files.delete(p);}Files.delete(dir);}
    private static void deny(byte[] input)throws Exception{Path dir=Files.createTempDirectory("bh-cbr-negative");try{try{CbrPipeReader.receive(new ByteArrayInputStream(input),dir.toFile(),(file,name,sha,role)->{},n->{});throw new AssertionError("accepted malformed");}catch(IOException expected){}}finally{clean(dir);}}
    public static void main(String[] args)throws Exception{
        byte[] valid=fixture("pages/01.png",1,3,false,1,1);Path dir=Files.createTempDirectory("bh-cbr-positive");AtomicInteger count=new AtomicInteger();try{
            require(CbrPipeReader.receive(new ByteArrayInputStream(valid),dir.toFile(),(file,name,sha,role)->{require(name.equals("pages/01.png")&&role==1&&file.getName().equals("entry-0001.bin"));require(Arrays.equals(Files.readAllBytes(file.toPath()),new byte[]{1,2,3}));require(sha.equals(CbrPipeReader.hex(MessageDigest.getInstance("SHA-256").digest(new byte[]{1,2,3}))));count.incrementAndGet();},n->require(n==1))==1&&count.get()==1);
        }finally{clean(dir);}
        deny(fixture("../page.png",1,3,false,1,1));deny(fixture("page.svg",1,3,false,1,1));deny(fixture("page.png",2,3,false,1,1));deny(fixture("page.png",1,22*1024*1024+1,false,1,1));deny(fixture("page.png",1,3,true,2,2));deny(fixture("page.png",1,3,false,2,1));deny(Arrays.copyOf(valid,valid.length-1));
        System.out.println("PASS actual CBR pipe exact spool and seven malformed input denials");
    }
}
