package lab.bookhaven.logical;
public final class ProfileLimits {
    private static final long MIB=1024L*1024;
    private ProfileLimits(){}
    public static long maxBytes(String kind){
        switch(kind){case "pdf":return 64*MIB;case "epub":return 25*MIB;case "cbz":case "cbr":return 120*MIB;case "txt":return 1_000_000;case "image/png":case "image/jpeg":return 8*MIB;case "application/json":return 4*MIB;case "application/x-bh-legacy":return 512*1024;default:return 0;}
    }
}
