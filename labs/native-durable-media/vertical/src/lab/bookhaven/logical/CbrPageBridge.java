package lab.bookhaven.logical;
import java.io.*;
import java.util.*;
import java.util.function.BooleanSupplier;
import org.json.*;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Native-only typed operations: open, paginated catalogue, one window, close. */
final class CbrPageBridge implements AutoCloseable {
    static final String ROUTE="https://appassets.androidplatform.net/__native_cbr_page/";
    private final NormalizedStateStore store;private final NativeBlobPort blobs;private final UUID navigation;
    private final BooleanSupplier revoked;private volatile CbrPageSession active;
    CbrPageBridge(NormalizedStateStore store,NativeBlobPort blobs,UUID navigation,BooleanSupplier revoked){this.store=store;this.blobs=blobs;this.navigation=navigation;this.revoked=revoked;}
    private static void need(boolean condition,String message)throws IOException{if(!condition)throw new IOException(message);}
    private static UUID uuid(Object value)throws IOException{if(!(value instanceof String)||!((String)value).matches("[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}"))throw new IOException("UUID");return UUID.fromString((String)value);}
    private static long number(Object x,long max)throws IOException{
        if(!(x instanceof Integer)&&!(x instanceof Long))throw new IOException("Integer");
        long n=((Number)x).longValue();need(n>=0&&n<=max,"Bound");return n;
    }
    private CbrPageSession.Owner owner(JSONArray a,int start)throws JSONException,IOException{
        return new CbrPageSession.Owner(navigation,uuid(a.get(start+1)),uuid(a.get(start+2)),uuid(a.get(start+3)),uuid(a.get(start+4)),number(a.get(start),9007199254740990L));
    }
    private boolean current(CbrPageSession.Owner owner,Book b,Ref source,Ref pack)throws IOException{return !revoked.getAsBoolean()&&store.cbrOwnerCurrent(owner,b,source,pack)&&!revoked.getAsBoolean();}
    synchronized JSONObject open(JSONArray a)throws IOException,JSONException{
        need(a.length()==4&&!revoked.getAsBoolean()&&active==null,"Page open profile");
        long rev=number(a.get(0),9007199254740990L);UUID id=uuid(a.get(1)),inc=uuid(a.get(2)),sourceId=uuid(a.get(3));
        State state=store.read();Book b=state.books.get(id);need(state.mode==Mode.ACTIVE&&state.revision==rev&&state.pending.isEmpty()&&b!=null&&b.incarnation.equals(inc)&&"cbr".equals(b.format)&&b.representation==Representation.ORIGINAL,"Page open owner");
        Ref source=b.refs.get("source"),pack=b.refs.get("comicPages");need(source.id.equals(sourceId)&&pack!=null&&CbrPack.KIND.equals(pack.kind),"Pack ref");
        JSONObject metadata=new JSONObject(b.legacyMetadata);String digest=metadata.getString("cbrIndexSha");
        CbrPageSession.Owner owner=new CbrPageSession.Owner(navigation,id,inc,source.id,pack.id,rev);
        need(current(owner,b,source,pack),"Pack owner revoked");
        CbrPackLease lease=blobs.openCbrPack(pack,new CbrPack.Source(source.sha,source.size),digest,()->!revoked.getAsBoolean());
        try{
            need(current(owner,b,source,pack)&&lease.index.pages.size()==metadata.getInt("cbrPageCount"),"Pack witness changed");
            active=new CbrPageSession(owner,lease.index,lease,o->current(o,b,source,pack),System::nanoTime);
            return new JSONObject().put("handle",active.handle.toString()).put("pack",pack.id.toString()).put("pages",lease.index.pages.size()).put("indexSha",digest);
        }catch(IOException|JSONException|RuntimeException fail){active=null;lease.close();throw fail;}
    }
    private synchronized CbrPageSession exact(JSONArray a,int length)throws JSONException,IOException{
        CbrPageSession session=active;need(a.length()==length&&session!=null&&session.handle.equals(uuid(a.get(0))),"Pack handle");return session;
    }
    JSONObject catalogue(JSONArray a)throws IOException,JSONException{
        CbrPageSession session=exact(a,7);int from=(int)number(a.get(6),CbrPack.MAX_PAGES);List<CbrPack.Page> pages=session.catalogue(owner(a,1),from);JSONArray rows=new JSONArray();
        for(int i=0;i<pages.size();i++){CbrPack.Page p=pages.get(i);rows.put(new JSONObject().put("ordinal",from+i).put("name",p.name).put("mime",p.mime).put("width",p.width).put("height",p.height).put("size",p.size).put("sha",p.sha));}
        return new JSONObject().put("rows",rows).put("next",from+rows.length()==session.index.pages.size()?-1:from+rows.length());
    }
    JSONObject issue(JSONArray a)throws IOException,JSONException{
        CbrPageSession session=exact(a,9);CbrPageSession.Grant grant=session.issue(owner(a,1),(int)number(a.get(6),CbrPack.MAX_PAGES),(int)number(a.get(7),CbrPack.MAX_PAGE),(int)number(a.get(8),CbrPageSession.MAX_WINDOW));
        return new JSONObject().put("token",grant.token.toString()).put("size",grant.size);
    }
    synchronized boolean close(JSONArray a)throws IOException,JSONException{
        CbrPageSession session=exact(a,6);session.cancel(owner(a,1));active=null;return true;
    }
    RangeResponse range(String method,String url,boolean mainFrame,String header)throws IOException{
        need(!revoked.getAsBoolean()&&!mainFrame&&"GET".equals(method)&&url!=null&&url.startsWith(ROUTE)&&url.substring(ROUTE.length()).matches("[a-f0-9-]{36}")&&header!=null&&header.matches("bytes=[0-9]{1,8}-[0-9]{1,8}"),"Page route");
        CbrPageSession session=active;need(session!=null,"Page lease closed");UUID token=uuid(url.substring(ROUTE.length()));
        String[] bounds=header.substring(6).split("-");int start=Integer.parseInt(bounds[0]),end=Integer.parseInt(bounds[1]);need(start>=0&&end>=start&&end-start<CbrPageSession.MAX_WINDOW,"Page range");
        CbrPageSession.Grant grant=session.pendingGrant(token);InputStream body=session.consume(session.owner,token,start,end-start+1);
        return new RangeResponse(session.index.pages.get(grant.ordinal).mime,grant.size,start,grant.count,body);
    }
    @Override public synchronized void close()throws IOException{CbrPageSession prior=active;active=null;if(prior!=null)prior.close();}
}
