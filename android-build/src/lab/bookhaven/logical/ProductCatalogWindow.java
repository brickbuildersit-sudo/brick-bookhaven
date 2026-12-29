package lab.bookhaven.logical;
import java.util.Objects;
import java.util.UUID;
/** One bounded, immutable, owner-revision-correlated catalog source window. */
public final class ProductCatalogWindow {
    public static final int MAX_WINDOW=512*1024;
    public static final long MAX_SAFE=9007199254740991L;
    public final String purpose;public final UUID handle;public final long revision,offset;private final byte[] bytes;
    public ProductCatalogWindow(String purpose,UUID handle,long revision,long offset,byte[] bytes){
        if(!validPurpose(purpose)||revision<0||revision>MAX_SAFE||offset<0||offset>MAX_SAFE||bytes==null||bytes.length<1||bytes.length>MAX_WINDOW||offset>MAX_SAFE-bytes.length)throw new IllegalArgumentException("Catalog window bounds");
        this.purpose=purpose;this.handle=Objects.requireNonNull(handle);this.revision=revision;this.offset=offset;this.bytes=bytes.clone();
    }
    public int length(){return bytes.length;}
    public byte[] payload(){return bytes.clone();}
    public static boolean validPurpose(String purpose){return "original".equals(purpose)||"transcript".equals(purpose)||"migration".equals(purpose)||"derived".equals(purpose)||"comicPage".equals(purpose)||"cover".equals(purpose);}
}
