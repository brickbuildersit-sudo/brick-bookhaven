package org.brick.bookhaven.r13;

import java.util.HashMap;
import java.util.Map;
import java.util.function.IntConsumer;
import java.util.function.IntSupplier;

/** Process-local terminal result routing. No exported component, broadcast or IPC. */
final class UpdateCompletionBus {
    private static final Map<String,Entry> callbacks=new HashMap<>();
    private static final class Entry {
        final IntSupplier session;
        final IntConsumer complete;
        Entry(IntSupplier session,IntConsumer complete){this.session=session;this.complete=complete;}
    }
    private UpdateCompletionBus(){}
    static synchronized void register(String action,IntSupplier session,IntConsumer complete){
        if(action==null||session==null||complete==null)throw new IllegalArgumentException("UPDATE_RESULT_CHANNEL");
        callbacks.put(action,new Entry(session,complete));
    }
    static synchronized void unregister(String action){callbacks.remove(action);}
    static boolean deliver(String action,int session,int status){
        Entry entry;
        synchronized(UpdateCompletionBus.class){
            entry=callbacks.get(action);
            if(entry==null||session<0||entry.session.getAsInt()!=session)return false;
            // Consume before callback so replay does not repeat side effects.
            callbacks.remove(action);
        }
        entry.complete.accept(status);
        return true;
    }
}
