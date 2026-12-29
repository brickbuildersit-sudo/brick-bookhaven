package org.brick.bookhaven.r13;

import java.util.function.*;

/** Bounded generation-specific preview capability. */
final class PreviewRange {
        final String id;final long total;final int generation;long consumed=0;int requests=0;
        private final LongSupplier clock;private final long issued;
        PreviewRange(String id,long total,int generation){this(id,total,generation,System::nanoTime);}
        PreviewRange(String id,long total,int generation,LongSupplier clock){this.id=id;this.total=total;this.generation=generation;this.clock=clock;issued=clock.getAsLong();}
        boolean current(IntSupplier now,BooleanSupplier destroyed){return !destroyed.getAsBoolean()&&generation==now.getAsInt()&&clock.getAsLong()-issued<120000000000L;}
        synchronized boolean reserve(long n){if(clock.getAsLong()-issued>=120000000000L||n<=0||n>OriginalDriveClient.MAX_RANGE||requests>=256||consumed+n>64L*1024*1024)return false;requests++;consumed+=n;return true;}
    }
