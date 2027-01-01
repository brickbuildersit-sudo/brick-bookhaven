package org.brick.bookhaven.r13;
/** The official package must explicitly activate the product authority; synthetic QA remains separate. */
public final class ProductCatalogMode {
    public static final String OFFICIAL="org.brick.bookhaven";
    static final String CANDIDATE=OFFICIAL+".refactorcandidate";
    public static final String KEY="org.brick.bookhaven.CATALOG_AUTHORITY";
    public static final String PACKAGE_KEY="org.brick.bookhaven.CATALOG_CANDIDATE_PACKAGE";
    static final String MARKER="native-candidate-v1";
    static final String PRODUCT_MARKER="native-product-v1";
    private ProductCatalogMode(){}
    public static boolean required(String installed,String marker,String boundPackage){
        if(OFFICIAL.equals(installed)){
            if(!PRODUCT_MARKER.equals(marker)||!installed.equals(boundPackage))
                throw new IllegalStateException("CATALOG_ACTIVATION_DENIED");
            return true;
        }
        if(marker==null&&boundPackage==null)return false;
        if(!MARKER.equals(marker)||installed==null||!CANDIDATE.equals(installed)||!installed.equals(boundPackage))
            throw new IllegalStateException("CATALOG_ACTIVATION_DENIED");
        return true;
    }
}
