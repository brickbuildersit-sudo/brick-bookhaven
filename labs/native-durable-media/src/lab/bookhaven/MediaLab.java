package lab.bookhaven;

import java.io.*;
import java.nio.ByteBuffer;
import java.nio.channels.FileChannel;
import java.nio.channels.FileLock;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import java.util.function.BooleanSupplier;
import static java.nio.file.LinkOption.NOFOLLOW_LINKS;
import static java.nio.file.StandardOpenOption.*;

/** Synthetic lab only. No bridge, no production storage access, no deletion. */
public final class MediaLab {
    public static final int BUFFER = 64 * 1024;
    private static final long MIB = 1024L * 1024, HEADROOM = 8 * MIB;
    private static final Object JVM_LOCK = new Object();

    public static final class Entry {
        public final UUID id, generation;
        public final String hash, format;
        public final long size;
        public final int page;
        public Entry(UUID id, UUID generation, String hash, String format, long size, int page) {
            this.id = id; this.generation = generation; this.hash = hash;
            this.format = format; this.size = size; this.page = page;
        }
    }
    public static final class Intent {
        public final UUID generation, entry, prior;
        public final String hash, format;
        public final long size;
        public Intent(UUID generation, UUID entry, UUID prior, String hash, String format, long size) {
            this.generation = generation; this.entry = entry; this.prior = prior;
            this.hash = hash; this.format = format; this.size = size;
        }
    }
    public interface Catalog extends AutoCloseable {
        Entry entry(UUID id) throws IOException;
        List<Entry> entries() throws IOException;
        List<Intent> pending() throws IOException;
        /** A deletion receipt does not make absent bytes readable. Default denies any exception. */
        default boolean intentionallyCollected(Entry entry)throws IOException{return false;}
        /** Transaction at FULL synchronous; verifies expected generation and inserts intent. */
        void reserve(Intent intent) throws IOException;
        /** Confirm cancellation durably; cancelled intents are excluded from recovery. */
        void abandon(Intent intent) throws IOException;
        /** Transaction: compare intent+expected generation, insert media, switch ref, mark done. */
        void complete(Intent intent) throws IOException;
        @Override void close() throws IOException;
    }
    @FunctionalInterface public interface DirectorySync { void force(Path dir) throws IOException; }
    @FunctionalInterface public interface SpaceProbe { long available(Path dir) throws IOException; }
    @FunctionalInterface public interface Fault { void hit(String phase) throws IOException; }
    @FunctionalInterface public interface Work<T> { T run() throws IOException; }
    public interface Source { InputStream open() throws IOException; }
    private final Path root, media;
    private final Catalog db;
    private final DirectorySync sync;
    private final Fault fault;
    private final SpaceProbe space;
    public interface ProfilePolicy {
        long limit(String kind);
        void validate(Intent intent, Path file) throws IOException;
    }
    private final ProfilePolicy profiles;

