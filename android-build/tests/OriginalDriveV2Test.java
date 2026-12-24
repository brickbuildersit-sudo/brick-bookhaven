package org.brick.bookhaven.r13;
import java.io.*;import java.util.*;import java.nio.charset.StandardCharsets;
public final class OriginalDriveV2Test {
 static final String VERSION="2026-12-24T09:00:00.000Z", PATH="/__bookhaven/v2/file/book-1?version=2026-12-24T09%3A00%3A00.000Z";
 static void check(boolean v,String msg){if(!v)throw new AssertionError(msg);}
 static OriginalDriveClient.Response response(int status,String type,String range,byte[] data){
  Map<String,List<String>> h=new HashMap<>();
  if(type!=null)h.put("Content-Type",Arrays.asList(type));
  if(range!=null)h.put("Content-Range",Arrays.asList(range));
  if(data!=null)h.put("Content-Length",Arrays.asList(Integer.toString(data.length)));
  if(status==303){h.put("Location",Arrays.asList("/"));h.put("Set-Cookie",Arrays.asList("__Host-bookhaven=fixture; Path=/; Secure; HttpOnly; SameSite=Strict"));}
  return new OriginalDriveClient.Response(status,h,data==null?null:new ByteArrayInputStream(data),null);
 }
 interface Test{void run()throws Exception;}
 static void reject(Test t)throws Exception{try{t.run();throw new AssertionError("unexpected success");}catch(IOException ok){}}
 public static void main(String[] args)throws Exception{
   byte[] book=new byte[OriginalDriveClient.MAX_RANGE+15];System.arraycopy("%PDF-".getBytes(StandardCharsets.US_ASCII),0,book,0,5);
   int[] mode={0},calls={0},retry={0};
   OriginalDriveClient client=new OriginalDriveClient((method,path,cookie,body)->{
     if(path.endsWith("/login"))return response(303,null,null,null);
     check(cookie!=null&&path.equals("/__bookhaven/v2/catalog?folder=folderA&cursor=cursorZ"),"catalog route");
     return response(200,"application/json",null,"{}".getBytes(StandardCharsets.UTF_8));
   },(path,cookie,range)->{
     check(path.equals(PATH)&&cookie!=null&&OriginalDriveClient.allowed("GET",path),"range path/version and allowlist");
     calls[0]++;String[] p=range.substring(6).split("-");int a=Integer.parseInt(p[0]),b=Integer.parseInt(p[1]);
     if(a>0&&mode[0]==1&&retry[0]++==0)throw new IOException("transient");
     byte[] chunk=Arrays.copyOfRange(book,a,b+1);
     if(mode[0]==2)return response(206,"text/plain","bytes "+a+"-"+b+"/"+book.length,chunk);
     if(mode[0]==3)return response(200,"application/pdf",null,chunk);
     if(mode[0]==4)return response(206,"application/pdf","bytes "+a+"-"+b+"/"+(book.length+1),chunk);
     return response(206,"application/pdf","bytes "+a+"-"+b+"/"+book.length,chunk);
   });
   client.login("fixture-key-only".toCharArray());
   check(client.catalogV2("folderA","cursorZ").length==2,"catalog");
   check(OriginalDriveClient.allowed("GET","/__bookhaven/v2/catalog"),"root");
   check(OriginalDriveClient.allowed("GET","/__bookhaven/v2/catalog?cursor=A-A_"),"root next");
   check(!OriginalDriveClient.allowed("GET","/__bookhaven/v2/catalog?folder=x&evil=1"),"injection blocked");
   check(!OriginalDriveClient.allowed("GET","/__bookhaven/v2/file/x?version=x&evil=1"),"version injection blocked");
   File temp=File.createTempFile("v2-book",".pdf"); mode[0]=1;
   client.downloadV2("book-1","pdf",VERSION,book.length,temp,()->false);
   check(temp.length()==book.length&&calls[0]==3&&retry[0]==2,"resume at uncommitted second range");temp.delete();
   for(int m=2;m<=4;m++){mode[0]=m;reject(()->client.downloadV2("book-1","pdf",VERSION,book.length,temp,()->false));check(!temp.exists(),"failed download deleted");}
   check(OriginalDriveClient.capFor("cbr")==120L*1024*1024&&"application/vnd.comicbook-rar".equals(OriginalDriveClient.mimeFor("cbr")),"CBR typed limit");
   reject(()->client.downloadV2("book-1","cbr",VERSION,100,temp,()->false));
   reject(()->client.downloadV2("book-1","pdf",VERSION,book.length,temp,()->true));
   check(!temp.exists(),"cancel deleted");
   for(byte[] magic:new byte[][]{{82,97,114,33,26,7,0,55},{82,97,114,33,26,7,1,0},{80,75,3,4,0,0,0,0}}){
     OriginalDriveClient rar=new OriginalDriveClient((method,path,cookie,body)->response(303,null,null,null),
       (path,cookie,range)->response(206,"application/vnd.comicbook-rar","bytes 0-7/8",magic));
     rar.login("fixture-key-only".toCharArray());
     if(magic[0]==82){rar.downloadV2("book-1","cbr",VERSION,8,temp,()->false);check(temp.length()==8,"recognized RAR signature");temp.delete();}
     else{reject(()->rar.downloadV2("book-1","cbr",VERSION,8,temp,()->false));check(!temp.exists(),"ZIP disguised as RAR denied");}
   }
   int[] status={404},legacyReads={0};
   OriginalDriveClient old=new OriginalDriveClient((method,path,cookie,body)->{
     if(path.endsWith("/login"))return response(303,null,null,null);
     if(path.equals("/__bookhaven/catalog")){check(cookie!=null,"fallback still authorized");legacyReads[0]++;return response(200,"application/json",null,"{}".getBytes(StandardCharsets.UTF_8));}
     return response(status[0],null,null,null);
   });
   old.login("fixture-key-only".toCharArray());
   for(int code:new int[]{404,405}){status[0]=code;
     try{old.catalogV2("","");throw new AssertionError("v2 unsupported accepted");}
     catch(IOException ex){check("V2_UNSUPPORTED".equals(ex.getMessage()),"root-only fallback signal");}
     check(old.hasSession()&&old.catalog().length==2,"authenticated v1 fallback");
   }
   check(legacyReads[0]==2,"verified v1 requests");
   status[0]=404;reject(()->old.catalogV2("nested",""));check(!old.hasSession(),"nested missing does not fallback");
   old.login("fixture-key-only".toCharArray());status[0]=401;reject(()->old.catalogV2("",""));check(!old.hasSession(),"401 no fallback");
   old.login("fixture-key-only".toCharArray());status[0]=403;reject(()->old.catalogV2("",""));check(!old.hasSession(),"403 no fallback");
   check(OriginalDriveClient.capFor("txt")==1000000,"decimal TXT cap");
   System.out.println("PASS v2 authenticated catalog, strict route, version-pinned ranges, retry same slice, wrong MIME/status/total, cancellation and wrong CBR response and spoofed ZIP denied; RAR4/5 signatures pass; root 404/405 authenticated v1 fallback, nested/auth no fallback");
 }
}
