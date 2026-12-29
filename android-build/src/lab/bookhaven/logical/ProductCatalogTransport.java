package lab.bookhaven.logical;
import java.util.UUID;
import org.json.JSONArray;
/** Single document-bound native catalog authority. No JavaScript path or file descriptor. */
public interface ProductCatalogTransport extends AutoCloseable {
    Object invoke(String operation,JSONArray args)throws Exception;
    ProductCatalogWindow readWindow(String purpose,UUID handle,long revision,long offset,int count)throws Exception;
    boolean deliverWindow(ProductCatalogWindow window,Runnable post);
    Object appendWindow(ProductCatalogWindow window)throws Exception;
    default void retireWindow(ProductCatalogWindow window){revokeDocument();}
    /** Invalidate authority synchronously; cleanup belongs to close on the serial worker. */
    void revokeDocument();
    @Override void close()throws Exception;
}
