package lab.bookhaven.logical;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Locale;
import org.json.*;

/** Reconstructable metadata-only cache. LAB permits only an independently
 * derived index witness for the exact immutable admitted synthetic archive. */
final class ComicIndexCache {
    static final String DIRECTORY=LargeComicProfile.DIRECTORY_DIGEST;
    private static final int MAX_BYTES=32768;
    private ComicIndexCache(){}
    static String fixed(JSONObject value)throws IOException,JSONException{
        if(value==null||value.length()!=3||!integer(value.opt("version"),1)||!DIRECTORY.equals(value.opt("directoryDigest")))throw new IOException("Comic index schema/source");
        Object raw=value.opt("dimensions");if(!(raw instanceof JSONArray))throw new IOException("Comic index dimensions");
        JSONArray dims=(JSONArray)raw;if(dims.length()!=LargeComicProfile.PAGES)throw new IOException("Comic index count");
        for(int i=0;i<dims.length();i++){
            Object pair=dims.get(i);if(!(pair instanceof JSONArray))throw new IOException("Comic index shape");
            JSONArray wh=(JSONArray)pair;if(wh.length()!=2||!integer(wh.get(0),LargeComicProfile.WIDTH)||!integer(wh.get(1),LargeComicProfile.HEIGHT))throw new IOException("Comic index dimensions witness");
        }
        JSONArray canonical=new JSONArray();for(int i=0;i<LargeComicProfile.PAGES;i++)canonical.put(new JSONArray().put(LargeComicProfile.WIDTH).put(LargeComicProfile.HEIGHT));
        return new JSONObject().put("version",1).put("directoryDigest",DIRECTORY).put("dimensions",canonical).toString();
    }
    private static boolean integer(Object v,int wanted){return v instanceof Number&&((Number)v).doubleValue()==wanted;}
    static String digest(String payload)throws IOException{
        byte[] bytes=payload.getBytes(StandardCharsets.UTF_8);if(bytes.length>MAX_BYTES)throw new IOException("Comic index byte bound");
        try{StringBuilder out=new StringBuilder();for(byte b:MessageDigest.getInstance("SHA-256").digest(bytes))out.append(String.format(Locale.ROOT,"%02x",b&255));return out.toString();}
        catch(java.security.NoSuchAlgorithmException impossible){throw new IOException(impossible);}
    }
    static JSONObject restore(String payload,String sha)throws IOException,JSONException{
        if(payload==null||payload.length()>MAX_BYTES||!digest(payload).equals(sha))throw new IOException("Comic index integrity");
        JSONObject value=new JSONObject(payload);if(!fixed(value).equals(payload))throw new IOException("Comic index canonical mismatch");return value;
    }
}
