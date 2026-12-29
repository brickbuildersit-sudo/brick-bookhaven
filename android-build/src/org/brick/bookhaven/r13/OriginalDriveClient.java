package org.brick.bookhaven.r13;
import javax.net.ssl.HttpsURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.function.BooleanSupplier;

/** Original protected Bookhaven library only. No WebView session/cookie integration. */
public final class OriginalDriveClient {
    public static final String ORIGIN="https://brick-bookhaven.brick-ai-os.workers.dev";
    static final String ROOT="/__bookhaven";
    public static final int MAX_CATALOG=512*1024, MAX_PDF=64*1024*1024, MAX_PREVIEW=MAX_PDF, MAX_RANGE=4*1024*1024;
    static final String COOKIE="__Host-bookhaven";
    interface ConnectionOpener { java.net.URLConnection open(URL url)throws IOException; }
    private static final ThreadLocal<ConnectionOpener> scopedConnection=new ThreadLocal<>();
    static void setScopedConnection(ConnectionOpener opener){if(opener==null)scopedConnection.remove();else scopedConnection.set(opener);}
    interface RangeTransport { Response request(String path,String cookie,String range)throws IOException; }
    interface Transport { Response request(String method,String path,String cookie,byte[] body)throws IOException; }
    static final class Response implements Closeable {
        final int status;final Map<String,List<String>> headers;final InputStream in;final Runnable cleanup;
        Response(int status,Map<String,List<String>> headers,InputStream in,Runnable cleanup){this.status=status;this.headers=headers;this.in=in;this.cleanup=cleanup;}
        List<String> values(String name){List<String> result=new ArrayList<>();for(Map.Entry<String,List<String>> e:headers.entrySet())if(e.getKey()!=null&&e.getKey().equalsIgnoreCase(name))result.addAll(e.getValue());return result;}
        String header(String name){List<String> v=values(name);return v.isEmpty()?null:v.get(0);}
        public void close()throws IOException{try{if(in!=null)in.close();}finally{if(cleanup!=null)cleanup.run();}}
    }
    private final Transport transport;
    private final RangeTransport rangeTransport;
    private String cookie;
    public OriginalDriveClient(){this(OriginalDriveClient::https,(path,cookie,range)->https("GET",path,cookie,null,range));}
    OriginalDriveClient(Transport transport){this(transport,null);}
    OriginalDriveClient(Transport transport,RangeTransport rangeTransport){this.transport=transport;this.rangeTransport=rangeTransport;}
    static boolean validId(String id){return id!=null&&id.matches("[a-z0-9][a-z0-9-]{0,47}");}
    static boolean v2Id(String s){return s!=null&&s.matches("[A-Za-z0-9_-]{1,512}");}
    static boolean v2Cursor(String s){return s!=null&&s.matches("[A-Za-z0-9_-]{1,4096}");}
    static boolean v2Version(String s){return s!=null&&s.matches("[A-Za-z0-9_.:-]{1,80}");}
    static String mimeFor(String f){switch(f==null?"":f){case "pdf":return "application/pdf";case "epub":return "application/epub+zip";case "cbz":return "application/vnd.comicbook+zip";case "cbr":return "application/vnd.comicbook-rar";case "txt":return "text/plain";default:return null;}}
    static long capFor(String f){switch(f==null?"":f){case "pdf":return MAX_PDF;case "epub":return 25L*1024*1024;case "cbz":case "cbr":return 120L*1024*1024;case "txt":return 1000000;default:return 0;}}
    static String encode(String s)throws IOException{return URLEncoder.encode(s,"UTF-8");}
    static boolean allowed(String method,String path){
        return ("POST".equals(method)&&(path.equals(ROOT+"/login")||path.equals(ROOT+"/logout")||path.equals(ROOT+"/updates/v1/enroll"))) ||
            ("GET".equals(method)&&(path.equals(ROOT+"/catalog")||
                path.matches(ROOT+"/v2/catalog(?:\\?(?:folder=[A-Za-z0-9_-]{1,512}(?:&cursor=[A-Za-z0-9_-]{1,4096})?|cursor=[A-Za-z0-9_-]{1,4096}))?")||
                path.matches(ROOT+"/v2/file/[A-Za-z0-9_-]{1,512}\\?version=(?:[A-Za-z0-9_.-]|%3A|%2B){1,240}"))) ||
            (("GET".equals(method)||"HEAD".equals(method))&&path.startsWith(ROOT+"/pdf/")&&validId(path.substring((ROOT+"/pdf/").length())));
    }
    private static Response https(String method,String path,String cookie,byte[] body)throws IOException{
        return https(method,path,cookie,body,null);
    }
    private static Response https(String method,String path,String cookie,byte[] body,String range)throws IOException{
        if(!allowed(method,path))throw new IOException("REQUEST_NOT_ALLOWED");
        URL url=new URL(ORIGIN+path);ConnectionOpener opener=scopedConnection.get();
        HttpsURLConnection c=(HttpsURLConnection)(opener==null?url.openConnection():opener.open(url));
        try{
            c.setInstanceFollowRedirects(false);c.setUseCaches(false);c.setConnectTimeout(12000);c.setReadTimeout(20000);
            c.setRequestMethod(method);c.setRequestProperty("Accept-Encoding","identity");
            c.setRequestProperty("Origin",ORIGIN);
            if(range!=null)c.setRequestProperty("Range",range);
            c.setRequestProperty("Accept",path.contains("/pdf/")?"application/pdf":path.contains("/catalog")?"application/json":path.contains("/v2/file/")?"application/pdf, application/epub+zip, application/vnd.comicbook+zip, application/vnd.comicbook-rar, text/plain":"text/html");
            if(cookie!=null)c.setRequestProperty("Cookie",cookie);
            if("POST".equals(method)){
                c.setRequestProperty("Content-Type","application/x-www-form-urlencoded");
                c.setDoOutput(true);c.setFixedLengthStreamingMode(body==null?0:body.length);
                try(OutputStream out=c.getOutputStream()){if(body!=null)out.write(body);}
            }
            int status=c.getResponseCode();
            InputStream stream=status>=400?c.getErrorStream():status==303||"HEAD".equals(method)?null:c.getInputStream();
            return new Response(status,c.getHeaderFields(),stream,c::disconnect);
        }catch(IOException|RuntimeException e){c.disconnect();throw e;}
    }
    static String validCookie(List<String> values)throws IOException{
        String result=null;
        for(String raw:values){
            if(raw==null||!raw.startsWith(COOKIE+"="))continue;
            String[] parts=raw.split(";");
            String token=parts[0].substring(COOKIE.length()+1);
            if(!token.matches("[A-Za-z0-9._~-]{1,8192}")||result!=null)throw new IOException("AUTH_COOKIE_INVALID");
            Set<String> attrs=new HashSet<>();for(int i=1;i<parts.length;i++)attrs.add(parts[i].trim().toLowerCase(Locale.ROOT));
            if(!attrs.contains("path=/")||!attrs.contains("secure")||!attrs.contains("httponly")||!attrs.contains("samesite=strict")
                ||attrs.stream().anyMatch(a->a.startsWith("domain=")))throw new IOException("AUTH_COOKIE_INVALID");
            result=COOKIE+"="+token;
        }
        if(result==null)throw new IOException("AUTH_COOKIE_MISSING");
        return result;
    }
    public synchronized boolean hasSession(){return cookie!=null;}
    public synchronized void clear(){cookie=null;}
    public synchronized void login(char[] password)throws IOException{
        cookie=null;byte[] body=null;
        try{
            if(password==null||password.length<12||password.length>256)throw new IOException("INVALID_PASSWORD_LENGTH");
            body=("password="+URLEncoder.encode(new String(password),"UTF-8")).getBytes(StandardCharsets.UTF_8);
            if(body.length>4096)throw new IOException("INVALID_PASSWORD_LENGTH");
            try(Response r=transport.request("POST",ROOT+"/login",null,body)){
                if(r.status!=303||!"/".equals(r.header("Location")))throw new IOException(r.status==200?"AUTH_NOT_RELEASED_OR_DENIED":"AUTH_DENIED");
                cookie=validCookie(r.values("Set-Cookie"));
            }
        }finally{if(password!=null)Arrays.fill(password,'\0');if(body!=null)Arrays.fill(body,(byte)0);}
    }
    public synchronized String enrollUpdateToken()throws Exception{
        try(Response r=transport.request("POST",ROOT+"/updates/v1/enroll",requireSession(),new byte[0])){
            check(r,"application/json");ByteArrayOutputStream out=new ByteArrayOutputStream();copyBounded(r.in,out,8192);
            String token=new org.json.JSONObject(out.toString("UTF-8")).getString("token");
            if(!token.matches("[A-Za-z0-9_-]{1,512}\\.[A-Za-z0-9_-]{43}"))throw new IOException("UPDATE_TOKEN_INVALID");
            return token;
        }
    }
    private void check(Response r,String type)throws IOException{
        if(r.status==404||r.status==401||r.status==403){cookie=null;throw new IOException("SESSION_REQUIRED");}
        if(r.status!=200||r.in==null)throw new IOException("UPSTREAM_UNAVAILABLE_"+r.status);
        String content=r.header("Content-Type");
        if(content==null||!content.split(";")[0].trim().equalsIgnoreCase(type))throw new IOException("UNEXPECTED_CONTENT");
    }
    private String requireSession()throws IOException{if(cookie==null)throw new IOException("SESSION_REQUIRED");return cookie;}
    static long copyBounded(InputStream in,OutputStream out,int cap)throws IOException{
        byte[] buf=new byte[8192];long total=0;
        for(int n;(n=in.read(buf))!=-1;){if(n==0)continue;if(total+n>cap)throw new IOException("TOO_LARGE");out.write(buf,0,n);total+=n;}
        return total;
    }
    public synchronized byte[] catalog()throws IOException{
        try(Response r=transport.request("GET",ROOT+"/catalog",requireSession(),null)){
            check(r,"application/json");
            ByteArrayOutputStream out=new ByteArrayOutputStream();copyBounded(r.in,out,MAX_CATALOG);return out.toByteArray();
        }
    }
    public synchronized void pdf(String id,File output)throws IOException{pdf(id,output,null);}
    public synchronized void pdf(String id,File output,BooleanSupplier cancelled)throws IOException{
        if(!validId(id))throw new IOException("INVALID_BOOK_ID");
        boolean complete=false;
        try(Response r=transport.request("GET",ROOT+"/pdf/"+id,requireSession(),null)){
            check(r,"application/pdf");
            String len=r.header("Content-Length");if(len!=null)try{if(Long.parseLong(len)>MAX_PDF)throw new IOException("TOO_LARGE");}catch(NumberFormatException e){throw new IOException("INVALID_LENGTH");}
            try(OutputStream out=new FileOutputStream(output)){
                long written=0;byte[] buf=new byte[8192];
                for(int n;;){checkCancel(cancelled);n=r.in.read(buf);if(n<0)break;if(n==0)continue;if(written+n>MAX_PDF)throw new IOException("TOO_LARGE");out.write(buf,0,n);written+=n;}
                checkCancel(cancelled);
                if(len!=null&&written!=Long.parseLong(len))throw new IOException("TRUNCATED_PDF");
            }
            try(InputStream in=new FileInputStream(output)){byte[] prefix=new byte[5];if(in.read(prefix)!=5||!Arrays.equals(prefix,"%PDF-".getBytes(StandardCharsets.US_ASCII)))throw new IOException("INVALID_PDF");}
            complete=true;
        }finally{if(!complete)output.delete();}
    }
    private static void checkCancel(BooleanSupplier cancelled)throws IOException{
        if(cancelled!=null&&cancelled.getAsBoolean())throw new IOException("PREVIEW_CANCELLED");
    }
    private void previewMetadata(Response r)throws IOException{
        if(r.status==404||r.status==401||r.status==403){cookie=null;throw new IOException("SESSION_REQUIRED");}
        if(r.status!=200)throw new IOException("UPSTREAM_UNAVAILABLE_"+r.status);
        String type=r.header("Content-Type");
        if(type==null||!type.split(";")[0].trim().equalsIgnoreCase("application/pdf"))throw new IOException("UNEXPECTED_CONTENT");
    }
    private static long previewLength(Response r,boolean required,int limit)throws IOException{
        String len=r.header("Content-Length");
        if(len==null){if(required)throw new IOException("PREVIEW_LENGTH_UNKNOWN");return -1;}
        try{
            long bytes=Long.parseLong(len);
            if(bytes<=0||bytes>limit)throw new IOException("PREVIEW_TOO_LARGE");
            return bytes;
        }catch(NumberFormatException e){throw new IOException("PREVIEW_LENGTH_UNKNOWN");}
    }
    public synchronized void previewPdf(String id,File output,BooleanSupplier cancelled)throws IOException{
        previewPdf(id,output,cancelled,false);
    }
    public synchronized void previewPdf(String id,File output,BooleanSupplier cancelled,boolean explicit)throws IOException{
        final int limit=MAX_PREVIEW;
        if(!validId(id))throw new IOException("INVALID_BOOK_ID");
        boolean complete=false;
        try{
            checkCancel(cancelled);
            long expected;
            try(Response head=transport.request("HEAD",ROOT+"/pdf/"+id,requireSession(),null)){
                previewMetadata(head);
                expected=previewLength(head,false,limit);
            }
            checkCancel(cancelled);
            try(Response response=transport.request("GET",ROOT+"/pdf/"+id,requireSession(),null)){
                previewMetadata(response);
                if(response.in==null)throw new IOException("UNEXPECTED_CONTENT");
                long announced=previewLength(response,false,limit);
                if(announced!=-1&&expected!=-1&&announced!=expected)throw new IOException("PREVIEW_LENGTH_CHANGED");
                streamPreview(response.in,output,expected>=0?expected:announced,limit,cancelled);
            }
            checkCancel(cancelled);
            validatePreviewPdf(output);
            complete=true;
        }finally{if(!complete)output.delete();}
    }
    private static void streamPreview(InputStream in,File output,long declared,int limit,BooleanSupplier cancelled)throws IOException{
        // Optional Content-Length: stream into bounded private file and require actual EOF.
        long cap=declared>=0?declared:limit,total=0;
        try(OutputStream out=new FileOutputStream(output)){
            byte[] buf=new byte[8192];
            while(total<cap){
                checkCancel(cancelled);
                int n=in.read(buf,0,(int)Math.min(buf.length,cap-total));
                if(n<0)break;
                if(n==0)continue;
                total+=n;
                out.write(buf,0,n);
            }
            checkCancel(cancelled);
            if(declared>=0&&total!=declared)throw new IOException("PREVIEW_LENGTH_CHANGED");
            if(total==cap&&in.read()!=-1)throw new IOException(declared>=0?"PREVIEW_LENGTH_CHANGED":"PREVIEW_TOO_LARGE");
        }
    }
    private static void validatePreviewPdf(File output)throws IOException{
        try(DataInputStream in=new DataInputStream(new FileInputStream(output))){
            byte[] prefix=new byte[5];in.readFully(prefix);
            if(!Arrays.equals(prefix,"%PDF-".getBytes(StandardCharsets.US_ASCII)))throw new IOException("INVALID_PDF");
        }
    }
    static final class RangePart {
        final long total;final byte[] bytes;
        RangePart(long total,byte[] bytes){this.total=total;this.bytes=bytes;}
    }
    // Fetch only authorized PDF ranges from the fixed Worker. Never accept a
    // full-body response as a range: some upstreams ignore Range.
    public synchronized RangePart pdfRange(String id,long start,long end,long expectedTotal)throws IOException{
        if(!validId(id)||start<0||end<=start||end-start>MAX_RANGE||end>Integer.MAX_VALUE||rangeTransport==null)
            throw new IOException("INVALID_RANGE");
        try(Response r=rangeTransport.request(ROOT+"/pdf/"+id,requireSession(),"bytes="+start+"-"+(end-1))){
            checkRangeStatus(r);
            String mime=r.header("Content-Type"),header=r.header("Content-Range");
            if(mime==null||!mime.split(";")[0].trim().equalsIgnoreCase("application/pdf")||header==null)
                throw new IOException("UNEXPECTED_CONTENT");
            long[] parsed=parsePdfRange(header,start,end,expectedTotal);
            int count=(int)(parsed[1]-parsed[0]+1);
            ByteArrayOutputStream out=new ByteArrayOutputStream(count);
            if(copyBounded(r.in,out,count)!=count)throw new IOException("TRUNCATED_RANGE");
            return new RangePart(parsed[2],out.toByteArray());
        }
    }
    private void checkRangeStatus(Response r)throws IOException{
        if(r.status==401||r.status==403||r.status==404){cookie=null;throw new IOException("SESSION_REQUIRED");}
        if(r.status!=206||r.in==null)throw new IOException("RANGE_UNAVAILABLE_"+r.status);
        validateRangeHeaders(r);
    }
    private static void validateRangeHeaders(Response r)throws IOException{
        for(String field:Arrays.asList("Content-Type","Content-Range","Content-Length","Content-Encoding"))
            if(r.values(field).size()>1)throw new IOException("INVALID_RANGE_RESPONSE");
        String encoding=r.header("Content-Encoding");
        if(encoding!=null&&!"identity".equalsIgnoreCase(encoding.trim()))throw new IOException("INVALID_RANGE_RESPONSE");
    }
    private static long[] parsePdfRange(String header,long start,long end,long expectedTotal)throws IOException{
        java.util.regex.Matcher m=java.util.regex.Pattern.compile("bytes ([0-9]+)-([0-9]+)/([0-9]+)").matcher(header);
        if(!m.matches())throw new IOException("INVALID_RANGE_RESPONSE");
        long a,b,total;
        try{a=Long.parseLong(m.group(1));b=Long.parseLong(m.group(2));total=Long.parseLong(m.group(3));}
        catch(NumberFormatException e){throw new IOException("INVALID_RANGE_RESPONSE");}
        if(total<=0||total>Integer.MAX_VALUE||a!=start||b!=Math.min(end,total)-1||b<a||expectedTotal>0&&expectedTotal!=total)
            throw new IOException("INVALID_RANGE_RESPONSE");
        return new long[]{a,b,total};
    }
    public synchronized byte[] catalogV2(String folder,String cursor)throws IOException{
        if(folder==null||cursor==null||(!folder.isEmpty()&&!v2Id(folder))||(!cursor.isEmpty()&&!v2Cursor(cursor)))throw new IOException("INVALID_CATALOG_CURSOR");
        String path=ROOT+"/v2/catalog"; if(!folder.isEmpty())path+="?folder="+encode(folder);
        if(!cursor.isEmpty())path+=(folder.isEmpty()?"?":"&")+"cursor="+encode(cursor);
        try(Response r=transport.request("GET",path,requireSession(),null)){
            // Existing v1 Worker may not know this route. Preserve the cookie
            // only for root first-page 404/405; the caller must verify v1 auth
            // with a real authenticated catalog before exposing any metadata.
            if(folder.isEmpty()&&cursor.isEmpty()&&(r.status==404||r.status==405))throw new IOException("V2_UNSUPPORTED");
            check(r,"application/json");
            ByteArrayOutputStream out=new ByteArrayOutputStream();copyBounded(r.in,out,MAX_CATALOG);return out.toByteArray();
        }
    }
    private static void validateMagic(File f,String format)throws IOException{
        try(InputStream in=new FileInputStream(f)){
            if("txt".equals(format)){validateTextMagic(in);return;}
            if("cbr".equals(format)){validateRarMagic(in);return;}
            byte[] p=new byte[5];
            if(in.read(p)<4)throw new IOException("INVALID_FILE_MAGIC");
            if("pdf".equals(format)){
                if(!Arrays.equals(p,"%PDF-".getBytes(StandardCharsets.US_ASCII)))throw new IOException("INVALID_FILE_MAGIC");
            }else if(p[0]!=80||p[1]!=75||p[2]!=3||p[3]!=4)throw new IOException("INVALID_FILE_MAGIC");
        }
    }
    private static void validateTextMagic(InputStream in)throws IOException{
        byte[] buf=new byte[8192];
        for(int n;(n=in.read(buf))!=-1;)
            for(int i=0;i<n;i++)if(buf[i]==0)throw new IOException("INVALID_TEXT");
    }
    private static void validateRarMagic(InputStream in)throws IOException{
        byte[] rar=new byte[7];new DataInputStream(in).readFully(rar);
        boolean prefix=rar[0]==82&&rar[1]==97&&rar[2]==114&&rar[3]==33&&rar[4]==26&&rar[5]==7;
        if(!prefix||!(rar[6]==0||rar[6]==1&&in.read()==0))throw new IOException("INVALID_FILE_MAGIC");
    }
    // Version-pinned ranges, bounded disk; retry same uncommitted range only on
    // transient IO failure. No persistence across sessions or identity changes.
    public synchronized void downloadV2(String id,String format,String version,long expected,File target,BooleanSupplier cancelled)throws IOException{
        String mime=mimeFor(format);long cap=capFor(format);
        if(!v2Id(id)||!v2Version(version)||mime==null||expected<=0||expected>cap||rangeTransport==null)throw new IOException("INVALID_BOOK_DOWNLOAD");
        String path=ROOT+"/v2/file/"+id+"?version="+encode(version);
        boolean complete=false;
        try(RandomAccessFile output=new RandomAccessFile(target,"rw")){
            output.setLength(0);
            for(long start=0;start<expected;){
                checkCancel(cancelled);
                long end=Math.min(expected,start+MAX_RANGE);
                downloadRange(path,mime,expected,start,end,output,cancelled);
                start=end;
            }
            checkCancel(cancelled);validateMagic(target,format);complete=true;
        }finally{if(!complete)target.delete();}
    }
    private void downloadRange(String path,String mime,long expected,long start,long end,RandomAccessFile output,BooleanSupplier cancelled)throws IOException{
        int count=(int)(end-start);
        IOException failure=null;
        for(int attempt=0;attempt<2;attempt++){
            checkCancel(cancelled);output.setLength(start);output.seek(start);
            try(Response r=rangeTransport.request(path,requireSession(),"bytes="+start+"-"+(end-1))){
                checkRangeStatus(r);
                validateDownloadRange(r,mime,expected,start,end,count);
                copyDownloadRange(r.in,output,count,cancelled);
                failure=null;break;
            }catch(IOException e){failure=e;if(!retryRange(e))throw e;}
        }
        if(failure!=null)throw failure;
    }
    private static boolean retryRange(IOException e){
        String message=e.getMessage();
        return !"SESSION_REQUIRED".equals(message)&&!"INVALID_RANGE_RESPONSE".equals(message)
            &&!(message!=null&&message.startsWith("RANGE_UNAVAILABLE_4"));
    }
    private static void validateDownloadRange(Response r,String mime,long expected,long start,long end,int count)throws IOException{
        String type=r.header("Content-Type"),range=r.header("Content-Range"),len=r.header("Content-Length");
        if(type==null||!type.split(";")[0].trim().equalsIgnoreCase(mime)||!String.format(Locale.ROOT,"bytes %d-%d/%d",start,end-1,expected).equals(range)||!Integer.toString(count).equals(len))
            throw new IOException("INVALID_RANGE_RESPONSE");
    }
    private static void copyDownloadRange(InputStream in,RandomAccessFile output,int count,BooleanSupplier cancelled)throws IOException{
        byte[] buf=new byte[8192];int got=0;
        while(got<count){
            checkCancel(cancelled);
            int n=in.read(buf,0,Math.min(buf.length,count-got));
            if(n<0)throw new IOException("TRUNCATED_RANGE");
            if(n==0)continue;
            output.write(buf,0,n);got+=n;
        }
        if(in.read()!=-1)throw new IOException("INVALID_RANGE_RESPONSE");
    }
    public synchronized void logout(){
        String previous=cookie;cookie=null;
        if(previous==null)return;
        try(Response r=transport.request("POST",ROOT+"/logout",previous,new byte[0])){/* Never follow redirects. */}
        catch(IOException ignored){/* Local session still discarded. */}
    }
}
