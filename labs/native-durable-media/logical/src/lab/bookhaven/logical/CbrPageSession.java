package lab.bookhaven.logical;
import java.io.*;
import java.util.*;
import java.util.function.LongSupplier;

/** One document-scoped CBR page lease, no arbitrary pack ranges. */
final class CbrPageSession implements AutoCloseable {
    static final int MAX_WINDOW=4*1024*1024, CATALOG_PAGE=32;
    static final long TTL=30_000_000_000L;
    static final class Owner{
        final UUID navigation,entry,incarnation,source,pack;final long revision;
        Owner(UUID nav,UUID entry,UUID inc,UUID source,UUID pack,long revision){
            navigation=Objects.requireNonNull(nav);this.entry=Objects.requireNonNull(entry);incarnation=Objects.requireNonNull(inc);this.source=Objects.requireNonNull(source);this.pack=Objects.requireNonNull(pack);
            if(revision<0||revision>=9007199254740991L||new HashSet<>(Arrays.asList(entry,inc,source,pack)).size()!=4)throw new IllegalArgumentException("Owner identity");this.revision=revision;
        }
        boolean same(Owner o){return o!=null&&navigation.equals(o.navigation)&&entry.equals(o.entry)&&incarnation.equals(o.incarnation)&&source.equals(o.source)&&pack.equals(o.pack)&&revision==o.revision;}
    }
    @FunctionalInterface interface Current {boolean matches(Owner owner)throws IOException;}
    interface Backing extends AutoCloseable {InputStream window(int ordinal,int offset,int count)throws IOException;void close()throws IOException;}
    static final class Grant{
        final UUID token=UUID.randomUUID();final int ordinal,offset,count,size;final long issued;
        Grant(int ordinal,int offset,int count,int size,long issued){this.ordinal=ordinal;this.offset=offset;this.count=count;this.size=size;this.issued=issued;}
    }
    final UUID handle=UUID.randomUUID();final Owner owner;final CbrPack.Index index;
    private final Backing backing;private final Current current;private final LongSupplier nano;
    private Grant pending;private Window active;private boolean closed;
    CbrPageSession(Owner owner,CbrPack.Index index,Backing backing,Current current,LongSupplier nano){this.owner=owner;this.index=index;this.backing=backing;this.current=current;this.nano=nano;}
    private void check(Owner candidate)throws IOException{
        if(closed||!owner.same(candidate)||!current.matches(owner))throw new IOException("CBR page owner denied");
    }
    synchronized List<CbrPack.Page> catalogue(Owner caller,int first)throws IOException{
        check(caller);if(first<0||first>=index.pages.size()||first%CATALOG_PAGE!=0)throw new IOException("Catalogue bounds");
        return Collections.unmodifiableList(index.pages.subList(first,Math.min(first+CATALOG_PAGE,index.pages.size())));
    }
    synchronized Grant issue(Owner caller,int ordinal,int offset,int count)throws IOException{
        check(caller);if(pending!=null&&expired(pending))pending=null;
        if(pending!=null||active!=null||ordinal<0||ordinal>=index.pages.size())throw new IOException("CBR page lease busy/bounds");
        CbrPack.Page page=index.pages.get(ordinal);
        if(offset<0||count<1||count>MAX_WINDOW||offset>page.size-count)throw new IOException("CBR page window denied");
        pending=new Grant(ordinal,offset,count,page.size,nano.getAsLong());return pending;
    }
    private boolean expired(Grant g){long age=nano.getAsLong()-g.issued;return age<0||age>=TTL;}
    synchronized InputStream consume(Owner caller,UUID token,int offset,int count)throws IOException{
        check(caller);Grant grant=pending;
        if(grant==null||!grant.token.equals(token))throw new IOException("CBR token denied");
        pending=null;
        if(expired(grant)||offset!=grant.offset||count!=grant.count||active!=null)throw new IOException("CBR token window denied");
        InputStream body=backing.window(grant.ordinal,grant.offset,grant.count);
        active=new Window(body,grant);return active;
    }
    synchronized Grant pendingGrant(UUID token)throws IOException{
        if(pending==null||!pending.token.equals(token)||expired(pending))throw new IOException("Unknown page token");return pending;
    }
    synchronized boolean cancel(Owner caller)throws IOException{if(!owner.same(caller))throw new IOException("Wrong close owner");close();return true;}
    private final class Window extends FilterInputStream {
        final Grant grant;int remaining;boolean ended;
        Window(InputStream body,Grant grant){super(body);this.grant=grant;remaining=grant.count;}
        private void valid()throws IOException{
            if(ended||active!=this||expired(grant))throw new IOException("CBR window expired");check(owner);
        }
        @Override public int read()throws IOException{byte[] b=new byte[1];return read(b,0,1)<0?-1:b[0]&255;}
        @Override public int read(byte[] b,int offset,int length)throws IOException{
            synchronized(CbrPageSession.this){
                if(length==0)return 0;if(remaining==0)return -1;
                try{valid();int n=super.read(b,offset,Math.min(remaining,length));if(n<=0)throw new EOFException("CBR window truncated");remaining-=n;if(remaining==0)close();return n;}
                catch(IOException failure){close();throw failure;}
            }
        }
        @Override public long skip(long n)throws IOException{if(n<=0)return 0;throw new IOException("Page exact read required");}
        @Override public void close()throws IOException{
            synchronized(CbrPageSession.this){if(ended)return;ended=true;try{super.close();}finally{if(active==this)active=null;}}
        }
    }
    @Override public synchronized void close()throws IOException{
        if(closed)return;closed=true;pending=null;
        try{if(active!=null)active.close();}finally{backing.close();}
    }
}
