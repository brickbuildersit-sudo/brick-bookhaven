package lab.bookhaven.logical;
import java.io.IOException;
import java.nio.file.Path;
import lab.bookhaven.MediaLab;
/** Combined explicit product derived profile, reusing the existing typed CBR validator. */
public final class ProductMediaPolicy implements MediaLab.ProfilePolicy {
    private final CbrPackPolicy existing=new CbrPackPolicy();
    private final java.util.function.BooleanSupplier cancelled;
    public ProductMediaPolicy(java.util.function.BooleanSupplier cancelled){this.cancelled=java.util.Objects.requireNonNull(cancelled);}
    @Override public long limit(String kind){return ProductLegacyDerivedV2.KIND.equals(kind)?ProductLegacyDerivedV2.MAX_SIZE:java.util.Arrays.asList("pdf","txt","cbz","cbr","epub").contains(kind)?ProfileLimits.maxBytes(kind):existing.limit(kind);}
    @Override public void validate(MediaLab.Intent intent,Path path)throws IOException{
        if(cancelled.getAsBoolean())throw new IOException("Product media validation cancelled");
        if(ProductLegacyDerivedV2.KIND.equals(intent.format)){ProductLegacyDerivedV2.validate(path,cancelled);return;}
        if(java.util.Arrays.asList("pdf","txt","cbz","cbr","epub").contains(intent.format)){ProductOriginalPolicy.validate(path,intent.format,cancelled);return;}
        existing.validate(intent,path);if(cancelled.getAsBoolean())throw new IOException("Product media validation cancelled");
    }
}
