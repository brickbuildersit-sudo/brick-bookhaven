package org.brick.bookhaven.r13;

/** Pure native WebView boundary policy, with no Android lifecycle or I/O. */
final class WebAssetPolicy {
    private WebAssetPolicy() {}
    static boolean isLocal(String scheme,String host,String userInfo,int port){
        return "https".equals(scheme)&&"appassets.androidplatform.net".equals(host)&&userInfo==null&&(port==-1||port==443);
    }
    static boolean isPageRoute(String path){
        return path==null||path.equals("/")||path.equals("/prototype/")||path.equals("/prototype/index.html");
    }
    static boolean isSafePath(String path){
        return path!=null&&path.startsWith("/")&&!path.contains("\\")&&!path.contains("..")&&path.indexOf(0)<0;
    }
    /** Only opaque native capability routes require an exact canonical URI.
     * Bundled assets may retain their existing encoded-path handling. */
    static boolean exactNativeCapabilityUri(String path,String encodedPath,String query,String fragment){
        if(path==null||(!path.startsWith("/__native_drive/")&&!path.startsWith("/__native_drive_range/")))return true;
        return path.equals(encodedPath)&&query==null&&fragment==null;
    }
    static boolean isBundledAsset(String rel){
        return rel.startsWith("prototype/")||rel.startsWith("assets/")||rel.startsWith("motion-assets/")||rel.startsWith("flow-assets/")||rel.startsWith("flow-animations/");
    }
    // Null on invalid or unsatisfiable range; callers close streams before returning 416.
    static long[] range(String header,long size){
        if(size<=0||header==null||!header.matches("bytes=[0-9]{0,19}-[0-9]{0,19}"))return null;
        try{
            String[] r=header.substring(6).split("-",-1);
            if(r[0].isEmpty()&&r[1].isEmpty())return null;
            long start=r[0].isEmpty()?Math.max(0,size-Long.parseLong(r[1])):Long.parseLong(r[0]);
            long end=r[1].isEmpty()||r[0].isEmpty()?size-1:Math.min(size-1,Long.parseLong(r[1]));
            return start<0||end<start||start>=size?null:new long[]{start,end};
        }catch(NumberFormatException invalid){return null;}
    }
}
