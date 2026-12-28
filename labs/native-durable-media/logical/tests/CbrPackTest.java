package lab.bookhaven.logical;
import java.io.*;
import java.nio.*;
import java.nio.channels.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;

public final class CbrPackTest {
    interface Attempt {void run()throws Exception;}
    private static int denied;
    private static void reject(Attempt fn)throws Exception{try{fn.run();throw new AssertionError("Accepted negative");}catch(IOException|IllegalArgumentException expected){denied++;}}
    private static byte[] sha(byte[] b)throws Exception{return MessageDigest.getInstance("SHA-256").digest(b);}
    private static String hex(byte[] b){StringBuilder s=new StringBuilder();for(byte x:b)s.append(String.format(Locale.ROOT,"%02x",x&255));return s.toString();}
    private static String fileSha(Path p)throws Exception{MessageDigest d=MessageDigest.getInstance("SHA-256");try(InputStream in=Files.newInputStream(p)){byte[] b=new byte[65536];for(int n;(n=in.read(b))!=-1;)d.update(b,0,n);}return hex(d.digest());}
    private static CbrPack.Index read(Path p,CbrPack.Source s,String digest,long size)throws Exception{try(FileChannel f=FileChannel.open(p,StandardOpenOption.READ)){return CbrPack.readIndex(f,s,digest,size);}}
    private static void overwrite(Path file,long offset,byte[] data)throws Exception{try(FileChannel f=FileChannel.open(file,StandardOpenOption.WRITE)){ByteBuffer b=ByteBuffer.wrap(data);while(b.hasRemaining()){offset+=f.write(b,offset);}f.force(true);}}
    private static void comparePage(Path pack,CbrPack.Index index,int i,Path expected)throws Exception{
        MessageDigest d=MessageDigest.getInstance("SHA-256");
        try(FileChannel f=FileChannel.open(pack,StandardOpenOption.READ);DigestOutputStream out=new DigestOutputStream(new OutputStream(){@Override public void write(int value){}},d)){CbrPack.copyPage(f,index,i,out);}
        if(!hex(d.digest()).equals(fileSha(expected)))throw new AssertionError("Page mismatch");
    }
    public static void main(String[] args)throws Exception{
        Path work=Paths.get(args[0]);Files.createDirectory(work);
        Path stage=Paths.get(args[1]),manifest=Paths.get(args[2]);String sourceSha=args[3];long sourceSize=Long.parseLong(args[4]);
        CbrPack.Source source=new CbrPack.Source(sourceSha,sourceSize);
        List<CbrPack.StagedPage> pages=new ArrayList<>();
        for(String row:Files.readAllLines(manifest)){
            String[] fields=row.split("\t");Path file=stage.resolve(fields[0]);pages.add(new CbrPack.StagedPage(file,fields[1],"image/png",512,456,(int)Files.size(file),fields[2]));
        }
        if(pages.size()!=110)throw new AssertionError("Wrong fixture count");
        Path pack=work.resolve("pages.bhp");CbrPack.Built built=CbrPack.build(pack,source,pages);
        if(!built.packSha.equals(fileSha(pack)))throw new AssertionError("Pack digest");
        CbrPack.Index index=read(pack,source,built.index.digest,built.index.packSize);
        for(int i=0;i<110;i++)comparePage(pack,index,i,pages.get(i).path);
        Path repeat=work.resolve("repeat.bhp");CbrPack.Built repeated=CbrPack.build(repeat,source,pages);
        if(!built.packSha.equals(repeated.packSha)||!index.digest.equals(repeated.index.digest))throw new AssertionError("Nondeterministic encoding");
        reject(()->read(pack,new CbrPack.Source(hex(new byte[32]),source.size),index.digest,index.packSize));
        reject(()->read(pack,source,hex(new byte[32]),index.packSize));
        reject(()->read(pack,source,index.digest,index.packSize+1));
        reject(()->CbrPack.build(pack,source,pages)); // never overwrite
        reject(()->CbrPack.build(work.resolve("duplicate"),source,Arrays.asList(pages.get(0),pages.get(0))));
        reject(()->new CbrPack.StagedPage(pages.get(0).path,"../bad.png","image/png",512,456,1,pages.get(0).page.sha));
        reject(()->new CbrPack.StagedPage(pages.get(0).path,"bad.png","image/png",40000,40000,1,pages.get(0).page.sha));
        reject(()->new CbrPack.StagedPage(pages.get(0).path,"bad.png","image/png",1,1,CbrPack.MAX_PAGE+1,pages.get(0).page.sha));
        reject(()->CbrPack.build(work.resolve("corrupt-page"),source,Arrays.asList(new CbrPack.StagedPage(pages.get(0).path,"wrong.png","image/png",512,456,pages.get(0).page.size,hex(new byte[32])))));
        // Tamper actual data while preserving footer and index. Page hash detects it.
        Path tamper=work.resolve("tamper.bhp");Files.copy(pack,tamper);
        overwrite(tamper,index.pages.get(0).offset,new byte[]{0});
        reject(()->comparePage(tamper,read(tamper,source,index.digest,index.packSize),0,pages.get(0).path));
        // Change offsets and forge embedded footer digest; trusted digest still denies.
        Path indexTamper=work.resolve("index-tamper.bhp");Files.copy(pack,indexTamper);
        byte[] footer=new byte[52];long footerStart=index.packSize-52;
        try(FileChannel f=FileChannel.open(indexTamper,StandardOpenOption.READ)){f.position(footerStart);ByteBuffer b=ByteBuffer.wrap(footer);while(b.hasRemaining())if(f.read(b)<0)throw new EOFException();}
        ByteBuffer f=ByteBuffer.wrap(footer);f.position(8);long start=f.getLong();int length=f.getInt();byte[] raw=new byte[length];
        try(FileChannel in=FileChannel.open(indexTamper,StandardOpenOption.READ)){in.position(start);ByteBuffer b=ByteBuffer.wrap(raw);while(b.hasRemaining())if(in.read(b)<0)throw new EOFException();}
        int n=ByteBuffer.wrap(raw,2,2).getShort()&65535;int firstOffset=4+n+1+4+4;ByteBuffer.wrap(raw,firstOffset,8).putLong(49L);
        byte[] newHash=sha(raw);overwrite(indexTamper,start,raw);overwrite(indexTamper,index.packSize-32,newHash);
        reject(()->read(indexTamper,source,index.digest,index.packSize));
        reject(()->read(indexTamper,source,hex(newHash),index.packSize)); // even a trusted malformed range cannot overlap/gap
        reject(()->comparePage(pack,index,110,pages.get(0).path));
        System.out.println("CBR_PACK PASS pages=110 negative="+denied+" sourceBytes="+source.size+" packBytes="+index.packSize+" sourceSha="+source.sha+" packSha="+built.packSha+" indexSha="+index.digest);
    }
}
