package org.brick.bookhaven.r13;
import java.io.*;import java.util.*;import java.nio.charset.StandardCharsets;
public final class OriginalDriveRangeTest{
 static void check(boolean x,String msg){if(!x)throw new AssertionError(msg);}
 static OriginalDriveClient.Response r(int status,String range,byte[] data){
  Map<String,List<String>> h=new HashMap<>();h.put("Content-Type",Arrays.asList("application/pdf"));
  if(range!=null)h.put("Content-Range",Arrays.asList(range));
  if(status==303){h.put("Location",Arrays.asList("/"));h.put("Set-Cookie",Arrays.asList("__Host-bookhaven=fixture; Path=/; Secure; HttpOnly; SameSite=Strict"));}
  if(data!=null)h.put("Content-Length",Arrays.asList(Integer.toString(data.length)));
  return new OriginalDriveClient.Response(status,h,data==null?null:new ByteArrayInputStream(data),null);
 }
 interface Checked{void run()throws Exception;}
 static void reject(Checked c)throws Exception{try{c.run();throw new AssertionError("accepted invalid range");}catch(IOException ok){}}
 public static void main(String[] args)throws Exception{
  int size=34133566;byte[] large=new byte[size];System.arraycopy("%PDF-".getBytes(StandardCharsets.US_ASCII),0,large,0,5);
  final int[] mode={0},calls={0};
  OriginalDriveClient c=new OriginalDriveClient((method,path,cookie,b)->{
   if(path.endsWith("/login"))return r(303,null,null);
   if(path.endsWith("/logout"))return r(200,null,null);
   check(cookie!=null&&path.equals("/__bookhaven/pdf/book-one"),"authorized exact import");
   return r(200,null,large);
  },(path,cookie,range)->{
   check(cookie!=null&&path.equals("/__bookhaven/pdf/book-one"),"authorized range");
   calls[0]++;String[] chunks=range.substring(6).split("-");int start=Integer.parseInt(chunks[0]),end=Integer.parseInt(chunks[1]);
   if(mode[0]==1)return r(200,null,new byte[16]);
   if(mode[0]==2)return r(206,"bytes 0-15/999",new byte[16]);
   if(mode[0]==3)return r(206,"bytes "+start+"-"+end+"/"+size,new byte[end-start]);
   if(mode[0]==4)return r(206,"bytes "+start+"-"+end+"/"+size,new byte[end-start+2]);
   return r(206,"bytes "+start+"-"+end+"/"+size,Arrays.copyOfRange(large,start,end+1));
  });
  c.login("test-only-key".toCharArray());OriginalDriveClient.RangePart probe=c.pdfRange("book-one",0,16,0);
  check(probe.total==size&&probe.bytes.length==16,"genuine size metadata");
  check(c.pdfRange("book-one",size-4096,size,size).bytes.length==4096,"tail");
  int before=calls[0];reject(()->c.pdfRange("../bad",0,16,size));reject(()->c.pdfRange("book-one",0,OriginalDriveClient.MAX_RANGE+1,size));check(calls[0]==before,"invalid path and over-limit not sent");
  for(int i=1;i<=4;i++){mode[0]=i;reject(()->c.pdfRange("book-one",0,16,size));}
  mode[0]=0;File temp=File.createTempFile("large-book-fixture",".pdf");
  try{c.pdf("book-one",temp);check(temp.length()==size,"full import over old 16MiB and 30MiB caps");}finally{temp.delete();}
  c.logout();reject(()->c.pdfRange("book-one",0,16,size));
  System.out.println("PASS: 34,133,566-byte import; valid authenticated ranges; wrong status, length, total, route and oversized segment rejected.");
 }
}
