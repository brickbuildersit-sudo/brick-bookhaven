package lab.bookhaven.logical;

import java.io.IOException;
import java.util.*;
import java.util.function.LongSupplier;

/** Bounded single-use named fixture capabilities within one document lifetime. */
final class SourceTickets<T> {
    private static final long TTL=30_000_000_000L;
    private static final int LIMIT=8;
    private final LongSupplier clock;
    private final Map<UUID,Ticket<T>> live=new LinkedHashMap<>();
    private static final class Ticket<T> {final T value;final long issued;Ticket(T value,long issued){this.value=value;this.issued=issued;}}
    SourceTickets(){this(System::nanoTime);}
    SourceTickets(LongSupplier clock){this.clock=Objects.requireNonNull(clock);}
    private void purge(){long now=clock.getAsLong();live.values().removeIf(ticket->now-ticket.issued>=TTL);}
    synchronized UUID issue(T value)throws IOException{
        purge();if(live.size()>=LIMIT)throw new IOException("Source ticket cap");
        UUID id=UUID.randomUUID();live.put(id,new Ticket<>(Objects.requireNonNull(value),clock.getAsLong()));return id;
    }
    synchronized T take(UUID id)throws IOException{
        purge();Ticket<T> t=live.remove(id);if(t==null)throw new IOException("Expired source");return t.value;
    }
    synchronized void release(UUID id){live.remove(id);}
    synchronized void clear(){live.clear();}
}
