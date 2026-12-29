package lab.bookhaven.logical;

import java.io.*;
import java.util.Objects;
import java.util.UUID;
import java.util.function.LongSupplier;

/** A one-use exact range capability bound to a native-authorized source owner and navigation. */
final class SourceRangeSession implements AutoCloseable {
    static final long TTL=30_000_000_000L;
    interface Authority {boolean current(Owner owner)throws IOException;}
    interface WindowReader extends AutoCloseable {long size();InputStream range(long offset,int count)throws IOException;void close()throws IOException;}
    static final class Owner {
        final UUID navigation,entry,incarnation,media;final long revision;
        Owner(UUID navigation,UUID entry,UUID incarnation,UUID media,long revision){
            this.navigation=Objects.requireNonNull(navigation);this.entry=Objects.requireNonNull(entry);this.incarnation=Objects.requireNonNull(incarnation);this.media=Objects.requireNonNull(media);
            if(revision<0||revision>9007199254740991L)throw new IllegalArgumentException("Revision");this.revision=revision;
        }
        boolean same(Owner other){return other!=null&&navigation.equals(other.navigation)&&entry.equals(other.entry)&&incarnation.equals(other.incarnation)&&media.equals(other.media)&&revision==other.revision;}
    }
    static final class Grant {
        final UUID token;final long offset;final int length;final long issued;
        Grant(long offset,int length,long issued){token=UUID.randomUUID();this.offset=offset;this.length=length;this.issued=issued;}
    }
    private final Owner owner;
    private final WindowReader reader;
    private final Authority authority;
    private final LongSupplier clock;
    static final class ReadMetrics {
        final int requested;final long bytes,calls,authorizationNanos,ioNanos;
        ReadMetrics(int requested,long bytes,long calls,long authorizationNanos,long ioNanos){this.requested=requested;this.bytes=bytes;this.calls=calls;this.authorizationNanos=authorizationNanos;this.ioNanos=ioNanos;}
    }
    private final java.util.function.Consumer<ReadMetrics> metrics;
    private boolean closed;
    private Grant pending;
    SourceRangeSession(Owner owner,VerifiedRangeReader reader,Authority authority,LongSupplier clock){this(owner,reader,authority,clock,null);}
    SourceRangeSession(Owner owner,VerifiedRangeReader reader,Authority authority,LongSupplier clock,java.util.function.Consumer<ReadMetrics> metrics){this(owner,(WindowReader)reader,authority,clock,metrics);}
    SourceRangeSession(Owner owner,WindowReader reader,Authority authority,LongSupplier clock,java.util.function.Consumer<ReadMetrics> metrics){
        this.metrics=metrics;this.owner=Objects.requireNonNull(owner);this.reader=Objects.requireNonNull(reader);this.authority=Objects.requireNonNull(authority);this.clock=Objects.requireNonNull(clock);
    }
    private boolean expired(Grant grant){return clock.getAsLong()-grant.issued>=TTL;}
    private synchronized void check(Owner caller)throws IOException{
        if(closed||!owner.same(caller))throw new IOException("Source owner denied");
        if(!authority.current(owner)){close();throw new IOException("Source owner revoked");}
    }
    synchronized Grant issue(Owner caller,long offset,int length)throws IOException{
        check(caller);
        if(pending!=null&&expired(pending))pending=null;
        if(pending!=null||offset<0||length<1||length>VerifiedRangeReader.MAX_RANGE||offset>reader.size()-length)throw new IOException("Range admission denied");
        pending=new Grant(offset,length,clock.getAsLong());return pending;
    }
    synchronized InputStream consume(Owner caller,UUID token,long offset,int length)throws IOException{
        check(caller);
        Grant grant=pending;
        if(grant==null||!grant.token.equals(token)||expired(grant))throw new IOException("Unknown or expired range");
        pending=null;
        if(grant.offset!=offset||grant.length!=length)throw new IOException("Range window mismatch");
        InputStream body=reader.range(offset,length);
        return new FilterInputStream(body){
            private long bytes,calls,authNanos,ioNanos;private boolean reported;
            private long timestamp(){return metrics==null?0:System.nanoTime();}
            private void current()throws IOException{
                long before=timestamp();try{check(caller);if(expired(grant))throw new IOException("Range expired");}
                finally{if(metrics!=null){authNanos+=System.nanoTime()-before;calls++;}}
            }
            private void io(long before,int count){if(metrics!=null){ioNanos+=System.nanoTime()-before;bytes+=Math.max(0,count);}}
            @Override public int read()throws IOException{try{current();long before=timestamp();int value=super.read();io(before,value<0?0:1);return value;}catch(IOException failure){close();throw failure;}}
            @Override public int read(byte[] bytes,int off,int len)throws IOException{try{current();long before=timestamp();int count=super.read(bytes,off,len);io(before,count);return count;}catch(IOException failure){close();throw failure;}}
            @Override public long skip(long n)throws IOException{current();return super.skip(n);}
            @Override public void close()throws IOException{
                try{super.close();}finally{if(metrics!=null&&!reported){reported=true;try{metrics.accept(new ReadMetrics(length,bytes,calls,authNanos,ioNanos));}catch(RuntimeException ignored){/* synthetic diagnostic only */}}}
            }
        };
    }
    @Override public synchronized void close()throws IOException{if(closed)return;closed=true;pending=null;reader.close();}
}
