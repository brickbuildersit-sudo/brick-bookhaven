package lab.bookhaven.logical;
import java.io.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicReference;
import org.json.*;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Reuse verified native CBR pack/page session, bridge only exact page windows (no URL route). */
final class ProductCbrReader implements AutoCloseable {
    private final ProductCatalogAuthority authority;
    private final NormalizedStateStore store;
    private final NativeBlobPort blobs;
    private volatile Open opened;
    private CbrPageSession retired;
    private static final class Open {
        final CbrPageSession session;final Book book;final Ref source,pack;
        volatile PageOwner page;
        Open(CbrPageSession session,Book book,Ref source,Ref pack){this.session=session;this.book=book;this.source=source;this.pack=pack;}
    }
    private static final class PageOwner {
        final UUID handle=UUID.randomUUID();final int ordinal;final AtomicReference<ProductCatalogWindow> pending=new AtomicReference<>();
        PageOwner(int ordinal){this.ordinal=ordinal;}
    }
    ProductCbrReader(ProductCatalogAuthority authority){this.authority=authority;store=authority.nativeStore();blobs=authority.blobPort();}
    private boolean current(CbrPageSession.Owner owner,Book b,Ref source,Ref pack)throws IOException{return authority.documentCurrent()&&store.cbrOwnerCurrent(owner,b,source,pack)&&authority.documentCurrent();}
    JSONObject open(long revision,UUID entry,UUID incarnation,UUID media)throws IOException,JSONException{
        close();Book b=authority.admit(new SourceRangeSession.Owner(authority.navigation(),entry,incarnation,media,revision));
        Ref source=b.refs.get("source"),pack=b.refs.get("comicPages");
        if(!"cbr".equals(b.format)||b.representation!=Representation.ORIGINAL||pack==null||!CbrPack.KIND.equals(pack.kind))throw new IOException("CBR pack owner");
        JSONObject metadata=new JSONObject(b.legacyMetadata);String indexSha=metadata.getString("cbrIndexSha");
        CbrPageSession.Owner owner=new CbrPageSession.Owner(authority.navigation(),entry,incarnation,source.id,pack.id,revision);
        if(!current(owner,b,source,pack))throw new IOException("CBR owner denied");
        CbrPackLease lease=blobs.openCbrPack(pack,new CbrPack.Source(source.sha,source.size),indexSha,authority::documentCurrent);
        try{
            if(!current(owner,b,source,pack)||lease.index.pages.size()!=metadata.getInt("cbrPageCount"))throw new IOException("CBR index witness");
            CbrPageSession session=new CbrPageSession(owner,lease.index,lease,o->current(o,b,source,pack),System::nanoTime);
            opened=new Open(session,b,source,pack);
            return new JSONObject().put("handle",session.handle.toString()).put("pages",lease.index.pages.size()).put("revision",revision).put("indexSha",indexSha);
        }catch(IOException|JSONException|RuntimeException fail){lease.close();throw fail;}
    }
    private Open exact(UUID handle)throws IOException{
        Open o=opened;if(o==null||!o.session.handle.equals(handle)||!current(o.session.owner,o.book,o.source,o.pack))throw new IOException("CBR lease denied");return o;
    }
    JSONObject list(UUID handle,int from)throws IOException,JSONException{
        Open o=exact(handle);List<CbrPack.Page> pages=o.session.catalogue(o.session.owner,from);JSONArray result=new JSONArray();
        for(int i=0;i<pages.size();i++){CbrPack.Page p=pages.get(i);result.put(new JSONObject().put("ordinal",from+i).put("name",p.name).put("mime",p.mime).put("width",p.width).put("height",p.height).put("size",p.size).put("sha",p.sha));}
        return new JSONObject().put("rows",result).put("next",from+result.length()==o.session.index.pages.size()?-1:from+result.length());
    }
    JSONObject select(UUID handle,int ordinal,long revision)throws IOException,JSONException{
        Open o=exact(handle);if(o.session.owner.revision!=revision||ordinal<0||ordinal>=o.session.index.pages.size()||o.page!=null&&o.page.pending.get()!=null)throw new IOException("CBR page selection");
        PageOwner selected=new PageOwner(ordinal);o.page=selected;return new JSONObject().put("handle",selected.handle.toString()).put("revision",revision).put("ordinal",ordinal).put("size",o.session.index.pages.get(ordinal).size);
    }
    private static void verifyWindow(Open o,PageOwner p,UUID handle,long revision,long offset,int count)throws IOException{
        if(p==null||!p.handle.equals(handle)||revision!=o.session.owner.revision||offset<0||offset>Integer.MAX_VALUE||count<1||count>ProductCatalogWindow.MAX_WINDOW||p.pending.get()!=null)throw new IOException("CBR page window owner");
    }
    ProductCatalogWindow read(UUID handle,long revision,long offset,int count)throws IOException{
        Open o=opened;PageOwner p=o==null?null:o.page;
        verifyWindow(o,p,handle,revision,offset,count);
        CbrPageSession.Grant grant=o.session.issue(o.session.owner,p.ordinal,(int)offset,count);byte[] bytes=new byte[count];int filled=0;
        try(InputStream in=o.session.consume(o.session.owner,grant.token,(int)offset,count)){while(filled<count){int n=in.read(bytes,filled,count-filled);if(n<=0)throw new EOFException("CBR page incomplete");filled+=n;}}
        if(o!=opened||p!=o.page||!current(o.session.owner,o.book,o.source,o.pack))throw new IOException("CBR page retired");
        ProductCatalogWindow window=new ProductCatalogWindow("comicPage",handle,revision,offset,bytes);
        if(!p.pending.compareAndSet(null,window))throw new IOException("CBR delivery busy");return window;
    }
    /** Only under authority short delivery monitor; no SQLite access. */
    boolean deliver(ProductCatalogWindow w,Runnable post){
        Open o=opened;PageOwner p=o==null?null:o.page;
        if(p==null||!p.handle.equals(w.handle)||o.session.owner.revision!=w.revision||!p.pending.compareAndSet(w,null))return false;post.run();return true;
    }
    void retire(ProductCatalogWindow w){Open o=opened;PageOwner p=o==null?null:o.page;if(p!=null)p.pending.compareAndSet(w,null);}
    void invalidate(){Open prior=opened;opened=null;if(prior!=null){if(prior.page!=null)prior.page.pending.set(null);retired=prior.session;}}
    void close(UUID handle)throws IOException{exact(handle);close();}
    @Override public void close()throws IOException{invalidate();CbrPageSession prior=retired;retired=null;if(prior!=null)prior.close();}
}
