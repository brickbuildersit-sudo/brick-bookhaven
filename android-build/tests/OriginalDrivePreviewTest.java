package org.brick.bookhaven.r13;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
public final class OriginalDrivePreviewTest {
    static final String COOKIE="__Host-bookhaven=fixture-preview; Path=/; Secure; HttpOnly; SameSite=Strict";
    static OriginalDriveClient.Response result(int status,String type,String len,byte[] data){
        Map<String,List<String>> h=new HashMap<>();
        if(type!=null)h.put("Content-Type",Arrays.asList(type));
        if(len!=null)h.put("Content-Length",Arrays.asList(len));
        if(status==303){h.put("Location",Arrays.asList("/"));h.put("Set-Cookie",Arrays.asList(COOKIE));}
        return new OriginalDriveClient.Response(status,h,data==null?null:new ByteArrayInputStream(data),null);
    }
    static byte[] pdf(int n){byte[] data=new byte[n];byte[] prefix="%PDF-".getBytes(StandardCharsets.US_ASCII);System.arraycopy(prefix,0,data,0,prefix.length);return data;}
    static void check(boolean value,String label){if(!value)throw new AssertionError(label);}
    interface Action{void run()throws Exception;}
    static void denied(Action a,String text)throws Exception{try{a.run();throw new AssertionError(text);}catch(IOException expected){}}
    static OriginalDriveClient client(List<String> calls,String headLen,String getLen,byte[] payload){
        return new OriginalDriveClient((method,path,cookie,body)->{
            calls.add(method+" "+path);
            check(OriginalDriveClient.allowed(method,path),"exact route");
            if(path.endsWith("/login"))return result(303,null,null,null);
            check(cookie!=null&&cookie.startsWith("__Host-bookhaven="),"session");
            return "HEAD".equals(method)?result(200,"application/pdf",headLen,null):result(200,"application/pdf",getLen,payload);
        });
    }
    static void login(OriginalDriveClient c)throws Exception{c.login("fixture-only!".toCharArray());}
    public static void main(String[] args)throws Exception{
        File f=File.createTempFile("preview-test",".pdf");
        try{
            List<String> calls=new ArrayList<>();
            byte[] small=pdf(1024);
            OriginalDriveClient ok=client(calls,"1024","1024",small);login(ok);
            ok.previewPdf("known-book",f,()->false);
            check(f.length()==1024,"small preview");
            check(calls.equals(Arrays.asList("POST /__bookhaven/login","HEAD /__bookhaven/pdf/known-book","GET /__bookhaven/pdf/known-book")),"preflight then exact GET");
            f.delete();calls.clear();
            int largerThanOldCap=1024*1024;
            String largeLength=Integer.toString(largerThanOldCap);
            OriginalDriveClient large=client(calls,largeLength,largeLength,pdf(largerThanOldCap));login(large);
            large.previewPdf("known-book",f,()->false);
            check(f.length()==largerThanOldCap,"automatic preview allows >512 KiB");f.delete();
            calls.clear();large.previewPdf("known-book",f,()->false,true);
            check(f.length()==largerThanOldCap,"same cap explicit mode");f.delete();
            calls.clear();
            String oversize=Integer.toString(OriginalDriveClient.MAX_PDF+1);
            OriginalDriveClient tooBig=client(calls,oversize,oversize,small);login(tooBig);
            denied(()->tooBig.previewPdf("known-book",f,()->false),"auto oversized rejected");
            check(calls.size()==2&&!f.exists(),"oversize HEAD no GET or temp file");
            calls.clear();OriginalDriveClient unknown=client(calls,null,null,small);login(unknown);
            unknown.previewPdf("known-book",f,()->false);
            check(calls.size()==3&&f.length()==1024,"unknown length bounded GET accepted");f.delete();
            calls.clear();OriginalDriveClient unknownOversize=client(calls,null,null,pdf(OriginalDriveClient.MAX_PDF+1));login(unknownOversize);
            denied(()->unknownOversize.previewPdf("known-book",f,()->false),"actual stream exceeds cap");
            check(!f.exists(),"unknown length oversized partial deleted");
            calls.clear();OriginalDriveClient changed=client(calls,"1024","2048",small);login(changed);
            denied(()->changed.previewPdf("known-book",f,()->false),"changed response size");
            check(!f.exists(),"changed length no file");
            calls.clear();OriginalDriveClient lying=client(calls,"1024","1024",pdf(1025));login(lying);
            denied(()->lying.previewPdf("known-book",f,()->false),"extra payload byte");
            check(!f.exists(),"excess data file removed");
            calls.clear();login(ok);
            denied(()->ok.previewPdf("known-book",f,()->true),"cancel before request");
            check(calls.size()==1&&!f.exists(),"cancel before HEAD");
            calls.clear();byte[] bigger=pdf(40000);
            OriginalDriveClient mid=client(calls,"40000","40000",bigger);login(mid);
            AtomicInteger checks=new AtomicInteger();
            denied(()->mid.previewPdf("known-book",f,()->checks.incrementAndGet()>4),"cancel while transfer");
            check(!f.exists(),"partial file removed after cancel");
            mid.previewPdf("known-book",f,()->false);check(f.length()==40000,"same ID retry after cancellation");f.delete();
            calls.clear();OriginalDriveClient overExplicit=client(calls,Integer.toString(OriginalDriveClient.MAX_PDF+1),null,small);login(overExplicit);
            denied(()->overExplicit.previewPdf("known-book",f,()->false,true),"explicit oversized rejected");
            check(calls.size()==2&&!f.exists(),"explicit cap preflight");
            check(!OriginalDriveClient.allowed("HEAD","/__bookhaven/pdf/../bad"),"invalid route");
            check(!OriginalDriveClient.allowed("HEAD","/__bookhaven/catalog"),"arbitrary HEAD denied");
            System.out.println("PASS: HEAD then exact bounded GET preview; auto and explicit 64MiB, >512KiB automatic accepted, cancelled ID retry, unknown-length bounded stream accepted; actual oversize/change/invalid route denied, cancellation before and during transfer deletes private file. Synthetic transport only.");
        }finally{f.delete();}
    }
}
