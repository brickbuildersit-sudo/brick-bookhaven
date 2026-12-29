package lab.bookhaven;

import java.util.Objects;
import java.util.UUID;

/** Immutable physical collection proof; no caller-provided filesystem path. */
public final class GcIntent {
    public final UUID removal,owner,incarnation,media,generation;
    public final String receiptDigest,hash,kind;
    public final long after,size;
    public GcIntent(UUID removal,UUID owner,UUID incarnation,long after,String receiptDigest,MediaLab.Entry entry){
        this.removal=Objects.requireNonNull(removal);this.owner=Objects.requireNonNull(owner);this.incarnation=Objects.requireNonNull(incarnation);
        if(after<1||!receiptDigest.matches("[0-9a-f]{64}"))throw new IllegalArgumentException("GC receipt");
        this.after=after;this.receiptDigest=receiptDigest;media=entry.id;generation=entry.generation;hash=entry.hash;kind=entry.format;size=entry.size;
    }
    public boolean matches(GcIntent other){return other!=null&&removal.equals(other.removal)&&owner.equals(other.owner)&&incarnation.equals(other.incarnation)&&after==other.after&&receiptDigest.equals(other.receiptDigest)&&media.equals(other.media)&&generation.equals(other.generation)&&hash.equals(other.hash)&&kind.equals(other.kind)&&size==other.size;}
}
