package org.brick.bookhaven.r13;

/** Bounded generation-specific preview capability. */
final class PreviewRange {
        final String id;final long total;final int generation;long consumed=0;int requests=0;
        PreviewRange(String id,long total,int generation){this.id=id;this.total=total;this.generation=generation;}
        synchronized boolean reserve(long n){if(n<=0||n>OriginalDriveClient.MAX_RANGE||requests>=256||consumed+n>64L*1024*1024)return false;requests++;consumed+=n;return true;}
    }
