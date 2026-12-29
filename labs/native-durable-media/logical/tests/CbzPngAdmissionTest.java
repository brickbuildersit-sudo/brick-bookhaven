package lab.bookhaven.logical;
import java.io.*;
import java.awt.image.BufferedImage;
import javax.imageio.ImageIO;
import java.nio.*;
import java.nio.channels.FileChannel;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import java.util.zip.*;

public final class CbzPngAdmissionTest{
 static final String XML="<ComicInfo><Title>QA High Count Comic</Title><Series>High count</Series><Writer>Original synthetic</Writer></ComicInfo>";
 static final CbzPngAdmission.Control LIVE=()->{};
 static void yes(boolean x){if(!x)throw new AssertionError();}
 static void eq(Object x,Object y){if(!Objects.equals(x,y))throw new AssertionError(x+" != "+y);}
 static byte[] utf(String x){return x.getBytes(StandardCharsets.UTF_8);}
 static final class Bytes implements CbzPngAdmission.Source{
  final byte[] z;Bytes(byte[] z){this.z=z;}public long size(){return z.length;}
  public byte[] read(long off,int n){yes(off>=0&&n>=0&&n<=CbzPngAdmission.MAX_READ&&off+n<=z.length);return Arrays.copyOfRange(z,(int)off,(int)off+n);}
 }
 static final class ActualFile implements CbzPngAdmission.Source,AutoCloseable{
  final FileChannel file;final long size;int max,calls;long transferred;ActualFile(Path p)throws IOException{file=FileChannel.open(p,StandardOpenOption.READ);size=file.size();}
  public long size(){return size;}public byte[] read(long off,int n)throws IOException{yes(off>=0&&n>=0&&n<=CbzPngAdmission.MAX_READ&&off+n<=size);calls++;max=Math.max(max,n);transferred+=n;ByteBuffer b=ByteBuffer.allocate(n);while(b.hasRemaining()){int m=file.read(b,off+b.position());if(m<=0)throw new EOFException();}return b.array();}
  public void close()throws IOException{file.close();}
 }
 static byte[] png(int rgb)throws IOException{BufferedImage i=new BufferedImage(32,24,BufferedImage.TYPE_INT_RGB);for(int y=0;y<24;y++)for(int x=0;x<32;x++)i.setRGB(x,y,rgb);ByteArrayOutputStream out=new ByteArrayOutputStream();yes(ImageIO.write(i,"png",out));return out.toByteArray();}
 static CbzPngAdmission.Dimensions decode(byte[] b,CbzPngAdmission.Dimensions d,CbzPngAdmission.Control c)throws IOException{c.check();BufferedImage i=ImageIO.read(new ByteArrayInputStream(b));if(i==null)throw new IOException("JAVA_CODEC_FAILED");try{return new CbzPngAdmission.Dimensions(i.getWidth(),i.getHeight());}finally{i.flush();}}
 static byte[] zip(Map<String,byte[]> files,boolean deflate)throws IOException{ByteArrayOutputStream b=new ByteArrayOutputStream();try(ZipOutputStream z=new ZipOutputStream(b)){for(var e:files.entrySet()){ZipEntry entry=new ZipEntry(e.getKey());if(!deflate){CRC32 crc=new CRC32();crc.update(e.getValue());entry.setMethod(ZipEntry.STORED);entry.setSize(e.getValue().length);entry.setCompressedSize(e.getValue().length);entry.setCrc(crc.getValue());}z.putNextEntry(entry);z.write(e.getValue());z.closeEntry();}}return b.toByteArray();}
 static LinkedHashMap<String,byte[]> files(byte[] first,byte[] second,String xml){LinkedHashMap<String,byte[]> m=new LinkedHashMap<>();m.put("pages/2.png",second);m.put("pages/1.png",first);m.put("ComicInfo.xml",utf(xml));return m;}
 static int le16(byte[] b,int p){return(b[p]&255)|((b[p+1]&255)<<8);}
 static int le32(byte[] b,int p){return le16(b,p)|(le16(b,p+2)<<16);}
 static int be32(byte[] b,int p){return((b[p]&255)<<24)|((b[p+1]&255)<<16)|((b[p+2]&255)<<8)|(b[p+3]&255);}
 static void put16(byte[] b,int p,int v){b[p]=(byte)v;b[p+1]=(byte)(v>>>8);}
 static void put32(byte[] b,int p,int v){put16(b,p,v);put16(b,p+2,v>>>16);}
 static void putBE(byte[] b,int p,int v){b[p]=(byte)(v>>>24);b[p+1]=(byte)(v>>>16);b[p+2]=(byte)(v>>>8);b[p+3]=(byte)v;}
 static int central(byte[] b){int end=b.length-22;yes(le32(b,end)==0x06054b50);return le32(b,end+16);}
 static int nextCentral(byte[] z,int p){return p+46+le16(z,p+28)+le16(z,p+30)+le16(z,p+32);}
 static int local(byte[] z,int c){return le32(z,c+42);}
 static int payload(byte[] z,int c){int p=local(z,c);return p+30+le16(z,p+26)+le16(z,p+28);}
 static byte[] mutate(byte[] base,java.util.function.Consumer<byte[]> change){byte[] b=base.clone();change.accept(b);return b;}
 static byte[] chunk(String name,byte[] body)throws IOException{ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] h=new byte[8];putBE(h,0,body.length);System.arraycopy(utf(name),0,h,4,4);out.write(h);out.write(body);CRC32 crc=new CRC32();crc.update(h,4,4);crc.update(body);byte[] c=new byte[4];putBE(c,0,(int)crc.getValue());out.write(c);return out.toByteArray();}
 static byte[] insert(byte[] png,String type,byte[] body)throws IOException{ByteArrayOutputStream out=new ByteArrayOutputStream();out.write(png,0,33);out.write(chunk(type,body));out.write(png,33,png.length-33);return out.toByteArray();}
 static byte[] truncateIdat(byte[] png)throws IOException{ByteArrayOutputStream out=new ByteArrayOutputStream();out.write(png,0,8);int p=8;while(p<png.length){int n=be32(png,p);String type=new String(png,p+4,4,StandardCharsets.US_ASCII);if(type.equals("IDAT")){yes(n>4);out.write(chunk(type,Arrays.copyOfRange(png,p+8,p+8+n-4)));}else out.write(png,p,n+12);p+=n+12;}return out.toByteArray();}
 interface Checked{void run()throws IOException;}
 static int negative;
 static void reject(String code,Checked t)throws IOException{try{t.run();throw new AssertionError("accepted "+code);}catch(IOException e){if(!e.getMessage().startsWith(code))throw new AssertionError("expected "+code+" got "+e.getMessage(),e);negative++;}}
 static CbzPngAdmission.Result admit(byte[] z)throws IOException{return new CbzPngAdmission(new Bytes(z),CbzPngAdmissionTest::decode,LIVE).admit();}
 static void small()throws Exception{
  byte[] p1=png(0x234567),p2=png(0x123456),base=zip(files(p1,p2,XML),false),def=zip(files(p1,p2,XML),true);
  for(byte[] z:List.of(base,def)){CbzPngAdmission.Result r=admit(z);eq(r.entries,3);eq(r.pages.get(0).name,"pages/1.png");eq(r.pages.get(1).name,"pages/2.png");eq(r.pages.get(1).dimensions.width,32);eq(r.metadata.get("title"),"QA High Count Comic");}
  int c=central(base),c2=nextCentral(base,c),l=local(base,c),l2=local(base,c2),d=central(def),dsc=payload(def,d)+le32(def,d+20);
  reject("ZIP_EOCD",()->admit(Arrays.copyOf(base,base.length-3)));
  reject("ZIP_EOCD",()->admit(mutate(base,z->put16(z,z.length-22+4,1))));
  reject("ZIP_UNSAFE_DUPLICATE_NAME",()->admit(zip(Map.of("../pages/1.png",p1,"ComicInfo.xml",utf(XML)),false)));
  reject("ZIP_UNSAFE_DUPLICATE_NAME",()->admit(mutate(base,z->{z[c2+46+6]='2';z[l2+30+6]='2';})));
  reject("ZIP_LOCAL_NAME",()->admit(mutate(base,z->z[l+30+6]='9')));
  reject("ZIP_FLAGS_METHOD",()->admit(mutate(base,z->{put16(z,c+8,le16(z,c+8)|1);put16(z,l+6,le16(z,l+6)|1);})));
  reject("ZIP_OVERLAP",()->admit(mutate(base,z->put32(z,c2+42,l))));
  reject("ZIP_SIZE_RATIO",()->admit(mutate(base,z->put32(z,c+24,-1))));
  reject("ZIP_SIZE_RATIO",()->admit(mutate(def,z->put32(z,d+24,0x10000000))));
  reject("ZIP_PAYLOAD_CRC",()->admit(mutate(base,z->z[payload(z,c)+20]^=1)));
  reject("ZIP_DESCRIPTOR",()->admit(mutate(def,z->z[dsc+4]^=1)));
  reject("ZIP_LOCAL_SIZE_CRC",()->admit(mutate(base,z->z[l+14]^=1)));
  reject("ZIP_CENTRAL_RANGE",()->admit(mutate(base,z->put16(z,c+28,0))));
  reject("ZIP_UNSUPPORTED_ENTRY_TYPE",()->admit(mutate(base,z->put32(z,c+38,0xa0000000))));
  reject("CBZ_UNSUPPORTED_IMAGE_PROFILE",()->admit(zip(Map.of("pages/1.jpg",p1,"ComicInfo.xml",utf(XML)),false)));
  reject("CBZ_UNSUPPORTED_IMAGE_PROFILE",()->admit(zip(Map.of("pages/1.png",p1,"ComicInfo.xml",utf(XML),"ignored.txt",utf("ignored")),false)));
  reject("PNG_IEND_MISSING",()->admit(zip(files(Arrays.copyOf(p1,p1.length-12),p2,XML),false)));
  reject("PNG_CHUNK_CRC",()->admit(zip(files(mutate(p1,z->z[29]^=1),p2,XML),false)));
  reject("PNG_UNSUPPORTED_EXIF_ANIMATION",()->admit(zip(files(insert(p1,"eXIf",new byte[8]),p2,XML),false)));
  reject("PNG_UNSUPPORTED_EXIF_ANIMATION",()->admit(zip(files(insert(p1,"acTL",new byte[8]),p2,XML),false)));
  reject("PNG_TRUNCATED_TRAILING",()->admit(zip(files(truncateIdat(p1),p2,XML),false)));
  reject("PNG_TRUNCATED_TRAILING",()->admit(zip(files(Arrays.copyOf(p1,p1.length+1),p2,XML),false)));
  reject("CBZ_XML_ENTITY",()->admit(zip(files(p1,p2,"<!DOCTYPE ComicInfo [<!ENTITY x SYSTEM 'file:///denied'>]><ComicInfo><Title>&x;</Title></ComicInfo>"),false)));
  reject("CBZ_XML_INVALID",()->admit(zip(files(p1,p2,"<ComicInfo><Title><b>A</b></Title></ComicInfo>"),false)));
  reject("CBZ_XML_INVALID",()->admit(zip(files(p1,p2,"<ComicInfo><Title x='a'>A</Title></ComicInfo>"),false)));
  reject("CBZ_XML_INVALID",()->admit(zip(files(p1,p2,"<ComicInfo><Unknown>A</Unknown></ComicInfo>"),false)));
  reject("CBZ_XML_ENTITY",()->admit(zip(files(p1,p2,"<ComicInfo><Title>A &amp; B</Title></ComicInfo>"),false)));
  reject("CBZ_XML_DUPLICATE",()->admit(zip(files(p1,p2,"<ComicInfo><Title>A</Title><Title>B</Title></ComicInfo>"),false)));
  reject("CBZ_DECODE_DIMENSIONS",()->new CbzPngAdmission(new Bytes(base),(b,e,ctl)->new CbzPngAdmission.Dimensions(1,1),LIVE).admit());
  reject("CANCELLED",()->new CbzPngAdmission(new Bytes(base),CbzPngAdmissionTest::decode,new CbzPngAdmission.Control(){int calls;public void check()throws IOException{if(++calls>15)throw new IOException("CANCELLED");}}).admit());
  reject("ZIP_SHORT_READ",()->new CbzPngAdmission(new CbzPngAdmission.Source(){public long size(){return base.length;}public byte[] read(long p,int n){return new byte[Math.max(0,n-1)];}},CbzPngAdmissionTest::decode,LIVE).admit());
  reject("CODEC_FAILED",()->new CbzPngAdmission(new Bytes(base),(b,e,ctl)->{throw new IOException("CODEC_FAILED");},LIVE).admit());
  System.out.println("PASS 2 stored/deflate+descriptor positives; "+negative+" archive/source/PNG/metadata/decode/cancel negatives");
 }
 static void actual(Path path)throws Exception{
  MessageDigest md=MessageDigest.getInstance("SHA-256");try(InputStream i=Files.newInputStream(path)){byte[] buf=new byte[65536];int n;while((n=i.read(buf))!=-1)md.update(buf,0,n);}
  eq(java.util.HexFormat.of().formatHex(md.digest()),"a9e71689f1fc509a7d72d566a0fc0959872f75ac9dad3b60bb0ab9bca366fe8e");
  int[] ordinal={0};long t=System.nanoTime();try(ActualFile s=new ActualFile(path)){
   CbzPngAdmission.Result r=new CbzPngAdmission(s,(b,expected,ctl)->{ctl.check();BufferedImage img=ImageIO.read(new ByteArrayInputStream(b));if(img==null)throw new IOException("JAVA_CODEC_FAILED");int page=++ordinal[0],color=((page*23&255)<<16)|((page*41&255)<<8)|(page*71&255);int hit=0;try{for(int y=200;y<2200;y+=200)for(int x=200;x<1400;x+=200)if((img.getRGB(x,y)&0xffffff)==color)hit++;yes(hit>=40);return new CbzPngAdmission.Dimensions(img.getWidth(),img.getHeight());}finally{img.flush();}},LIVE).admit();
   eq(r.entries,111);eq(r.pages.size(),110);eq(ordinal[0],110);eq(r.metadata.get("title"),"QA High Count Comic");eq(r.metadata.get("series"),"High count");eq(r.metadata.get("writer"),"Original synthetic");
   eq(r.directoryDigest,"58ab1c00cc70a39c7938f06f89c627f9e45171b92a3a442056c09d329cfeb9a7");eq(r.centralDigest,"1fe3957e5da05ac9c139404272e725c88c1b6d0570d6ce68b50d8fe2949328bd");
   for(int i=0;i<110;i++){eq(r.pages.get(i).name,"pages/"+(i+1)+".png");eq(r.pages.get(i).dimensions.width,1600);eq(r.pages.get(i).dimensions.height,2400);}
   System.out.println("PASS exact high-count original 110-page ZIP/PNG CRC/zlib/full JVM codec and per-page pixel oracle; directoryDigest="+r.directoryDigest+" centralDigest="+r.centralDigest+" calls="+s.calls+" readBytes="+s.transferred+" maxRead="+s.max+" expandedSelected="+r.selectedBytes+" elapsedMs="+((System.nanoTime()-t)/1000000));
  }
 }
 public static void main(String[] args)throws Exception{small();if(args.length>0)actual(Path.of(args[0]));}
}
