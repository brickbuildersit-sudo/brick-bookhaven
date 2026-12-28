package org.brick.bookhaven.r13;

import android.content.Context;
import android.graphics.Canvas;
import android.os.SystemClock;
import android.webkit.WebView;
import java.util.UUID;
import java.util.function.Consumer;

/** Synthetic lab only. Confirm DOM visual-state callback and a subsequent actual
 * WebView draw-return before admitting the read. No media/token authority. */
final class GraphicTransitionWebView extends WebView {
    private static final long WINDOW_MS=5000;
    private Pending pending;
    private long sequence;
    private static final class Pending {
        final UUID token; final long id,deadline; final Consumer<Boolean> callback;
        boolean visual,posted;
        Pending(UUID token,long id,Consumer<Boolean> callback){
            this.token=token;this.id=id;this.callback=callback;
            deadline=SystemClock.uptimeMillis()+WINDOW_MS;
        }
    }
    GraphicTransitionWebView(Context context){super(context);}
    boolean begin(UUID token,Consumer<Boolean> reply){
        if(pending!=null)return false;
        Pending p=new Pending(token,++sequence,reply);pending=p;
        postDelayed(()->finish(p,false),WINDOW_MS);
        try{
            postVisualStateCallback(p.id,new VisualStateCallback(){
                @Override public void onComplete(long id){
                    if(pending!=p||id!=p.id)return;
                    if(expired(p)){finish(p,false);return;}
                    p.visual=true;invalidate();
                }
            });
            return true;
        }catch(RuntimeException failure){finish(p,false);return true;}
    }
    boolean cancel(UUID token){
        Pending p=pending;if(p==null||!p.token.equals(token))return false;
        finish(p,false);return true;
    }
    void retire(){if(pending!=null)finish(pending,false);}
    private static boolean expired(Pending p){return SystemClock.uptimeMillis()>=p.deadline;}
    private void finish(Pending p,boolean drawn){
        if(pending!=p)return;pending=null;p.callback.accept(drawn&&!expired(p));
    }
    @Override protected void onDraw(Canvas canvas){
        super.onDraw(canvas);
        Pending p=pending;if(p==null||!p.visual||p.posted)return;
        p.posted=true;
        // Post after draw return so the enclosing traversal can finish.
        post(()->finish(p,true));
    }
}
