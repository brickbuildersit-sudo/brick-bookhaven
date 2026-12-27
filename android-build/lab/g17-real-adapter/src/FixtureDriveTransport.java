package org.brick.bookhaven.r13;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.*;

/** Offline synthetic server transport. Entirely local bytes, real client cookie/range checks. */
final class FixtureDriveTransport {
    static final String KEY="G12-synthetic-only",FOLDER="fixture-folder",CURSOR="fixture-next",VERSION="fixture-v1";
    static final String GOOD="fixture-good-cbz",BAD="fixture-bad-cbz",SLOW="fixture-slow-cbz";
    static final String TITLE="G12 Comic sintetico",BAD_TITLE="G12 Rango invalido",SLOW_TITLE="G12 Cancelacion";
    private final byte[] comic;
    private String cookie;
    FixtureDriveTransport(byte[] bytes){if(bytes==null||bytes.length<4||bytes.length>2*1024*1024)throw new IllegalArgumentException("fixture size");comic=bytes.clone();}
    OriginalDriveClient client(){return new OriginalDriveClient(this::request,this::range);}
    static boolean bookId(String id){return GOOD.equals(id)||BAD.equals(id)||SLOW.equals(id);}
    private static Map<String,List<String>> headers(String... items){
        Map<String,List<String>> h=new HashMap<>();for(int i=0;i<items.length;i+=2)h.put(items[i],Collections.singletonList(items[i+1]));return h;
    }
    private static OriginalDriveClient.Response response(int status,Map<String,List<String>> headers,InputStream in){
        return new OriginalDriveClient.Response(status,headers,in,()->{});
    }
    private static OriginalDriveClient.Response forbidden(){return response(403,Collections.emptyMap(),null);}
    synchronized OriginalDriveClient.Response request(String method,String path,String supplied,byte[] body)throws IOException{
        if(!OriginalDriveClient.allowed(method,path))return forbidden();
        if("POST".equals(method)&&"/__bookhaven/login".equals(path)){
            cookie=null;
            if(supplied!=null||body==null||!java.security.MessageDigest.isEqual(body,("password="+KEY).getBytes(StandardCharsets.UTF_8)))return forbidden();
            cookie="__Host-bookhaven=fixture-"+UUID.randomUUID();
            return response(303,headers("Location","/","Set-Cookie",cookie+"; Path=/; Secure; HttpOnly; SameSite=Strict"),null);
        }
        if(cookie==null||!cookie.equals(supplied))return forbidden();
        if("POST".equals(method)&&"/__bookhaven/logout".equals(path)){cookie=null;return response(200,Collections.emptyMap(),null);}
        if(!"GET".equals(method))return forbidden();
        String root="/__bookhaven/v2/catalog";
        String data;
        if(root.equals(path))data="{\"folders\":[{\"id\":\""+FOLDER+"\",\"title\":\"G12 Coleccion sintetica\"}],\"books\":[],\"nextCursor\":\""+CURSOR+"\"}";
        else if((root+"?cursor="+CURSOR).equals(path))data="{\"folders\":[],\"books\":[],\"nextCursor\":null}";
        else if((root+"?folder="+FOLDER).equals(path))data="{\"folders\":[],\"books\":["+book(GOOD,TITLE)+","+book(BAD,BAD_TITLE)+","+book(SLOW,SLOW_TITLE)+"],\"nextCursor\":null}";
        else return forbidden();
        return response(200,headers("Content-Type","application/json"),new ByteArrayInputStream(data.getBytes(StandardCharsets.UTF_8)));
    }
    private String book(String id,String title){
        return "{\"id\":\""+id+"\",\"title\":\""+title+"\",\"format\":\"cbz\",\"modifiedTime\":\""+VERSION+"\",\"size\":"+comic.length+",\"theme\":\"Sintetico\",\"importable\":true}";
    }
    synchronized OriginalDriveClient.Response range(String path,String supplied,String range)throws IOException{
        if(cookie==null||!cookie.equals(supplied)||!OriginalDriveClient.allowed("GET",path))return forbidden();
        String prefix="/__bookhaven/v2/file/",suffix="?version="+VERSION;
        if(!path.startsWith(prefix)||!path.endsWith(suffix))return forbidden();
        String id=path.substring(prefix.length(),path.length()-suffix.length());
        if(!bookId(id))return forbidden();
        Matcher m=Pattern.compile("bytes=([0-9]{1,8})-([0-9]{1,8})").matcher(range==null?"":range);
        if(!m.matches())return response(416,Collections.emptyMap(),null);
        int start=Integer.parseInt(m.group(1)),end=Integer.parseInt(m.group(2));
        if(start<0||end<start||end>=comic.length||end-start+1>OriginalDriveClient.MAX_RANGE)return response(416,Collections.emptyMap(),null);
        String content="bytes "+start+"-"+end+"/"+comic.length;
        if(BAD.equals(id))content="bytes "+start+"-"+end+"/"+(comic.length+1); // explicit invalid-range fixture
        InputStream source=new ByteArrayInputStream(comic,start,end-start+1);
        if(SLOW.equals(id))source=new FilterInputStream(source){
            @Override public int read(byte[] b,int off,int len)throws IOException{
                try{Thread.sleep(50);}catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException("FIXTURE_INTERRUPTED");}
                return super.read(b,off,Math.min(len,1024));
            }
        };
        return response(206,headers("Content-Type","application/vnd.comicbook+zip","Content-Range",content,"Content-Length",Integer.toString(end-start+1),"Content-Encoding","identity"),source);
    }
}
