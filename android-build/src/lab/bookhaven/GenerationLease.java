package lab.bookhaven;

import java.io.IOException;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.file.*;
import java.util.UUID;
import java.util.HashSet;
import java.util.Set;
import static java.nio.file.StandardOpenOption.*;
import static java.nio.file.LinkOption.NOFOLLOW_LINKS;

/** Persistent lock inode per immutable generation. Never unlink lease files.
 * Shared readers and exclusive collection are cross-process kernel locks.
 * Same-JVM overlap fails closed instead of weakening exclusion. */
public final class GenerationLease implements AutoCloseable {
    private static final Set<Path> LOCAL=new HashSet<>();
    private final Path path;private boolean closed;
    private final FileChannel channel;
    private final FileLock lock;
    private GenerationLease(Path path,FileChannel channel,FileLock lock){this.path=path;this.channel=channel;this.lock=lock;}
    public static GenerationLease acquire(Path root,UUID generation,boolean reader)throws IOException{
        Path dir=root.resolve("generation-leases");
        Files.createDirectories(dir);
        if(!Files.isDirectory(dir,NOFOLLOW_LINKS))throw new IOException("Lease directory denied");
        Path path=dir.toRealPath(NOFOLLOW_LINKS).resolve(generation+".lock");
        // Never open then close a second channel to the same file in this JVM.
        // POSIX may release existing process locks on another fd close.
        synchronized(LOCAL){if(!LOCAL.add(path))throw new IOException("Local generation busy");}
        FileChannel ch=null;
        try{
            ch=FileChannel.open(path,CREATE,READ,WRITE,NOFOLLOW_LINKS);
            FileLock held=ch.tryLock(0,Long.MAX_VALUE,reader);
            if(held==null)throw new IOException("Generation busy");
            return new GenerationLease(path,ch,held);
        }catch(IOException|RuntimeException error){
            try{if(ch!=null)ch.close();}finally{synchronized(LOCAL){LOCAL.remove(path);}}
            throw new IOException("Generation lease unavailable",error);
        }
    }
    @Override public synchronized void close()throws IOException{if(closed)return;closed=true;try{lock.release();}finally{try{channel.close();}finally{synchronized(LOCAL){LOCAL.remove(path);}}}}
}
