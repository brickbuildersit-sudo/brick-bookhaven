package lab.bookhaven.logical;

import java.io.IOException;
import java.util.UUID;
import java.util.function.Consumer;
import java.util.function.LongSupplier;

/** One native picker and one preview/import admission per document owner; no URI crosses the bridge. */
public final class SelectedSourceBroker {
    private static final long PICK_TTL=120_000_000_000L, SOURCE_TTL=30_000_000_000L;
    enum Stage {PENDING, READY, ISSUED, READING, READ, DONE, CANCELLED}
    static final class Claim {final String status,name;Claim(String status,String name){this.status=status;this.name=name;}}
    private final LongSupplier clock;private final Consumer<UUID> launch;private final boolean largeCbr;
    private UUID request;private String name;private Stage stage=Stage.DONE;private long since,rangeStarted;private boolean closed;
    public SelectedSourceBroker(Consumer<UUID> launch){this(System::nanoTime,launch);}
    public SelectedSourceBroker(Consumer<UUID> launch,boolean largeCbr){this(System::nanoTime,launch,largeCbr);}
    SelectedSourceBroker(LongSupplier clock,Consumer<UUID> launch){this(clock,launch,false);}
    SelectedSourceBroker(LongSupplier clock,Consumer<UUID> launch,boolean largeCbr){this.clock=clock;this.launch=launch;this.largeCbr=largeCbr;}
    private void expire(){if(stage!=Stage.DONE&&stage!=Stage.CANCELLED&&clock.getAsLong()-since>=(stage==Stage.PENDING?PICK_TTL:SOURCE_TTL)){stage=Stage.CANCELLED;name=null;}}
    private void check(UUID id)throws IOException{expire();if(closed||!id.equals(request))throw new IOException("Selection owner mismatch");}
    synchronized UUID begin()throws IOException{
        expire();if(closed||stage==Stage.PENDING||stage==Stage.READY||stage==Stage.ISSUED||stage==Stage.READING)throw new IOException("Selection busy");
        request=UUID.randomUUID();stage=Stage.PENDING;name=null;since=clock.getAsLong();
        try{launch.accept(request);}catch(RuntimeException failure){stage=Stage.CANCELLED;throw new IOException("Picker launch failed",failure);}return request;
    }
    public synchronized void complete(UUID id,String selected){
        expire();if(closed||!id.equals(request)||stage!=Stage.PENDING)return;
        if(!"new.txt".equals(selected)&&!"new.pdf".equals(selected)&&!"new.epub".equals(selected)&&!"new.cbz".equals(selected)&&!"small4.cbr".equals(selected)&&!"small5.cbr".equals(selected)&&!(largeCbr&&"new.cbr".equals(selected))){stage=Stage.CANCELLED;return;}
        name=selected;stage=Stage.READY;since=clock.getAsLong();
    }
    synchronized Claim claim(UUID id)throws IOException{
        check(id);if(stage==Stage.PENDING)return new Claim("PENDING",null);if(stage==Stage.CANCELLED)return new Claim("CANCELLED",null);
        if(stage!=Stage.READY)throw new IOException("Selection already claimed");stage=Stage.ISSUED;return new Claim("READY",name);
    }
    /** Explicit native-only repair flow. No preview bytes or URI leave the native resolver. */
    synchronized Claim claimNativeRepair(UUID id,String expected)throws IOException{
        check(id);if(stage==Stage.PENDING)return new Claim("PENDING",null);if(stage==Stage.CANCELLED)return new Claim("CANCELLED",null);
        if(stage!=Stage.READY||!expected.equals(name))throw new IOException("Wrong selected repair source");
        stage=Stage.DONE;name=null;return new Claim("READY",expected);
    }
    synchronized void read(UUID id,String selected)throws IOException{check(id);if(stage!=Stage.ISSUED||!selected.equals(name))throw new IOException("Invalid preview");stage=Stage.READING;}
    synchronized void checkStream(UUID id,String selected)throws IOException{check(id);if(stage!=Stage.READING||!selected.equals(name))throw new IOException("Preview revoked");}
    synchronized void startRanges(UUID id,String selected)throws IOException{
        read(id,selected);rangeStarted=clock.getAsLong();since=rangeStarted;
    }
    synchronized void checkRangeStream(UUID id,String selected)throws IOException{
        checkStream(id,selected);
        if(clock.getAsLong()-rangeStarted>=300_000_000_000L){stage=Stage.CANCELLED;name=null;throw new IOException("Selection range lifetime");}
        since=clock.getAsLong();
    }
    synchronized void finished(UUID id,String selected)throws IOException{checkStream(id,selected);stage=Stage.READ;}
    public synchronized boolean consume(String selected){expire();if(closed||stage!=Stage.READ||!selected.equals(name))return false;stage=Stage.DONE;name=null;return true;}
    synchronized void cancel(UUID id)throws IOException{check(id);stage=Stage.CANCELLED;name=null;}
    public synchronized void close(){closed=true;stage=Stage.CANCELLED;name=null;}
}
