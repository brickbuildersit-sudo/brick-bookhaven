package org.brick.bookhaven.r13;

import com.sun.net.httpserver.*;
import javax.net.ssl.*;
import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;

/** Real JVM TLS connection, fixed-origin client redirected only by its test opener. */
public final class OriginalDriveTlsTest {
    static final byte[] PDF="%PDF-synthetic".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
    static final String COOKIE="__Host-bookhaven=fixture-only";
    static final String ROOT="/__bookhaven";
    static final AtomicInteger requests=new AtomicInteger(), redirects=new AtomicInteger(), ranges=new AtomicInteger();
    static volatile Throwable handlerFailure; static volatile String mode="ok"; static volatile boolean session;
    static void check(boolean condition,String message){if(!condition)throw new AssertionError(message);}
    static void reply(HttpExchange x,int status,byte[] body)throws IOException{
        x.sendResponseHeaders(status,body==null?-1:body.length);
        if(body!=null)x.getResponseBody().write(body);
        x.close();
    }
    static void serve(HttpExchange x)throws IOException{
        requests.incrementAndGet();String path=x.getRequestURI().toString();
        check(OriginalDriveClient.ORIGIN.equals(x.getRequestHeaders().getFirst("Origin")),"fixed origin");
        check("identity".equals(x.getRequestHeaders().getFirst("Accept-Encoding")),"identity request");
        if(path.equals(ROOT+"/login")){
            check("POST".equals(x.getRequestMethod())&&x.getRequestHeaders().getFirst("Cookie")==null,"login boundary");
            check(new String(x.getRequestBody().readAllBytes(),java.nio.charset.StandardCharsets.UTF_8).equals("password=fixture-password"),"fixture password");
            session=true;x.getResponseHeaders().add("Location","/");
            x.getResponseHeaders().add("Set-Cookie",COOKIE+"; Path=/; Secure; HttpOnly; SameSite=Strict");
            reply(x,303,null);return;
        }
        if(path.equals("/never")){redirects.incrementAndGet();reply(x,200,PDF);return;}
        if(!session||!COOKIE.equals(x.getRequestHeaders().getFirst("Cookie"))){reply(x,403,null);return;}
        if(path.equals(ROOT+"/logout")){session=false;reply(x,200,null);return;}
        if(path.equals(ROOT+"/v2/catalog")){
            x.getResponseHeaders().add("Content-Type","application/json");reply(x,200,"{}".getBytes());return;
        }
        check(path.equals(ROOT+"/v2/file/book-1?version=v1")||path.equals(ROOT+"/pdf/book-1"),"exact path");
        check(("bytes=0-"+(PDF.length-1)).equals(x.getRequestHeaders().getFirst("Range")),"exact range");
        ranges.incrementAndGet();
        if(mode.equals("redirect")){x.getResponseHeaders().add("Location","/never");reply(x,302,null);return;}
        x.getResponseHeaders().add("Content-Type","application/pdf");
        x.getResponseHeaders().add("Content-Range","bytes 0-"+(PDF.length-1)+"/"+PDF.length);
        if(mode.equals("encoding"))x.getResponseHeaders().add("Content-Encoding","gzip");
        if(mode.equals("duplicate"))x.getResponseHeaders().add("Content-Range","bytes 0-"+(PDF.length-1)+"/"+PDF.length);
        if(mode.equals("mime"))x.getResponseHeaders().add("Content-Type","text/html");
        reply(x,206,PDF);
    }
    static SSLContext context(Path store)throws Exception{
        KeyStore ks=KeyStore.getInstance("PKCS12");char[] password="synthetic-only".toCharArray();
        try(InputStream in=Files.newInputStream(store)){ks.load(in,password);}
        KeyManagerFactory km=KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());km.init(ks,password);
        TrustManagerFactory tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());tm.init(ks);
        SSLContext ctx=SSLContext.getInstance("TLS");ctx.init(km.getKeyManagers(),tm.getTrustManagers(),null);return ctx;
    }
    interface Checked{void run()throws Exception;}
    static void rejected(Checked c)throws Exception{try{c.run();throw new AssertionError("accepted hostile "+mode);}catch(IOException expected){}}
    public static void main(String[] args)throws Exception{
        SSLContext ctx=context(Paths.get(args[0]));
        HttpsServer tls=HttpsServer.create(new InetSocketAddress("127.0.0.1",0),0);
        tls.setHttpsConfigurator(new HttpsConfigurator(ctx));tls.createContext("/",x->{try{serve(x);}catch(Throwable e){handlerFailure=e;x.close();}});tls.start();
        Path file=Files.createTempFile("bh-tls-synthetic",".pdf");
        try{
            OriginalDriveClient.ConnectionOpener opener=url->{
                check(url.toString().startsWith(OriginalDriveClient.ORIGIN+ROOT),"unexpected outbound URL");
                HttpsURLConnection c=(HttpsURLConnection)new URL("https://localhost:"+tls.getAddress().getPort()+url.getFile()).openConnection();
                c.setSSLSocketFactory(ctx.getSocketFactory());return c;
            };
            OriginalDriveClient.setScopedConnection(opener);OriginalDriveClient client=new OriginalDriveClient();
            client.login("fixture-password".toCharArray());check(Arrays.equals(client.catalogV2("",""),"{}".getBytes()),"catalog");
            client.downloadV2("book-1","pdf","v1",PDF.length,file.toFile(),()->false);check(Arrays.equals(Files.readAllBytes(file),PDF),"exact download");
            check(Arrays.equals(client.pdfRange("book-1",0,PDF.length,PDF.length).bytes,PDF),"exact PDF range");
            int tested=0;
            for(String hostile:new String[]{"encoding","duplicate","mime","redirect"}){
                mode=hostile;int before=ranges.get();
                rejected(()->client.downloadV2("book-1","pdf","v1",PDF.length,file.toFile(),()->false));
                check(!Files.exists(file),"partial file retained");
                rejected(()->client.pdfRange("book-1",0,PDF.length,PDF.length));
                check(ranges.get()>before,"native request missing");tested+=2;
            }
            check(redirects.get()==0,"redirect followed");mode="ok";client.logout();check(!client.hasSession()&&!session,"logout");
            int before=requests.get();rejected(()->client.catalogV2("",""));check(requests.get()==before,"stale network admission");
            OriginalDriveClient.setScopedConnection(url->new URL("https://localhost:"+tls.getAddress().getPort()+url.getFile()).openConnection());
            rejected(()->new OriginalDriveClient().login("fixture-password".toCharArray()));
            check(handlerFailure==null,"TLS fixture handler failed: "+handlerFailure);System.out.println("PASS native JVM real TLS: login/catalog/exact ranges, "+tested+" hostile response denials, no followed redirect, logout, untrusted certificate rejection");
        }finally{OriginalDriveClient.setScopedConnection(null);tls.stop(0);Files.deleteIfExists(file);}
    }
}

