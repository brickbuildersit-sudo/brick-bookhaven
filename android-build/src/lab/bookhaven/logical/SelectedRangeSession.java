package lab.bookhaven.logical;

import java.io.*;
import java.util.UUID;
import java.util.Objects;
import java.util.function.LongSupplier;

/** Before catalog admission: exact native document selection owner, one descriptor.
 * Preview capabilities cannot be reused by the native commit or another selection. */
final class SelectedRangeSession implements AutoCloseable {
    interface Authority {boolean current(UUID request,long revision)throws IOException;}
    static final long TTL=30_000_000_000L;
    static final class Grant {
        final UUID token=UUID.randomUUID();final long offset,issued;final int length;
        Grant(long offset,int length,long issued){this.offset=offset;this.length=length;this.issued=issued;}
    }
    final UUID handle=UUID.randomUUID(),request;final long revision;
    final VerifiedRangeReader reader;
    private final Authority authority;
    private final LongSupplier clock;
    private boolean closed,sealed,transferred;private Grant pending;
    SelectedRangeSession(UUID request,long revision,VerifiedRangeReader reader,Authority authority,LongSupplier clock){
        this.request=Objects.requireNonNull(request);this.revision=revision;this.reader=Objects.requireNonNull(reader);this.authority=Objects.requireNonNull(authority);this.clock=Objects.requireNonNull(clock);
    }
    private void check(UUID owner,long rev)throws IOException{
        if(closed||sealed||!request.equals(owner)||revision!=rev)throw new IOException("Selected owner denied");
        if(!authority.current(request,revision)){close();throw new IOException("Selected owner revoked");}
    }
    private boolean expired(Grant grant){return clock.getAsLong()-grant.issued>=TTL;}
    synchronized Grant issue(UUID owner,long rev,long offset,int length)throws IOException{
        check(owner,rev);if(pending!=null&&expired(pending))pending=null;
        if(pending!=null||offset<0||length<=0||length>VerifiedRangeReader.MAX_RANGE||offset>reader.proof.size-length)throw new IOException("Selected range denied");
        pending=new Grant(offset,length,clock.getAsLong());return pending;
    }
    synchronized InputStream consume(UUID token,long offset,int length)throws IOException{
        check(request,revision);Grant g=pending;
        if(g==null||!g.token.equals(token)||expired(g))throw new IOException("Selected range expired or replay");
        pending=null;if(g.offset!=offset||g.length!=length)throw new IOException("Selected range mismatch");
        return new FilterInputStream(reader.range(offset,length)){
            private void authorize()throws IOException{synchronized(SelectedRangeSession.this){check(request,revision);if(expired(g))throw new IOException("Selected range expired");}}
            @Override public int read()throws IOException{try{authorize();return super.read();}catch(IOException failure){close();throw failure;}}
            @Override public int read(byte[] bytes,int off,int len)throws IOException{try{authorize();return super.read(bytes,off,len);}catch(IOException failure){close();throw failure;}}
            @Override public long skip(long n)throws IOException{authorize();return super.skip(n);}
        };
    }
    synchronized void seal(UUID owner,long rev)throws IOException{check(owner,rev);if(pending!=null)throw new IOException("Pending selected range");reader.requireTransferable();sealed=true;}
    synchronized InputStream takeForIngest()throws IOException{
        if(closed||!sealed||transferred)throw new IOException("Selected transfer denied");
        InputStream result=reader.transferForIngest();transferred=true;return result;
    }
    @Override public synchronized void close()throws IOException{if(closed)return;closed=true;pending=null;reader.close();}
}
