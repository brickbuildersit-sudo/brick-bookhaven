package org.brick.bookhaven.r13;
import java.nio.file.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
public final class FixtureDriveClientTest {
 static int checks;
 static void verify(boolean value,String name){checks++;if(!value)throw new AssertionError(name);}
 static boolean denied(IO f,String code){try{f.run();return false;}catch(IOException e){return code.equals(e.getMessage());}}
 interface IO{void run()throws IOException;}
 public static void main(String[] args)throws Exception{
  byte[] bytes=Files.readAllBytes(Paths.get(args[0]));FixtureDriveTransport fixture=new FixtureDriveTransport(bytes);
  OriginalDriveClient c=fixture.client();
  verify(denied(()->c.catalogV2("",""),"SESSION_REQUIRED"),"no session access");
  char[] wrong="wrong-synthetic-key".toCharArray();verify(denied(()->c.login(wrong),"AUTH_DENIED"),"wrong credential denied");
  verify(Arrays.equals(wrong,new char[wrong.length]),"wrong secret cleared");
  char[] right=FixtureDriveTransport.KEY.toCharArray();c.login(right);verify(c.hasSession(),"real client parsed cookie");verify(Arrays.equals(right,new char[right.length]),"synthetic secret cleared");
  verify(new String(c.catalogV2("",""),"UTF-8").contains(FixtureDriveTransport.FOLDER),"root metadata");
  verify(new String(c.catalogV2("",FixtureDriveTransport.CURSOR),"UTF-8").contains("\"nextCursor\":null"),"root continuation");
  verify(new String(c.catalogV2(FixtureDriveTransport.FOLDER,""),"UTF-8").contains(FixtureDriveTransport.GOOD),"folder metadata");
  Path dir=Files.createTempDirectory("g12-fixture");
  try {
   File f=dir.resolve("good.cbz").toFile();
   c.downloadV2(FixtureDriveTransport.GOOD,"cbz",FixtureDriveTransport.VERSION,bytes.length,f,()->false);
   verify(Arrays.equals(Files.readAllBytes(f.toPath()),bytes),"actual ranged streaming exact bytes");
   File bad=dir.resolve("bad.cbz").toFile();
   verify(denied(()->c.downloadV2(FixtureDriveTransport.BAD,"cbz",FixtureDriveTransport.VERSION,bytes.length,bad,()->false),"INVALID_RANGE_RESPONSE"),"bad native range rejected");
   verify(!bad.exists(),"bad file removed");
   File cancelled=dir.resolve("cancel.cbz").toFile();AtomicInteger n=new AtomicInteger();
   verify(denied(()->c.downloadV2(FixtureDriveTransport.SLOW,"cbz",FixtureDriveTransport.VERSION,bytes.length,cancelled,()->n.incrementAndGet()>5),"PREVIEW_CANCELLED"),"native cancellation checked");
   verify(!cancelled.exists(),"cancelled stream removed");
   c.logout();verify(!c.hasSession(),"logout clears session");verify(denied(()->c.catalogV2("",""),"SESSION_REQUIRED"),"disconnected stale session rejected");
   f.delete();
  }finally{try(java.util.stream.Stream<Path> all=Files.walk(dir)){all.sorted(Comparator.reverseOrder()).forEach(p->{try{Files.deleteIfExists(p);}catch(IOException e){throw new RuntimeException(e);}});}}
  System.out.println("PASS "+checks+" actual native client fixture checks");
 }
}
