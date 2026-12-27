package lab.bookhaven.logical;

import java.io.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicLong;
import org.json.*;
import static lab.bookhaven.logical.LogicalRepository.*;

/** In-process synthetic provider: real range/cookie checks, no network socket. */
final class NativeDriveFixture {
    static final String GOOD="fixture-new-txt", BAD="fixture-range-invalid", SLOW="fixture-cancel", VERSION="fixture-v1";
    private static final String ROOT="/__bookhaven", KEY="synthetic-native-drive-only", PARENT="fixture-parent", CHILD="fixture-child";
    private static final long TTL=30_000_000_000L;
    private final byte[] source; private final Path root; private final String hash;
    private final OriginalDriveClient client; private String cookie;
    private final AtomicLong epoch=new AtomicLong(); private volatile boolean connected;private boolean catalogAdmitted;
    private volatile long admittedEpoch=-1; private volatile Grant grant; private final java.util.concurrent.ExecutorService downloads=java.util.concurrent.Executors.newSingleThreadExecutor(); private volatile java.util.concurrent.Future<JSONObject> job; private UUID requested;
    static final class Grant {
        final String token; final long epoch,revision,issued; final byte[] bytes;
        volatile boolean complete;
        Grant(long epoch,long revision,byte[] bytes){this.token=UUID.randomUUID().toString().replace("-","");this.epoch=epoch;this.revision=revision;this.bytes=bytes;issued=System.nanoTime();}
    }
    NativeDriveFixture(Path root,byte[] source)throws IOException {
        require(source!=null&&source.length>0&&source.length<=128*1024,"Fixture size");this.root=root;this.source=source.clone();hash=sha(source);
        client=new OriginalDriveClient(this::request,this::range);
    }
    static void require(boolean check,String message)throws IOException{if(!check)throw new IOException(message);}
    private static String sha(byte[] raw)throws IOException{try{byte[] digest=MessageDigest.getInstance("SHA-256").digest(raw);StringBuilder out=new StringBuilder();for(byte b:digest)out.append(String.format(Locale.ROOT,"%02x",b&255));return out.toString();}catch(NoSuchAlgorithmException e){throw new IOException(e);}}
    private static OriginalDriveClient.Response response(int status,InputStream stream,String... pairs){
        Map<String,List<String>> headers=new HashMap<>();for(int i=0;i<pairs.length;i+=2)headers.put(pairs[i],Collections.singletonList(pairs[i+1]));return new OriginalDriveClient.Response(status,headers,stream,()->{});
    }
    private static OriginalDriveClient.Response denied(){return response(403,null);}
    private OriginalDriveClient.Response request(String method,String path,String supplied,byte[] body)throws IOException {
        if(!OriginalDriveClient.allowed(method,path))return denied();
        if("POST".equals(method)&&path.equals(ROOT+"/login")){
            if(supplied!=null||!Arrays.equals(body,("password="+KEY).getBytes(StandardCharsets.UTF_8)))return denied();
            cookie="__Host-bookhaven=fixture-"+UUID.randomUUID();return response(303,null,"Location","/","Set-Cookie",cookie+"; Path=/; Secure; HttpOnly; SameSite=Strict");
        }
        if(cookie==null||!cookie.equals(supplied))return denied();
        if("POST".equals(method)&&path.equals(ROOT+"/logout")){cookie=null;return response(200,null);}
        if(!"GET".equals(method))return denied();
        String base=ROOT+"/v2/catalog", data;
        if(path.equals(base))data="{\"folders\":[{\"id\":\""+PARENT+"\",\"title\":\"Archivo QA\"}],\"books\":[],\"nextCursor\":\"fixture-next\"}";
        else if(path.equals(base+"?cursor=fixture-next"))data="{\"folders\":[],\"books\":[],\"nextCursor\":null}";
        else if(path.equals(base+"?folder="+PARENT))data="{\"folders\":[{\"id\":\""+CHILD+"\",\"title\":\"Lecturas QA\"}],\"books\":[],\"nextCursor\":null}";
        else if(path.equals(base+"?folder="+CHILD))data="{\"folders\":[],\"books\":["+book(GOOD,"TXT Drive QA")+","+book(BAD,"Rango invalido QA")+","+book(SLOW,"Cancelar QA")+"],\"nextCursor\":null}";
        else return denied();
        return response(200,new ByteArrayInputStream(data.getBytes(StandardCharsets.UTF_8)),"Content-Type","application/json");
    }
    private String book(String id,String title){return "{\"id\":\""+id+"\",\"title\":\""+title+"\",\"format\":\"txt\",\"modifiedTime\":\""+VERSION+"\",\"size\":"+source.length+",\"importable\":true}";}
    private OriginalDriveClient.Response range(String path,String supplied,String range)throws IOException {
        if(cookie==null||!cookie.equals(supplied))return denied();
        String prefix=ROOT+"/v2/file/",suffix="?version="+VERSION;require(path.startsWith(prefix)&&path.endsWith(suffix),"Fixture route");
        String id=path.substring(prefix.length(),path.length()-suffix.length());require(Arrays.asList(GOOD,BAD,SLOW).contains(id),"Fixture id");
        require(("bytes=0-"+(source.length-1)).equals(range),"Fixture range");
        InputStream stream=new ByteArrayInputStream(source);
        if(SLOW.equals(id))stream=new FilterInputStream(stream){@Override public int read(byte[] b,int off,int len)throws IOException{try{Thread.sleep(250);}catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException(e);}return super.read(b,off,Math.min(len,256));}};
        return response(206,stream,"Content-Type","text/plain","Content-Length",Integer.toString(source.length),"Content-Range","bytes 0-"+(source.length-1)+"/"+(source.length+(BAD.equals(id)?1:0)),"Content-Encoding","identity");
    }
    long connect()throws IOException{cancel();catalogAdmitted=false;client.login(KEY.toCharArray());connected=true;return epoch.get();}
    JSONObject page(String folder,String cursor)throws IOException,JSONException{
        require(connected,"Disconnected");JSONObject page=new JSONObject(new String(client.catalogV2(folder,cursor),StandardCharsets.UTF_8));if(CHILD.equals(folder)&&cursor.isEmpty())catalogAdmitted=true;return page.put("folder",folder).put("generation",epoch.get());
    }
    private byte[] downloadVerified(String id,String format,String version,long size,long generation)throws IOException{
        require(connected&&"txt".equals(format)&&VERSION.equals(version)&&size==source.length&&Arrays.asList(GOOD,BAD,SLOW).contains(id),"Source admission");
        Path temp=Files.createTempFile(root,"synthetic-drive-",".part");try{
            client.downloadV2(id,format,version,size,temp.toFile(),()->!connected||epoch.get()!=generation);
            require(Files.size(temp)==size,"Downloaded length");byte[] bytes=Files.readAllBytes(temp);
            require(sha(bytes).equals(hash)&&connected&&epoch.get()==generation,"Downloaded hash/session");return bytes;
        }finally{Files.deleteIfExists(temp);}
    }
    UUID start(String id,String format,String version,long size,long revision)throws IOException{
        require(connected&&catalogAdmitted&&job==null,"Drive selection not admitted or busy");cancel();long generation=epoch.get();requested=UUID.randomUUID();
        job=downloads.submit(()->{
            byte[] bytes=downloadVerified(id,format,version,size,generation);
            require(GOOD.equals(id)&&epoch.get()==generation,"Cancelled fixture cannot issue source");
            Grant fresh=new Grant(generation,revision,bytes);grant=fresh;
            return new JSONObject().put("status","READY").put("url","/__native_drive/"+fresh.token).put("generation",generation);
        });return requested;
    }
    JSONObject poll(UUID request)throws IOException,JSONException{
        require(job!=null&&request.equals(requested),"Unknown download");if(!job.isDone())return new JSONObject().put("status","PENDING");
        try{return job.get();}
        catch(Exception error){grant=null;throw new IOException("Drive transfer rejected",error);}
        finally{job=null;requested=null;}
    }
    private boolean current(Grant g){return connected&&g!=null&&epoch.get()==g.epoch&&System.nanoTime()-g.issued<TTL;}
    synchronized RangeResponse open(String method,String url,boolean main,String range,long revision)throws IOException{
        Grant g=grant;require(current(g)&&!main&&"GET".equals(method)&&range==null&&("https://appassets.androidplatform.net/__native_drive/"+g.token).equals(url)&&g.revision==revision&&admittedEpoch!=g.epoch,"Drive grant denied");
        require(!g.complete,"Replay");admittedEpoch=g.epoch;
        InputStream body=new FilterInputStream(new ByteArrayInputStream(g.bytes)){
            int remaining=g.bytes.length;
            private void check()throws IOException{require(current(g),"Drive grant revoked");}
            private void used(int n){if(n>0){remaining-=n;if(remaining==0)g.complete=true;}}
            @Override public int read()throws IOException{check();int value=super.read();used(value<0?0:1);return value;}
            @Override public int read(byte[] b,int o,int n)throws IOException{check();int value=super.read(b,o,n);used(value);return value;}
            @Override public long skip(long n)throws IOException{throw new IOException("Drive preview requires complete read");}
        };
        return new RangeResponse(new Ref(UUID.randomUUID(),hash,"txt",g.bytes.length),0,g.bytes.length,body);
    }
    synchronized byte[] take(long revision)throws IOException{
        Grant g=grant;require(current(g)&&g.complete&&g.revision==revision,"No verified Drive download");grant=null;return g.bytes.clone();
    }
    byte[] recover()throws IOException{long generation=connect();return downloadVerified(GOOD,"txt",VERSION,source.length,generation);}
    void cancel(){epoch.incrementAndGet();grant=null;java.util.concurrent.Future<JSONObject> active=job;if(active!=null)active.cancel(true);job=null;requested=null;}
    void disconnect(){connected=false;catalogAdmitted=false;cancel();client.logout();} void close(){connected=false;cancel();downloads.shutdownNow();}
    static void validateRecord(JSONObject record)throws IOException,JSONException{
        require(GOOD.equals(record.optString("driveId"))&&VERSION.equals(record.optString("driveVersion"))&&"txt".equals(record.optString("format"))&&"TXT Drive QA".equals(record.optString("title")),"Drive metadata");
        JSONArray path=record.optJSONArray("collectionPath");require(path!=null&&path.length()==2&&path.getJSONObject(0).length()==2&&path.getJSONObject(1).length()==2,"Drive path");
        require(PARENT.equals(path.getJSONObject(0).optString("id"))&&"Archivo QA".equals(path.getJSONObject(0).optString("title"))&&CHILD.equals(path.getJSONObject(1).optString("id"))&&"Lecturas QA".equals(path.getJSONObject(1).optString("title")),"Drive path");
    }
}
