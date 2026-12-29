package org.brick.bookhaven.r13;
/** A typed document has exactly one canonical URL and one lifetime. */
final class ProductNavigationEpoch {
    enum Start { FIRST, RELOAD, DENIED }
    private final String canonical;private boolean started,retired;
    ProductNavigationEpoch(String canonical){if(canonical==null||canonical.isEmpty())throw new IllegalArgumentException("canonical");this.canonical=canonical;}
    boolean allows(String url){return !retired&&canonical.equals(url);}
    Start start(String url){if(!allows(url)){retired=true;return Start.DENIED;}if(started){retired=true;return Start.RELOAD;}started=true;return Start.FIRST;}
    boolean trusted(String url){return started&&allows(url);}
    void retire(){retired=true;}
}
