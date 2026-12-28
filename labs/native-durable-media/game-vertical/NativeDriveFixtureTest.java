package lab.bookhaven.logical;
import java.io.*;import java.nio.file.*;import java.util.*;import org.json.*;
/** Real staged OriginalDriveClient and NativeDriveFixture, no network or Android. */
public final class NativeDriveFixtureTest {
 static void check(boolean yes){if(!yes)throw new AssertionError();}
 interface Attempt {void run()throws Exception;}
 static void deny(Attempt f)throws Exception{try{f.run();throw new AssertionError("Unexpected success");}catch(IOException expected){}}
 static JSONObject poll(NativeDriveFixture d,UUID r)throws Exception{for(int i=0;i<100;i++){JSONObject x=d.poll(r);if("READY".equals(x.getString("status")))return x;Thread.sleep(20);}throw new IOException("Poll timeout");}
 public static void main(String[] args)throws Exception{
  Path root=Files.createTempDirectory("bh-drive-fixture");byte[] source="Synthetic source for real fixture contract".getBytes("UTF-8");NativeDriveFixture d=new NativeDriveFixture(root,source);
  try{
   deny(()->d.page("",""));d.connect();deny(()->d.start(NativeDriveFixture.GOOD,"txt",NativeDriveFixture.VERSION,source.length,1));
   check(d.page("","").getJSONArray("folders").getJSONObject(0).getString("id").equals("fixture-parent"));
   check(d.page("fixture-parent","").getJSONArray("folders").getJSONObject(0).getString("id").equals("fixture-child"));
   check(d.page("fixture-child","").getJSONArray("books").length()==3);
   deny(()->poll(d,d.start(NativeDriveFixture.BAD,"txt",NativeDriveFixture.VERSION,source.length,1)));
   JSONObject good=poll(d,d.start(NativeDriveFixture.GOOD,"txt",NativeDriveFixture.VERSION,source.length,2));
   String url="https://appassets.androidplatform.net"+good.getString("url");
   deny(()->d.open("GET",url,true,null,2));deny(()->d.open("GET",url,false,null,1));deny(()->d.open("GET",url+"?x",false,null,2));
   try(LogicalRepository.RangeResponse r=d.open("GET",url,false,null,2)){check(Arrays.equals(source,r.body.readAllBytes()));}
   deny(()->d.open("GET",url,false,null,2));check(Arrays.equals(source,d.take(2)));deny(()->d.take(2));
   JSONObject again=poll(d,d.start(NativeDriveFixture.GOOD,"txt",NativeDriveFixture.VERSION,source.length,3));
   try(LogicalRepository.RangeResponse r=d.open("GET","https://appassets.androidplatform.net"+again.getString("url"),false,null,3)){
    check(r.body.read()==source[0]);d.disconnect();deny(()->r.body.read());
   }
   deny(()->d.page("",""));System.out.println("PASS actual staged native fixture: nested catalog, exact byte/hash claim, malformed range, duplicate, wrong context/revision and revoked stream");
  }finally{d.close();try(java.util.stream.Stream<Path> paths=Files.list(root)){check(!paths.findAny().isPresent());}Files.delete(root);}
 }
}
