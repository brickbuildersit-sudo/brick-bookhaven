package lab.bookhaven;

import java.io.IOException;
import java.nio.channels.*;
import java.nio.file.*;
import static java.nio.file.StandardOpenOption.*;
import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

/** One authority process-wide/cross-process boundary. Always before MediaLab
 * owner.lock and then generation lease. No lock stealing or elapsed-time GC. */
public final class LogicalOperationLock {
    private static final Object JVM_LOCK=new Object();
    private static final ThreadLocal<Path> HELD=new ThreadLocal<>();
    private static final ThreadLocal<Object> TOKEN=new ThreadLocal<>();
    private LogicalOperationLock(){}
    @FunctionalInterface public interface Work<T>{T run()throws Exception;}
    public static void assertHeld(Path root)throws IOException{if(!root.toRealPath(NOFOLLOW_LINKS).equals(HELD.get()))throw new IOException("Logical authority lock required");}
    public static Object token(){return TOKEN.get();}
    public static void assertHeld(Path root,Object token)throws IOException{assertHeld(root);if(token==null||token!=TOKEN.get())throw new IOException("Stale logical lock witness");}
    public static <T> T run(Path root,Work<T> work)throws Exception{
        if(HELD.get()!=null)throw new IOException("Nested logical authority");
        synchronized(JVM_LOCK){
            Files.createDirectories(root);
            if(!Files.isDirectory(root,NOFOLLOW_LINKS))throw new IOException("Invalid logical authority");
            try(FileChannel ch=FileChannel.open(root.resolve("logical-owner.lock"),CREATE,WRITE,NOFOLLOW_LINKS);
                FileLock held=ch.lock()){
                HELD.set(root.toRealPath(NOFOLLOW_LINKS));TOKEN.set(new Object());try{return work.run();}finally{TOKEN.remove();HELD.remove();}
            }
        }
    }
}
