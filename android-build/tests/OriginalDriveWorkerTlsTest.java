package org.brick.bookhaven.r13;

import javax.net.ssl.*;
import java.io.*;
import java.net.*;
import java.nio.file.*;
import java.security.*;
import java.security.cert.CertificateFactory;
import java.util.Arrays;
import java.util.regex.*;

/** Actual client connected to the repository Worker router via a loopback TLS socket. */
public final class OriginalDriveWorkerTlsTest {
    static final byte[] BOOK={'P','K',3,4,'s','y','n','t','h','e','t','i','c','-','C','B','Z'};
    static void check(boolean value,String message){if(!value)throw new AssertionError(message);}
    static SSLContext trust(Path cert)throws Exception{
        KeyStore keys=KeyStore.getInstance(KeyStore.getDefaultType());keys.load(null,null);
        try(InputStream in=Files.newInputStream(cert)){keys.setCertificateEntry("synthetic",CertificateFactory.getInstance("X.509").generateCertificate(in));}
        TrustManagerFactory tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());tm.init(keys);
        SSLContext ssl=SSLContext.getInstance("TLS");ssl.init(null,tm.getTrustManagers(),null);return ssl;
    }
    // Fixture has exactly one book; capture opaque handle and version from the actual catalog.
    // This is deliberately not the app's general JSON parser nor Android org.json.
    static String[] catalog(OriginalDriveClient client)throws Exception{
        String raw=new String(client.catalogV2("",""),java.nio.charset.StandardCharsets.UTF_8);
        Matcher m=Pattern.compile("\\\"id\\\":\\\"([A-Za-z0-9_-]+)\\\",\\\"title\\\":\\\"A\\.cbz\\\"").matcher(raw);
        check(m.find(),"actual scoped catalog row");String id=m.group(1);
        Matcher v=Pattern.compile("\\\"modifiedTime\\\":\\\"([A-Za-z0-9_.:-]+)\\\"").matcher(raw);
        check(v.find()&&!raw.contains("B.cbz")&&!raw.contains("AComic"),"catalog privacy");return new String[]{id,v.group(1)};
    }
    interface Checked{void run()throws Exception;}
    static void denied(Checked c)throws Exception{try{c.run();throw new AssertionError("unexpected authorization");}catch(IOException expected){}}
    static void login(OriginalDriveClient client,String mode)throws IOException{client.login(("fixture-password-"+mode).toCharArray());}
    public static void main(String[] args)throws Exception{
        int port=Integer.parseInt(args[0]);check(port>0&&port<=65535,"local port");SSLContext context=trust(Paths.get(args[1]));
        Path target=Files.createTempFile("bh-worker-tls",".cbz");
        OriginalDriveClient.setScopedConnection(url->{
            check(url.toString().startsWith(OriginalDriveClient.ORIGIN+"/__bookhaven/"),"outbound confinement");
            HttpsURLConnection c=(HttpsURLConnection)new URL("https://localhost:"+port+url.getFile()).openConnection(Proxy.NO_PROXY);
            c.setSSLSocketFactory(context.getSocketFactory());return c;
        });
        try{
            OriginalDriveClient client=new OriginalDriveClient();login(client,"ok");String[] row=catalog(client);
            client.downloadV2(row[0],"cbz",row[1],BOOK.length,target.toFile(),()->false);
            check(Arrays.equals(BOOK,Files.readAllBytes(target)),"byte-exact actual Worker download");
            denied(()->client.downloadV2(args[2],"cbz",args[3],BOOK.length,target.toFile(),()->false));
            check(!Files.exists(target)&&!client.hasSession(),"cross-role rejection clears session and partial file");
            for(String mode:new String[]{"encoding","redirect","range","length","short","mime"}){
                login(client,mode);String[] selected=catalog(client);
                denied(()->client.downloadV2(selected[0],"cbz",selected[1],BOOK.length,target.toFile(),()->false));
                check(!Files.exists(target),"hostile response left partial file");client.logout();
            }
            login(client,"ok");String[] selected=catalog(client);client.logout();check(!client.hasSession(),"local logout");
            denied(()->client.downloadV2(selected[0],"cbz",selected[1],BOOK.length,target.toFile(),()->false));
            check(!Files.exists(target),"logout left partial file");
            System.out.println("PASS actual native Java TLS -> repository Worker: exact catalog/media, cross-role denial, six hostile provider failures, logout");
        } finally {OriginalDriveClient.setScopedConnection(null);Files.deleteIfExists(target);}
    }
}
