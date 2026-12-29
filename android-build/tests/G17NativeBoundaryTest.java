package org.brick.bookhaven.r13;
import java.io.*;import java.util.*;
/** JVM-only native policy/cookie checks. No WebView, Android app, or network. */
public final class G17NativeBoundaryTest {
 static void check(boolean v,String msg){if(!v)throw new AssertionError(msg);}
 interface Action {void run() throws Exception;}
 static void reject(Action call)throws Exception{try{call.run();throw new AssertionError("accepted negative fixture");}catch(IOException expected){}}
 public static void main(String[] args)throws Exception{
   String host="appassets.androidplatform.net";
   check(WebAssetPolicy.isLocal("https",host,null,-1),"bundled HTTPS origin");
   for(String bad:new String[]{"http","file","content","data","blob"})check(!WebAssetPolicy.isLocal(bad,host,null,-1),"scheme denied");
   for(String bad:new String[]{"evil.invalid",host+".invalid","APPASSETS.ANDROIDPLATFORM.NET",""})check(!WebAssetPolicy.isLocal("https",bad,null,-1),"host denied");
   check(!WebAssetPolicy.isLocal("https",host,"user",443),"userinfo denied");check(!WebAssetPolicy.isLocal("https",host,null,444),"port denied");
   for(String bad:new String[]{"/prototype/reader.html","/prototype/index.html/", "/__native_drive/token","/assets/other.js"})check(!WebAssetPolicy.isPageRoute(bad),"top-level route denied");
   for(String bad:new String[]{"/../book","/assets/../../book","/assets\\book","/assets/\0book"})check(!WebAssetPolicy.isSafePath(bad),"decoded traversal denied");
   for(String bad:new String[]{"bytes=0-1,3-4","bytes=5-4","bytes=10-15","bytes=-0","bytes=9999999999999999999-","bytes=-"})check(WebAssetPolicy.range(bad,10)==null,"local range denied");
   for(String route:new String[]{"/__native_drive/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","/__native_drive_range/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/0/6"}){
      check(WebAssetPolicy.exactNativeCapabilityUri(route,route,null,null),"exact native capability");
      check(!WebAssetPolicy.exactNativeCapabilityUri(route,route.replace("aaa","%61aa"),null,null),"encoded token denied");
      check(!WebAssetPolicy.exactNativeCapabilityUri(route,route,"",null),"empty query denied");
      check(!WebAssetPolicy.exactNativeCapabilityUri(route,route,null,"alias"),"fragment denied");
      check(!WebAssetPolicy.exactNativeCapabilityUri(route,route,null,""),"empty fragment denied");
   }
   check(WebAssetPolicy.exactNativeCapabilityUri("/assets/book cover.png","/assets/book%20cover.png",null,null),"existing encoded bundled asset behavior unchanged");
   String cookie="__Host-bookhaven=fixture; Path=/; Secure; HttpOnly; SameSite=Strict";
   check(OriginalDriveClient.validCookie(Arrays.asList(cookie)).equals("__Host-bookhaven=fixture"),"valid synthetic cookie");
   for(String bad:new String[]{cookie.replace("; Secure",""),cookie.replace("; HttpOnly",""),cookie.replace("SameSite=Strict","SameSite=None"),cookie+"; Domain=synthetic.invalid",cookie.replace("Path=/","Path=/other"),cookie.replace("fixture","fixture%0a")})reject(()->OriginalDriveClient.validCookie(Arrays.asList(bad)));
   reject(()->OriginalDriveClient.validCookie(Arrays.asList(cookie,cookie)));
   for(String bad:new String[]{"https://synthetic.invalid/__bookhaven/catalog","/__bookhaven/v2/catalog?folder=A&folder=B","/__bookhaven/v2/catalog?cursor=A%26evil","/__bookhaven/v2/file/A?version=x&x=y","/__bookhaven/pdf/../other","/__bookhaven/catalog#x","/__bookhaven/updates/v1/latest"})check(!OriginalDriveClient.allowed("GET",bad),"native path denied");
   ByteArrayOutputStream out=new ByteArrayOutputStream();reject(()->OriginalDriveClient.copyBounded(new ByteArrayInputStream(new byte[9]),out,8));
   char[] pw="synthetic-password-only".toCharArray();
   OriginalDriveClient denied=new OriginalDriveClient((method,path,prior,body)->new OriginalDriveClient.Response(302,Map.of("Location",List.of("https://synthetic.invalid")),null,null));
   reject(()->denied.login(pw));check(!denied.hasSession(),"redirect no session");for(char c:pw)check(c==0,"password cleared");
   System.out.println("PASS G17-NATIVE JVM boundary/cookie/route/range/cap/redirect checks (not caller-frame DAST)");
 }
}
