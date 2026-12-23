package org.brick.bookhaven.r13;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
public final class OriginalDriveClientTest {
    static final String SYNTH_COOKIE="__Host-bookhaven=fixture-only.abc; Path=/; Secure; HttpOnly; SameSite=Strict";
    static final String COOKIE="__Host-bookhaven=fixture-only.abc";
    static OriginalDriveClient.Response response(int status,String type,String location,String cookie,byte[] body){
        Map<String,List<String>> h=new HashMap<>();
        if(type!=null)h.put("Content-Type",Arrays.asList(type));
        if(location!=null)h.put("Location",Arrays.asList(location));
        if(cookie!=null)h.put("Set-Cookie",Arrays.asList(cookie));
        return new OriginalDriveClient.Response(status,h,body==null?null:new ByteArrayInputStream(body),null);
    }
    static byte[] b(String s){return s.getBytes(StandardCharsets.UTF_8);}
    static void check(boolean value,String label){if(!value)throw new AssertionError(label);}
    interface Action{void run()throws Exception;}
    static void denied(Action a,String label)throws Exception{try{a.run();throw new AssertionError(label);}catch(IOException good){}}
    public static void main(String[] args)throws Exception{
        final List<String> paths=new ArrayList<>();
        OriginalDriveClient c=new OriginalDriveClient((method,path,cookie,body)->{
            paths.add(method+" "+path);
            check(OriginalDriveClient.allowed(method,path),"allowlist");
            if(path.endsWith("/login")){
                check(cookie==null,"login never uses prior session");
                check(new String(body,StandardCharsets.UTF_8).equals("password=fixture-only%21"),"exact form encoding");
                return response(303,null,"/",SYNTH_COOKIE,null);
            }
            check(COOKIE.equals(cookie),"opaque cookie only in synthetic transport");
            if(path.endsWith("/catalog"))return response(200,"application/json",null,null,b("{\"books\":[{\"id\":\"synthetic-1\",\"title\":\"Fixture\",\"theme\":\"Test\"}]}"));
            if(path.endsWith("/pdf/synthetic-1"))return response(200,"application/pdf",null,null,b("%PDF-1.4\nfixture-only"));
            if(path.endsWith("/logout"))return response(303,null,"/",null,null);
            return response(404,null,null,null,null);
        });
        char[] password="fixture-only!".toCharArray();c.login(password);
        check(c.hasSession(),"session verified");for(char x:password)check(x==0,"password array erased");
        check(new String(c.catalog(),StandardCharsets.UTF_8).contains("synthetic-1"),"catalog read");
        File f=File.createTempFile("drive-contract-fixture",".pdf");
        try{c.pdf("synthetic-1",f);check(f.length()>5,"PDF copied");
            denied(()->c.pdf("../secret",f),"traversal denied");
            c.logout();check(!c.hasSession(),"local logout");
            denied(c::catalog,"catalog before auth");
        }finally{f.delete();}
        check(paths.equals(Arrays.asList("POST /__bookhaven/login","GET /__bookhaven/catalog","GET /__bookhaven/pdf/synthetic-1","POST /__bookhaven/logout")),"exact routes only");
        for(OriginalDriveClient.Response r:Arrays.asList(
            response(200,"text/html",null,null,b("countdown")),
            response(302,null,"/",SYNTH_COOKIE,null),
            response(303,null,"https://example.invalid/",SYNTH_COOKIE,null),
            response(303,null,"/",null,null),
            response(303,null,"/","__Host-bookhaven=x; Path=/; Secure; HttpOnly",null),
            response(303,null,"/",SYNTH_COOKIE+"; Domain=example.invalid",null))){
            OriginalDriveClient x=new OriginalDriveClient((m,p,k,v)->r);
            denied(()->x.login("fixture-only!".toCharArray()),"invalid login response");
            check(!x.hasSession(),"denied login no cookie");
        }
        OriginalDriveClient x=new OriginalDriveClient((m,p,k,v)->p.endsWith("login")?response(303,null,"/",SYNTH_COOKIE,null):response(404,"text/html",null,null,b("blocked")));
        x.login("fixture-only!".toCharArray());denied(x::catalog,"expired session");check(!x.hasSession(),"session cleared");
        int[] count={0};OriginalDriveClient bad=new OriginalDriveClient((m,p,k,v)->p.endsWith("login")?response(303,null,"/",SYNTH_COOKIE,null):response(200,"application/pdf",null,null,b("<html>not PDF</html>")));
        bad.login("fixture-only!".toCharArray());File badPdf=File.createTempFile("bad-pdf-fixture",".pdf");
        denied(()->bad.pdf("synthetic-1",badPdf),"bad PDF");check(!badPdf.exists(),"invalid file removed");
        denied(()->OriginalDriveClient.copyBounded(new ByteArrayInputStream(new byte[17]),new ByteArrayOutputStream(),16),"size limit");
        check(!OriginalDriveClient.allowed("GET","/"),"old room not requested");
        check(!OriginalDriveClient.allowed("GET","/__bookhaven/pdf/x?y=1"),"query rejected");
        check(!OriginalDriveClient.allowed("GET","https://example.invalid/"),"arbitrary host rejected");
        System.out.println("PASS: synthetic original login 303/cookie, exact routes, memory-only session, catalog/PDF, logout, countdown/redirect/cookie denial, expired session, invalid PDF and size cap. No real network/login/books exercised.");
    }
}
