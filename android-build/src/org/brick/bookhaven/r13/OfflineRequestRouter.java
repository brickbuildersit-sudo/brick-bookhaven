package org.brick.bookhaven.r13;

import android.content.res.AssetFileDescriptor;
import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.MimeTypeMap;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.function.IntSupplier;
import java.util.function.BooleanSupplier;

/** Owns offline asset responses and constrained Drive capabilities.
 * No Activity or WebView lifecycle; token maps remain owned by download bridge. */
final class OfflineRequestRouter {
    private final AssetManager assets;
    private final String ORIGIN;
    OfflineRequestRouter(AssetManager assets,String origin){this.assets=assets;this.ORIGIN=origin;}

    WebResourceResponse respond(WebResourceRequest req) {
        Uri uri=req.getUrl();
        if (uri==null || !WebAssetPolicy.isLocal(uri.getScheme(),uri.getHost(),uri.getUserInfo(),uri.getPort())) return error(403,"Forbidden");
        if (!"GET".equalsIgnoreCase(req.getMethod())) return error(405,"Method Not Allowed");
        String path = uri.getPath();
        if (path == null || path.equals("/") || path.equals("/prototype/")) path = "/prototype/index.html";
        // The native bridge is available only to bundled WebView navigation. Reject traversal.
        if (!WebAssetPolicy.isSafePath(path)) return error(403,"Forbidden");
        if(!WebAssetPolicy.exactNativeCapabilityUri(path,uri.getEncodedPath(),uri.getEncodedQuery(),uri.getEncodedFragment()))return error(404,"Not Found");
        if(path.startsWith("/__native_drive_range/")||path.startsWith("/__native_drive/"))return error(404,"Not Found");
        String rel = path.substring(1);
        if (!WebAssetPolicy.isBundledAsset(rel)) return error(404,"Not Found");
        return bundledResponse(req,rel);
    }

    private WebResourceResponse bundledResponse(WebResourceRequest req,String rel){
        String mime=mime(rel);
        Map<String,String> headers=new HashMap<>();
        headers.put("X-Content-Type-Options","nosniff");
        headers.put("Cache-Control","no-store");
        headers.put("Access-Control-Allow-Origin",ORIGIN);
        headers.put("Content-Security-Policy","default-src 'self' data: blob:; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob:; connect-src 'self'; worker-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'");
        try {
            String range = requestedRange(req);
            if(range!=null && range.matches("bytes=[0-9]*-[0-9]*"))
                return bundledRange(rel,range,mime,headers);
            return new WebResourceResponse(mime,text(mime)?"UTF-8":null,200,"OK",headers,assets.open(rel));
        } catch(Exception miss) {
            return error(404,"Not Found");
        }
    }

    private static String requestedRange(WebResourceRequest req){
        String range=null;
        for(Map.Entry<String,String> e:req.getRequestHeaders().entrySet())
            if("range".equalsIgnoreCase(e.getKey()))range=e.getValue();
        return range;
    }

    private WebResourceResponse bundledRange(String rel,String range,String mime,Map<String,String> headers)throws IOException{
        long size;
        try(AssetFileDescriptor afd=assets.openFd(rel)) {
            size=afd.getLength();
        } catch(IOException compressed) {
            try(InputStream all=assets.open(rel)) {
                byte[] data=readAll(all,64*1024*1024);
                return rangeResponse(new ByteArrayInputStream(data),range,data.length,mime,headers);
            }
        }
        return rangeResponse(assets.open(rel),range,size,mime,headers);
    }

    private WebResourceResponse rangeResponse(InputStream in,String range,long size,String mime,Map<String,String> headers) throws IOException {
        long[] bounds=WebAssetPolicy.range(range,size);
        if(bounds==null){in.close();return error(416,"Range Not Satisfiable");}
        long start=bounds[0],end=bounds[1];
        long left=start; while(left>0) {long n=in.skip(left);if(n<=0){if(in.read()<0)break;n=1;}left-=n;}
        final long bytes=end-start+1;
        InputStream bounded=new FilterInputStream(in) {
            long remaining=bytes;
            @Override public int read() throws IOException {if(remaining<=0)return -1;int n=super.read();if(n>=0)remaining--;return n;}
            @Override public int read(byte[] b,int off,int len)throws IOException {if(remaining<=0)return -1;int n=super.read(b,off,(int)Math.min(remaining,len));if(n>0)remaining-=n;return n;}
        };
        headers.put("Content-Range","bytes "+start+"-"+end+"/"+size);headers.put("Content-Length",Long.toString(bytes));headers.put("Accept-Ranges","bytes");
        return new WebResourceResponse(mime,null,206,"Partial Content",headers,bounded);
    }

    private static byte[] readAll(InputStream stream,int max)throws IOException {
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        byte[] b=new byte[8192];
        for(int n;(n=stream.read(b))!=-1;) {if(out.size()+n>max)throw new IOException("asset too large");out.write(b,0,n);}
        return out.toByteArray();
    }

    private static boolean text(String mime){return mime.startsWith("text/")||mime.equals("application/javascript")||mime.equals("application/json")||mime.equals("image/svg+xml");}
    private static final Map<String,String> EXPLICIT_MIME=explicitMimeTypes();
    private static Map<String,String> explicitMimeTypes(){
        Map<String,String> types=new HashMap<>();
        types.put("mjs","application/javascript");
        types.put("js","application/javascript");
        types.put("json","application/json");
        types.put("wasm","application/wasm");
        types.put("bcmap","application/octet-stream");
        types.put("pfb","application/octet-stream");
        types.put("icc","application/octet-stream");
        types.put("ttf","font/ttf");
        types.put("woff","font/woff");
        types.put("woff2","font/woff2");
        types.put("webp","image/webp");
        types.put("svg","image/svg+xml");
        types.put("epub","application/epub+zip");
        types.put("cbz","application/vnd.comicbook+zip");
        types.put("cbr","application/vnd.comicbook-rar");
        types.put("mp4","video/mp4");
        types.put("webm","video/webm");
        types.put("ogg","audio/ogg");
        return java.util.Collections.unmodifiableMap(types);
    }
    private static String mime(String file) {
        String ext=MimeTypeMap.getFileExtensionFromUrl(file).toLowerCase(Locale.ROOT);
        String explicit=EXPLICIT_MIME.get(ext);
        if(explicit!=null)return explicit;
        String mime=MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
        return mime==null?"application/octet-stream":mime;
    }
    private static WebResourceResponse error(int code,String reason){
        return new WebResourceResponse("text/plain","UTF-8",code,reason,new HashMap<>(),new ByteArrayInputStream(reason.getBytes(StandardCharsets.UTF_8)));
    }

}
