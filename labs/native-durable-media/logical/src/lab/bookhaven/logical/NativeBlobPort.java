package lab.bookhaven.logical;
import lab.bookhaven.MediaLab;
import lab.bookhaven.AndroidCatalog;
import java.io.*;
import java.nio.channels.*;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.*;
import static lab.bookhaven.logical.LogicalRepository.*;

/** Existing native MediaLab source-file authority. Deliberately refuses unsupported
 * derived asset profiles until their proper typed bounds/storage are implemented.
 */
public final class NativeBlobPort implements Blobs {
    private final Path root;private final AndroidCatalog db;private final MediaLab engine;
    private final boolean derived;private final java.util.function.BooleanSupplier cancelled;
    public NativeBlobPort(Path root,AndroidCatalog db)throws IOException{this(root,db,null,p->{},()->false);}
    public NativeBlobPort(Path root,AndroidCatalog db,MediaLab.ProfilePolicy policy,MediaLab.Fault fault,java.util.function.BooleanSupplier cancelled)throws IOException{
        this.root=root;this.db=db;this.derived=policy!=null;this.cancelled=cancelled;
        engine=new MediaLab(root,db,AndroidCatalog::forceDirectory,fault,AndroidCatalog::availableSpace,policy);
    }
    private void supported(Ref ref)throws IOException{if(!Arrays.asList("pdf","epub","cbz","cbr","txt").contains(ref.kind)&&!derived)throw new IOException("Derived media profile not enabled");}
    private static boolean exact(MediaLab.Entry e,Ref r){return e!=null&&e.id.equals(r.id)&&e.hash.equals(r.sha)&&e.format.equals(r.kind)&&e.size==r.size;}
    @Override public boolean verify(Ref ref)throws IOException{supported(ref);MediaLab.Entry e=db.entry(ref.id);return exact(e,ref)&&Boolean.TRUE.equals(engine.audit().get(ref.id));}
    @Override public void ingest(Ref ref,MediaLab.Source source)throws IOException{
        supported(ref);Map<UUID,String> recovered=engine.recover();MediaLab.Entry existing=db.entry(ref.id);
        if(existing!=null){if(!exact(existing,ref))throw new IOException("Conflicting native media identity");if(!verify(ref))throw new IOException("Explicit repair required");return;}
        // Explicit replay of the same expected hash can abandon a proven incomplete intent, never delete bytes.
        MediaLab.locked(root,()->{
            for(MediaLab.Intent i:db.pending())if(i.entry.equals(ref.id)){
                if(!i.hash.equals(ref.sha)||!i.format.equals(ref.kind)||i.size!=ref.size||i.prior!=null||!"quarantined-incomplete".equals(recovered.get(i.generation)))throw new IOException("Ambiguous prior source intent");
                db.abandon(i);
            }
            return null;
        });
        MediaLab.Entry added=engine.importNew(ref.id,ref.kind,ref.sha,ref.size,source,cancelled);
        if(!exact(added,ref))throw new IOException("Native receipt mismatch");
    }
    @Override public void repair(Ref ref,MediaLab.Source source)throws IOException{
        supported(ref);if(!exact(db.entry(ref.id),ref))throw new IOException("No exact stored identity");
        if(!exact(engine.repair(ref.id,source,cancelled),ref))throw new IOException("Repair receipt mismatch");
    }
    @Override public InputStream range(Ref ref,long start,long length)throws IOException{
        supported(ref);if(start<0||length<1||length>MAX_RANGE||start>ref.size-length)throw new IOException("Range bounds");
        // Verified immutable generation under the same lock. No GC/deletion exists, so opened fd stays valid.
        return MediaLab.locked(root,()->{
            MediaLab.Entry e=db.entry(ref.id);if(!exact(e,ref))throw new IOException("No exact media");
            Path p=root.resolve("media").resolve(e.generation+".bin");
            if(!Files.isRegularFile(p,LinkOption.NOFOLLOW_LINKS)||Files.size(p)!=ref.size)throw new IOException("Missing file");
            FileChannel ch=FileChannel.open(p,StandardOpenOption.READ,LinkOption.NOFOLLOW_LINKS);
            try{
                MessageDigest md=MessageDigest.getInstance("SHA-256");java.nio.ByteBuffer b=java.nio.ByteBuffer.allocate(MediaLab.BUFFER);
                while(ch.read(b)!=-1){b.flip();md.update(b);b.clear();}
                StringBuilder sha=new StringBuilder();for(byte v:md.digest())sha.append(String.format(Locale.ROOT,"%02x",v&255));
                if(!ref.sha.equals(sha.toString())||ch.size()!=ref.size)throw new IOException("Hash changed");
                ch.position(start);InputStream in=Channels.newInputStream(ch);
                return new FilterInputStream(in){long remaining=length;
                    @Override public int read()throws IOException{if(remaining==0)return -1;int v=super.read();if(v<0)throw new EOFException();remaining--;return v;}
                    @Override public int read(byte[] out,int off,int len)throws IOException{if(len==0)return 0;if(remaining==0)return -1;int n=super.read(out,off,(int)Math.min(remaining,len));if(n<0)throw new EOFException();remaining-=n;return n;}
                };
            }catch(Exception failure){ch.close();throw new IOException("Range unavailable",failure);}
        });
    }
}
