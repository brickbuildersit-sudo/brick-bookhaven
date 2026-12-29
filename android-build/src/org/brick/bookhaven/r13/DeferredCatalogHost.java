package org.brick.bookhaven.r13;

import java.io.IOException;
import java.util.UUID;
import java.util.concurrent.Callable;
import lab.bookhaven.logical.ProductCatalogTransport;
import lab.bookhaven.logical.ProductCatalogWindow;
import org.json.JSONArray;

/** Open the single catalog/database on its message worker, never on Android UI.
 * A concurrent document retirement wins before any returned operation is delivered. */
final class DeferredCatalogHost implements ProductCatalogTransport {
    private final Callable<ProductCatalogTransport> factory;
    private final ProductCatalogPicker picker;private final ProductMigrationConsent consent;
    private volatile boolean revoked;
    private ProductCatalogTransport active;
    DeferredCatalogHost(Callable<ProductCatalogTransport> factory,ProductCatalogPicker picker,ProductMigrationConsent consent){this.factory=java.util.Objects.requireNonNull(factory);this.picker=java.util.Objects.requireNonNull(picker);this.consent=java.util.Objects.requireNonNull(consent);}
    private ProductCatalogTransport existing(){synchronized(this){return active;}}
    private ProductCatalogTransport owner()throws Exception{
        ProductCatalogTransport current=existing();if(revoked)throw new IOException("Catalog retired");if(current!=null)return current;
        ProductCatalogTransport created=factory.call();boolean admitted;
        synchronized(this){admitted=!revoked;if(admitted)active=created;}
        if(!admitted){created.revokeDocument();created.close();throw new IOException("Catalog retired");}return created;
    }
    private static org.json.JSONObject status(ProductCatalogTransport current)throws Exception{return (org.json.JSONObject)current.invoke("catalogStatus",new JSONArray());}
    private static void active(ProductCatalogTransport current)throws Exception{if(!"ACTIVE".equals(status(current).optString("mode")))throw new IOException("Catalog authority inactive");}
    private static long number(Object value,long min)throws IOException{if(!(value instanceof Number))throw new IOException("Integer");double n=((Number)value).doubleValue();if(!Double.isFinite(n)||n<min||n>ProductCatalogWindow.MAX_SAFE||n!=Math.rint(n))throw new IOException("Integer");return (long)n;}
    private static UUID uuid(Object value)throws IOException{if(!(value instanceof String))throw new IOException("UUID");UUID id=UUID.fromString((String)value);if(!id.toString().equals(value))throw new IOException("UUID");return id;}
    private Object pickLocal(ProductCatalogTransport current,String operation,JSONArray args)throws Exception{
        active(current);if("catalogPickLocal".equals(operation)){if(args.length()!=0)throw new IOException("Picker arity");return picker.pick();}
        if(args.length()!=2)throw new IOException("Picker arity");return picker.stage(uuid(args.get(0)),number(args.get(1),1));
    }
    private Object coverOperation(ProductCatalogTransport current,JSONArray args)throws Exception{
        active(current);if(args.length()!=4)throw new IOException("Cover arity");long rev=number(args.get(0),0);UUID entry=uuid(args.get(1)),inc=uuid(args.get(2));String role=args.getString(3);if(!ProductCoverAdmission.validRole(role))throw new IOException("Cover role");
        current.invoke("catalogBookMetadata",new JSONArray().put(rev).put(entry.toString()).put(inc.toString()));return picker.pickCover(rev,entry,inc,role);
    }
    public Object invoke(String operation,JSONArray args)throws Exception{
        ProductCatalogTransport current=owner();
        if("catalogAuthorizeMigration".equals(operation))return consent.ask(args,status(current));
        if("catalogMigrationCommit".equals(operation)){if(!consent.beginCommit(args))throw new IOException("Migration consent missing");try{return current.invoke(operation,args);}finally{consent.consume();}}
        if("catalogPickCover".equals(operation))return coverOperation(current,args);
        if("catalogPickLocal".equals(operation)||"catalogStageLocal".equals(operation))return pickLocal(current,operation,args);
        return current.invoke(operation,args);
    }
    public ProductCatalogWindow readWindow(String purpose,UUID handle,long revision,long offset,int count)throws Exception{return owner().readWindow(purpose,handle,revision,offset,count);}
    public boolean deliverWindow(ProductCatalogWindow window,Runnable post){ProductCatalogTransport current=existing();return !revoked&&current!=null&&current.deliverWindow(window,post);}
    public void retireWindow(ProductCatalogWindow window){ProductCatalogTransport current=existing();if(current!=null)current.retireWindow(window);}
    public Object appendWindow(ProductCatalogWindow window)throws Exception{return owner().appendWindow(window);}
    public void revokeDocument(){picker.revoke();consent.revoke();ProductCatalogTransport current;synchronized(this){revoked=true;current=active;}if(current!=null)current.revokeDocument();}
    public void close()throws Exception{revokeDocument();ProductCatalogTransport current;synchronized(this){current=active;active=null;}if(current!=null)current.close();}
}