    public MediaLab(Path root, Catalog db, DirectorySync sync, Fault fault) throws IOException {
        this(root, db, sync, fault, dir -> Files.getFileStore(dir).getUsableSpace());
    }
    public MediaLab(Path root, Catalog db, DirectorySync sync, Fault fault, SpaceProbe space) throws IOException {
        this(root,db,sync,fault,space,null);
    }
    public MediaLab(Path root,Catalog db,DirectorySync sync,Fault fault,SpaceProbe space,ProfilePolicy profiles)throws IOException {
        this.profiles=profiles;
        this.root = directory(root);
        this.media = directory(this.root.resolve("media"));
        this.db = Objects.requireNonNull(db); this.sync = Objects.requireNonNull(sync);
        this.fault = Objects.requireNonNull(fault); this.space = Objects.requireNonNull(space);
        this.sync.force(this.root);
    }
    private static Path directory(Path path) throws IOException {
        Path p = path.toAbsolutePath().normalize();
        Files.createDirectories(p);
        if (!Files.isDirectory(p, NOFOLLOW_LINKS) || !p.toRealPath().equals(p))
            throw new IOException("Lab requires private real directory");
        return p;
    }
    /** Same lock for DB bootstrap and media mutations. Process death releases it. */
    public static <T> T locked(Path root, Work<T> work) throws IOException {
        synchronized (JVM_LOCK) {
            Path dir = directory(root);
            try (FileChannel ch = FileChannel.open(dir.resolve("owner.lock"), CREATE, WRITE, NOFOLLOW_LINKS);
                 FileLock ignored = ch.lock()) {
                return work.run();
            }
        }
    }
    private Path staged(Intent i) { return media.resolve(i.generation + ".stage"); }
    private Path immutable(Intent i) { return immutable(i.generation); }
    private Path immutable(UUID generation) { return media.resolve(generation + ".bin"); }
    private void validate(String hash, String format, long size) throws IOException {
        long cap;
        switch (format) {
            case "pdf": cap = 64 * MIB; break;
            case "epub": cap = 25 * MIB; break;
            case "cbz": case "cbr": cap = 120 * MIB; break;
            case "txt": cap = 1_000_000; break;
            default: cap=profiles==null?0:profiles.limit(format); break;
        }
        if (size < 1 || size > cap || hash == null || !hash.matches("[0-9a-f]{64}"))
            throw new IOException("Invalid size or SHA-256");
    }
    private static MessageDigest digest() {
        try { return MessageDigest.getInstance("SHA-256"); }
        catch (NoSuchAlgorithmException impossible) { throw new AssertionError(impossible); }
    }
    private static String hex(byte[] bytes) {
        StringBuilder out = new StringBuilder(64);
        for (byte b : bytes) out.append(String.format(Locale.ROOT, "%02x", b & 255));
        return out.toString();
    }
    private static boolean valid(Path p, long size, String hash) throws IOException {
        if (!Files.isRegularFile(p, NOFOLLOW_LINKS) || Files.size(p) != size) return false;
        MessageDigest md = digest(); long count = 0;
        try (InputStream in = Files.newInputStream(p, READ, NOFOLLOW_LINKS)) {
            byte[] buf = new byte[BUFFER]; int n;
            while ((n = in.read(buf)) != -1) {
                count += n; if (count > size) return false; md.update(buf, 0, n);
            }
        }
        return count == size && hex(md.digest()).equals(hash);
    }
    private boolean readable(Entry e) throws IOException {
        return valid(immutable(e.generation), e.size, e.hash);
    }
    /** Status only, no mutation even when media is missing. */
    public Map<UUID, Boolean> audit() throws IOException {
        return locked(root, () -> {
            Map<UUID, Boolean> result = new LinkedHashMap<>();
            for (Entry e : db.entries()) result.put(e.id, !db.intentionallyCollected(e)&&readable(e));
            return result;
        });
    }
    /** Verify one exact reference under the same media lock, including full SHA-256.
     * Does not enumerate unrelated media or weaken the full catalog health check. */
    public boolean verifyEntry(UUID id,String format,String hash,long size)throws IOException{
        return locked(root,()->{
            Entry e=db.entry(id);
            return e!=null&&id.equals(e.id)&&format.equals(e.format)&&hash.equals(e.hash)&&size==e.size
                &&!db.intentionallyCollected(e)&&readable(e);
        });
    }
    private void requireHealthy() throws IOException {
        for (Entry e : db.entries()) {
            if(db.intentionallyCollected(e)){
                // Exact durable done receipt + confirmed absence; a reappeared file is corruption.
                if(!Files.notExists(immutable(e.generation),NOFOLLOW_LINKS))throw new IOException("Collected generation reappeared");
            }else if(!readable(e))throw new IOException("Read-only: missing or mismatched referenced media");
        }
    }
    public Entry importNew(UUID entry, String format, String expectedHash, long size, Source source,
                           BooleanSupplier cancelled) throws IOException {
        return locked(root, () -> {
            requireHealthy();
            if (db.entry(entry) != null) throw new IOException("Entry already exists");
            for (Intent previous : db.pending()) if (previous.entry.equals(entry))
                throw new IOException("Entry has a pending import; recover or use an explicit new identity");
            return stage(new Intent(UUID.randomUUID(), entry, null, expectedHash, format, size), source, cancelled);
        });
    }
    /** Explicit recovery only: exact previously-authorized bytes; preserve id and page. */
    public Entry repair(UUID entry, Source source, BooleanSupplier cancelled) throws IOException {
        return locked(root, () -> {
            Entry old = db.entry(entry);
            if (old == null || db.intentionallyCollected(old) || readable(old)) throw new IOException("No missing generation to repair");
            Intent pending=matchingRepair(old);
            if(pending!=null){
                verifyRepairSource(old,source,cancelled);
                String outcome=recoverOne(pending);
                if("committed".equals(outcome)){fault.hit("committed");return db.entry(entry);}
                if(!"quarantined-incomplete".equals(outcome))throw new IOException("Ambiguous pending repair: "+outcome);
                // The exact, incomplete generation remains on disk as evidence. Only its intent is abandoned.
                db.abandon(pending);
            }
            return stage(new Intent(UUID.randomUUID(), entry, old.generation, old.hash, old.format, old.size), source, cancelled);
        });
    }
    private Intent matchingRepair(Entry old)throws IOException{
        Intent match=null;
        for(Intent i:db.pending())if(i.entry.equals(old.id)){
            if(match!=null||!old.generation.equals(i.prior)||!old.hash.equals(i.hash)||!old.format.equals(i.format)||old.size!=i.size)throw new IOException("Ambiguous pending repair");
            match=i;
        }
        return match;
    }
    private static void verifyRepairSource(Entry old,Source source,BooleanSupplier cancelled)throws IOException{
        MessageDigest md=digest();long count=0;byte[] buffer=new byte[BUFFER];
        try(InputStream input=source.open()){
            int n;while((n=input.read(buffer))!=-1){checkCancelled(cancelled);if(n==0||n>old.size-count)throw new IOException("Repair source bounds");count+=n;md.update(buffer,0,n);}
        }
        checkCancelled(cancelled);if(count!=old.size||!old.hash.equals(hex(md.digest())))throw new IOException("Repair source mismatch");
    }
    private static final class Cancelled extends IOException {
        private static final long serialVersionUID=1L;
        Cancelled(){super("Cancelled");}
    }
    private static void checkCancelled(BooleanSupplier cancelled) throws Cancelled { if(cancelled.getAsBoolean())throw new Cancelled(); }
    private Entry stage(Intent i, Source source, BooleanSupplier cancelled) throws IOException {
        validate(i.hash, i.format, i.size);
        if (space.available(media) < i.size + HEADROOM)
            throw new IOException("Insufficient free space");
        checkCancelled(cancelled);
        db.reserve(i); fault.hit("reserved");
        try { copy(i, source, cancelled); checkCancelled(cancelled); }
        catch (Cancelled request) { db.abandon(i); throw request; }
        // After durable staging, cancellation no longer claims rollback; commit or recover.
        fault.hit("staged");
        publish(i); fault.hit("renamed");
        db.complete(i); fault.hit("committed");
        return db.entry(i.entry);
    }
    private void copy(Intent i, Source source, BooleanSupplier cancelled) throws IOException {
        MessageDigest md = digest(); byte[] buffer = new byte[BUFFER]; long total = 0;
        try (InputStream in = source.open();
             FileChannel out = FileChannel.open(staged(i), CREATE_NEW, WRITE, NOFOLLOW_LINKS)) {
            for (;;) {
                checkCancelled(cancelled);
                int n = in.read(buffer); if (n < 0) break;
                if (n == 0) throw new IOException("Input stopped making progress");
                if (n > i.size - total) throw new IOException("Input exceeds expected length");
                total += n; md.update(buffer, 0, n);
                ByteBuffer block = ByteBuffer.wrap(buffer, 0, n);
                while (block.hasRemaining()) out.write(block);
                fault.hit("chunk");
            }
            if (total != i.size || !hex(md.digest()).equals(i.hash))
                throw new IOException("Size or SHA-256 mismatch");
            out.force(true);
        }
    }
    private void publish(Intent i) throws IOException {
        if (!valid(staged(i), i.size, i.hash)) throw new IOException("Staged bytes invalid");
        if(profiles!=null&&profiles.limit(i.format)>0)profiles.validate(i,staged(i));
        if (Files.exists(immutable(i), NOFOLLOW_LINKS)) throw new IOException("Immutable generation collision");
        // Target absent inside exclusive lock; no normal rename or copy fallback.
        Files.move(staged(i), immutable(i), StandardCopyOption.ATOMIC_MOVE);
        fault.hit("rename-before-directory-sync");
        sync.force(media);
    }
    /** Recovery under lock. Incomplete, ambiguous, superseded intents remain quarantined. */
    public Map<UUID, String> recover() throws IOException {
        return locked(root, () -> {
            Map<UUID, String> result = new LinkedHashMap<>();
            for(Intent i:db.pending())try{result.put(i.generation,recoverOne(i));}
            catch(IOException|RuntimeException failure){result.put(i.generation,"quarantined-error");}
            return result;
        });
    }
    /** Caller already holds owner.lock; no cross-entry recovery during explicit repair. */
    private String recoverOne(Intent i)throws IOException{
        validate(i.hash,i.format,i.size);
        Entry current=db.entry(i.entry);
        if(i.prior==null?current!=null:current==null||!i.prior.equals(current.generation))return "quarantined-conflict";
        if(i.prior==null)requireHealthy();
        Path finalFile=immutable(i);
        if(Files.exists(finalFile,NOFOLLOW_LINKS)){
            if(Files.exists(staged(i),NOFOLLOW_LINKS)||!valid(finalFile,i.size,i.hash))return "quarantined-ambiguous";
            if(profiles!=null&&profiles.limit(i.format)>0)profiles.validate(i,finalFile);
            sync.force(media);
        }else if(valid(staged(i),i.size,i.hash)){
            try(FileChannel fd=FileChannel.open(staged(i),WRITE,NOFOLLOW_LINKS)){fd.force(true);}
            publish(i);
        }else return "quarantined-incomplete";
        db.complete(i);return "committed";
    }
    /** Desktop lab filesystem adapter. Android uses Os.fsync on directory fd. */
    public static void forceDirectory(Path p) throws IOException {
        try (FileChannel channel = FileChannel.open(p, READ)) { channel.force(true); }
    }
}
