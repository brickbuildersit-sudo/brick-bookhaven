package org.brick.bookhaven.r13;
/** Synthetic-only immutable launch enum. No production service or actual network access. */
final class FixtureConstraints {
    private final String mode;
    FixtureConstraints(String mode){
        if(!("wifi".equals(mode)||"other".equals(mode)||"offline".equals(mode)||"low_space".equals(mode)))throw new IllegalArgumentException("FIXTURE_MODE_DENIED");
        this.mode=mode;
    }
    String network(){return "low_space".equals(mode)?"wifi":mode;}
    long bytes(){return "low_space".equals(mode)?0:32L*1024*1024;}
    boolean available(){return !"offline".equals(mode);}
    boolean wifi(){return "wifi".equals(network());}
}
