package org.brick.bookhaven.r13;
import android.content.Context;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.net.ssl.*;
import java.security.cert.Certificate;
import org.json.*;

/** No sockets. Only literal synthetic credentials and exact bundled test APK. */
final class FixtureUpdateTransport {
    static final String KEY="G12-fixture-only",COOKIE="__Host-bookhaven=g12-fixture";
    static final String TOKEN="fixture."+new String(new char[43]).replace('\0','a');
    enum Mode{GOOD,BAD_HASH,BAD_METADATA,STALE,AUTH_DENIED,SLOW}
    static volatile Mode mode=Mode.GOOD;
    private static Context context;
    static void init(Context c){context=c.getApplicationContext();}
    static OriginalDriveClient.Response request(String method,String path,String cookie,byte[] body)throws IOException{
        if(!"POST".equals(method))throw new IOException("Fixture method");
        Map<String,List<String>> h=new HashMap<>();
        if("/__bookhaven/login".equals(path)&&cookie==null&&Arrays.equals(body,("password="+KEY).getBytes(StandardCharsets.UTF_8))){
            h.put("Location",Collections.singletonList("/"));h.put("Set-Cookie",Collections.singletonList(COOKIE+"; Path=/; Secure; HttpOnly; SameSite=Strict"));
            return new OriginalDriveClient.Response(303,h,null,()->{});
        }
        if("/__bookhaven/updates/v1/enroll".equals(path)&&COOKIE.equals(cookie)){
            h.put("Content-Type",Collections.singletonList("application/json"));
            return new OriginalDriveClient.Response(200,h,new ByteArrayInputStream(("{\"token\":\""+TOKEN+"\"}").getBytes(StandardCharsets.UTF_8)),()->{});
        }
        return new OriginalDriveClient.Response(403,h,null,()->{});
    }
    static OriginalDriveClient.Response range(String path,String cookie,String range)throws IOException{throw new IOException("No fixture Drive range");}
    private static byte[] asset(String name)throws IOException{
        if(context==null||!("update/release.json".equals(name)||"update/fixture-b.apk".equals(name)))throw new IOException("Fixture path");
        try(InputStream in=context.getAssets().open(name);ByteArrayOutputStream out=new ByteArrayOutputStream()){
            OriginalDriveClient.copyBounded(in,out,name.endsWith(".json")?8192:1048576);return out.toByteArray();
        }
    }
    static HttpsURLConnection open(String method,String path,String token)throws IOException{
        if(!"GET".equals(method)||!TOKEN.equals(token))throw new PrivateUpdateClient.AuthRequired();
        int status=mode==Mode.AUTH_DENIED?403:200;byte[] bytes;String mime;
        if(path.equals(PrivateUpdateClient.ROOT+"/latest")){
            mime="application/json";
            try{
                JSONObject release=new JSONObject(new String(asset("update/release.json"),StandardCharsets.UTF_8));
                if(mode==Mode.BAD_HASH)release.put("sha256",new String(new char[64]).replace('\0','0'));
                if(mode==Mode.BAD_METADATA)release.put("packageName","synthetic.invalid");
                if(mode==Mode.STALE){release.put("versionCode",7001);release.put("downloadPath",PrivateUpdateClient.ROOT+"/apk/7001");}
                bytes=release.toString().getBytes(StandardCharsets.UTF_8);
            }catch(JSONException e){throw new IOException(e);}
        }else if(path.equals(PrivateUpdateClient.ROOT+"/apk/7002")){mime="application/vnd.android.package-archive";bytes=asset("update/fixture-b.apk");}
        else throw new IOException("Unrecognized fixture path");
        return new MemoryConnection(new URL("https://fixture.invalid"+path),status,mime,bytes,mode==Mode.SLOW);
    }
    private static final class MemoryConnection extends HttpsURLConnection{
        final int status;final String mime;final byte[] bytes;final boolean slow;
        MemoryConnection(URL url,int status,String mime,byte[] bytes,boolean slow){super(url);this.status=status;this.mime=mime;this.bytes=bytes;this.slow=slow;}
        @Override public int getResponseCode(){return status;}
        @Override public String getContentType(){return mime;}
        @Override public String getContentEncoding(){return "identity";}
        @Override public long getContentLengthLong(){return bytes.length;}
        @Override public InputStream getInputStream(){return new ByteArrayInputStream(bytes){
            @Override public synchronized int read(byte[] out,int off,int len){
                if(slow)try{Thread.sleep(70);}catch(InterruptedException e){Thread.currentThread().interrupt();return -1;}
                return super.read(out,off,slow?Math.min(len,128):len);
            }
        };}
        @Override public void connect(){}
        @Override public void disconnect(){}
        @Override public boolean usingProxy(){return false;}
        @Override public String getCipherSuite(){return "SYNTHETIC_NO_TLS_SOCKET";}
        @Override public Certificate[] getLocalCertificates(){return null;}
        @Override public Certificate[] getServerCertificates(){return null;}
    }
}
