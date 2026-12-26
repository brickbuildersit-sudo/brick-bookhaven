package org.brick.bookhaven.r13;

import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.os.Build;

/** Fixed origin, no redirects, no arbitrary URLs or Drive file IDs. */
final class PrivateUpdateClient {
    static final String ROOT="/__bookhaven/updates/v1", PKG="org.brick.bookhaven";
    static final String CERT="40cc0c167ed2cad09fc87b4b1ee5b81edefc0704e2d6950fbf74daf96e84ca39";
    static final long CAP=256L*1024*1024;
    interface Progress {void bytes(long done,long total);}
    static class AuthRequired extends IOException {AuthRequired(){super("UPDATE_AUTH_REQUIRED");}}
    static final class Release {
        final int code,minSdk; final long bytes; final String name,hash,path; final JSONArray notes;
        Release(JSONObject m)throws Exception {
            code=m.getInt("versionCode");minSdk=m.getInt("minSdk");bytes=m.getLong("bytes");
            name=m.getString("versionName");hash=m.getString("sha256");path=m.getString("downloadPath");notes=m.getJSONArray("notes");
            validateRelease(m);
            validateNotes();
        }
        private void validateRelease(JSONObject m)throws Exception {
            if(!PKG.equals(m.getString("packageName"))||!CERT.equals(m.getString("certificateSha256"))||code<4960||minSdk<26||minSdk>100||bytes<=0||bytes>CAP||!name.matches("[0-9]+\\.[0-9]+\\.[0-9]+")||!hash.matches("[a-f0-9]{64}")||!(ROOT+"/apk/"+code).equals(path))throw new IOException("UPDATE_METADATA_INVALID");
        }
        private void validateNotes()throws Exception {
            if(notes.length()<1||notes.length()>12)throw new IOException("UPDATE_METADATA_INVALID");
            for(int i=0;i<notes.length();i++){
                Object n=notes.get(i);
                if(!(n instanceof String)||((String)n).trim().isEmpty()||((String)n).length()>280)throw new IOException("UPDATE_METADATA_INVALID");
            }
        }
        JSONObject display()throws JSONException{return new JSONObject().put("versionCode",code).put("versionName",name).put("bytes",bytes).put("notes",notes).put("minSdk",minSdk);}
    }
    static HttpsURLConnection connect(String method,String path,String token)throws IOException {
        if(!path.equals(ROOT+"/latest")&&!path.matches(ROOT+"/apk/[0-9]{4,10}"))throw new IOException("UPDATE_PATH");
        if(token==null||!token.matches("[A-Za-z0-9_-]{1,512}\\.[A-Za-z0-9_-]{43}"))throw new AuthRequired();
        HttpsURLConnection c=(HttpsURLConnection)new URL(OriginalDriveClient.ORIGIN+path).openConnection();
        c.setRequestMethod(method);c.setInstanceFollowRedirects(false);c.setUseCaches(false);c.setConnectTimeout(12000);c.setReadTimeout(30000);
        c.setRequestProperty("Authorization","Bearer "+token);c.setRequestProperty("Accept-Encoding","identity");
        c.setRequestProperty("Accept",path.endsWith("/latest")?"application/json":"application/vnd.android.package-archive");return c;
    }
    static void response(HttpsURLConnection c,String mime)throws IOException {
        int status=c.getResponseCode();if(status==401||status==403)throw new AuthRequired();
        String type=c.getContentType(),encoding=c.getContentEncoding();
        if(status!=200||type==null||!mime.equalsIgnoreCase(type.split(";",2)[0].trim())||(encoding!=null&&!"identity".equalsIgnoreCase(encoding)))throw new IOException("UPDATE_SERVER");
    }
    static Release latest(String token)throws Exception{
        HttpsURLConnection c=connect("GET",ROOT+"/latest",token);
        try{response(c,"application/json");try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){OriginalDriveClient.copyBounded(in,out,8192);return new Release(new JSONObject(out.toString("UTF-8")));}}finally{c.disconnect();}
    }
    static String hex(byte[] bytes){StringBuilder s=new StringBuilder();for(byte b:bytes)s.append(String.format(java.util.Locale.ROOT,"%02x",b&255));return s.toString();}
    static void download(String token,Release r,File file,Progress progress,java.util.function.BooleanSupplier cancelled)throws Exception{
        HttpsURLConnection c=connect("GET",r.path,token);boolean ok=false;
        try{
            response(c,"application/vnd.android.package-archive");
            if(c.getContentLengthLong()!=r.bytes)throw new IOException("UPDATE_LENGTH");
            MessageDigest digest=MessageDigest.getInstance("SHA-256");long count=0,last=0;
            try(InputStream in=c.getInputStream();FileOutputStream out=new FileOutputStream(file)){
                byte[] buf=new byte[65536];int n;
                while((n=in.read(buf))!=-1){if(cancelled.getAsBoolean())throw new IOException("UPDATE_CANCELLED");count+=n;if(count>r.bytes)throw new IOException("UPDATE_LENGTH");out.write(buf,0,n);digest.update(buf,0,n);if(count-last>=512*1024||count==r.bytes){progress.bytes(count,r.bytes);last=count;}}
                out.getFD().sync();
            }
            if(count!=r.bytes||!r.hash.equals(hex(digest.digest())))throw new IOException("UPDATE_INTEGRITY");
            ok=true;
        }finally{c.disconnect();if(!ok)file.delete();}
    }
    static void verifyArchive(PackageManager pm,File file,Release r,int installed)throws Exception{
        if(r.code<=installed||r.minSdk>Build.VERSION.SDK_INT)throw new IOException("UPDATE_INCOMPATIBLE");
        int flags=Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES;
        PackageInfo info=pm.getPackageArchiveInfo(file.getAbsolutePath(),flags);
        if(info==null||!PKG.equals(info.packageName)||(Build.VERSION.SDK_INT>=28?info.getLongVersionCode():info.versionCode)!=r.code||!r.name.equals(info.versionName))throw new IOException("UPDATE_PACKAGE");
        Signature[] sigs=Build.VERSION.SDK_INT>=28?(info.signingInfo==null?null:info.signingInfo.getApkContentsSigners()):info.signatures;
        if(sigs==null||sigs.length!=1||!CERT.equals(hex(MessageDigest.getInstance("SHA-256").digest(sigs[0].toByteArray()))))throw new IOException("UPDATE_SIGNATURE");
    }
}
