package lab.bookhaven.logical;
import java.io.*;
import java.net.*;
import java.security.KeyStore;
import java.security.cert.CertificateFactory;
import javax.net.ssl.*;
/** Synthetic lab transport only. No caller-controlled endpoint, proxy or global CA. */
final class LoopbackDriveTransport {
    static final int PORT=18443;
    private final SSLSocketFactory sockets;
    LoopbackDriveTransport(byte[] certificate)throws IOException{
        try{
            KeyStore store=KeyStore.getInstance(KeyStore.getDefaultType());store.load(null,null);
            store.setCertificateEntry("lab",CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(certificate)));
            TrustManagerFactory tm=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());tm.init(store);
            SSLContext ssl=SSLContext.getInstance("TLS");ssl.init(null,tm.getTrustManagers(),null);sockets=ssl.getSocketFactory();
        }catch(Exception failure){throw new IOException("Synthetic CA unavailable",failure);}
    }
    HttpsURLConnection open(URL original)throws IOException{
        if(!"https".equals(original.getProtocol())||!OriginalDriveClient.ORIGIN.equals("https://"+original.getAuthority())||original.getRef()!=null||original.getUserInfo()!=null||!original.getPath().startsWith("/__bookhaven/"))throw new IOException("Loopback route denied");
        HttpsURLConnection c=(HttpsURLConnection)new URL("https://127.0.0.1:"+PORT+original.getFile()).openConnection(Proxy.NO_PROXY);
        c.setSSLSocketFactory(sockets);return c; // standard hostname verification, IP SAN required
    }
    OriginalDriveClient.Response request(String method,String path,String cookie,byte[] body,String range)throws IOException{
        if(!OriginalDriveClient.allowed(method,path))throw new IOException("Loopback route denied");
        OriginalDriveClient.setScopedConnection(this::open);
        try{return OriginalDriveClient.https(method,path,cookie,body,range);}
        finally{OriginalDriveClient.setScopedConnection(null);}
    }
    OriginalDriveClient client(){return new OriginalDriveClient((m,p,c,b)->request(m,p,c,b,null),(p,c,r)->request("GET",p,c,null,r));}
}
