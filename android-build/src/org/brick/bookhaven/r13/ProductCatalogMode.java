package org.brick.bookhaven.r13;
/** Explicit candidate admission. Official package never auto-activates a new authority. */
final class ProductCatalogMode {
    static final String OFFICIAL="org.brick.bookhaven";
    static final String CANDIDATE=OFFICIAL+".refactorcandidate";
    static final String KEY="org.brick.bookhaven.CATALOG_AUTHORITY";
    static final String PACKAGE_KEY="org.brick.bookhaven.CATALOG_CANDIDATE_PACKAGE";
    static final String MARKER="native-candidate-v1";
    private ProductCatalogMode(){}
    static boolean required(String installed,String marker,String boundPackage){
        if(marker==null&&boundPackage==null)return false;
        if(!MARKER.equals(marker)||installed==null||!CANDIDATE.equals(installed)||!installed.equals(boundPackage))throw new IllegalStateException("CATALOG_ACTIVATION_DENIED");
        return true;
    }
}
