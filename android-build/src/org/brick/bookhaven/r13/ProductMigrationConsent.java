package org.brick.bookhaven.r13;
import android.app.Activity;
import android.app.AlertDialog;
import java.util.UUID;
import java.util.concurrent.*;
import java.util.function.BooleanSupplier;
import org.json.*;
/** Explicit, document-scoped native consent; renderer cannot commit another export. */
final class ProductMigrationConsent {
    private final Activity activity;private final UUID navigation;private final BooleanSupplier current;
    private volatile Consent consent;private volatile boolean closed,committing;
    private volatile CompletableFuture<Boolean> pending;private volatile AlertDialog dialog;
    private static final class Consent {
        final String export,browser;final long issued=System.nanoTime();
        Consent(String e,String b){export=e;browser=b;}
        boolean matches(String e,String b){return export.equals(e)&&browser.equals(b);}
        boolean fresh(){return System.nanoTime()-issued<60_000_000_000L;}
    }
    ProductMigrationConsent(Activity activity,UUID navigation,BooleanSupplier current){this.activity=activity;this.navigation=navigation;this.current=current;}
    private boolean live(){return !closed&&current.getAsBoolean();}
    private static String digest(JSONArray a,int index)throws Exception{Object value=a.get(index);if(!(value instanceof String)||!((String)value).matches("[0-9a-f]{64}"))throw new IllegalArgumentException("digest");return (String)value;}
    Object ask(JSONArray args,JSONObject state)throws Exception{
        if(!live()||args.length()!=2||!"SHADOW".equals(state.optString("mode"))||state.optInt("pending",-1)!=0)throw new IllegalStateException("migration state");
        String e=digest(args,0),b=digest(args,1);consume();CompletableFuture<Boolean> wait=new CompletableFuture<>();pending=wait;
        activity.runOnUiThread(()->show(wait,state.optInt("books",0)));
        boolean approved=false;
        try{approved=wait.get(120,TimeUnit.SECONDS)&&live();}finally{pending=null;activity.runOnUiThread(this::dismiss);}
        if(approved)consent=new Consent(e,b);
        return new JSONObject().put("authorized",approved);
    }
    private void show(CompletableFuture<Boolean> wait,int count){
        if(!live()||pending!=wait){wait.complete(false);return;}
        dialog=new AlertDialog.Builder(activity).setTitle("Confirmar biblioteca").setMessage("Se verificaron los datos de "+count+" libro(s) en esta versión de prueba. ¿Confirmas migrar la biblioteca?").setPositiveButton("Confirmar",(d,w)->wait.complete(true)).setNegativeButton("Cancelar",(d,w)->wait.complete(false)).setOnCancelListener(d->wait.complete(false)).create();
        dialog.setOnDismissListener(d->wait.complete(false));dialog.show();
    }
    private void dismiss(){AlertDialog d=dialog;dialog=null;if(d!=null)d.dismiss();}
    boolean beginCommit(JSONArray args)throws Exception{Consent c=consent;if(!live()||c==null||!c.fresh()||args.length()!=2||!c.matches(digest(args,0),digest(args,1)))return false;committing=true;return true;}
    boolean authorized(UUID doc,String e,String b){Consent c=consent;return live()&&navigation.equals(doc)&&c!=null&&c.matches(e,b)&&(committing||c.fresh());}
    void consume(){consent=null;committing=false;}
    void revoke(){closed=true;consume();CompletableFuture<Boolean> p=pending;if(p!=null)p.complete(false);activity.runOnUiThread(this::dismiss);}
}
