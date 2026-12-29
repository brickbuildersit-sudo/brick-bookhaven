package lab.bookhaven.logical;

import java.io.*;
import java.nio.file.*;
import java.security.*;
import java.util.UUID;
import java.util.Objects;
import java.util.function.BooleanSupplier;
import lab.bookhaven.MediaLab;
import static lab.bookhaven.logical.LogicalRepository.Ref;

/** Single bounded app-private staged migration file. Never accepts a renderer path or raw FD.
 * Interrupted or bad uploads do not advance authority; exact original may be staged again. */
public final class ProductMigrationUpload implements AutoCloseable {
    public final UUID handle=UUID.randomUUID();
    public final long revision;
    private final Ref ref;private final Path file;private final MessageDigest digest;private final BooleanSupplier current;
    private FileOutputStream stream;
    private long received;private boolean sealed,consumed;
    public ProductMigrationUpload(Path privateRoot,Ref ref,long revision,BooleanSupplier current)throws IOException{
        this.ref=Objects.requireNonNull(ref);this.current=Objects.requireNonNull(current);this.revision=revision;
        if(revision<0||revision>ProductCatalogWindow.MAX_SAFE||!current.getAsBoolean())throw new IOException("Migration owner");
        Files.createDirectories(privateRoot);
        if(!Files.isDirectory(privateRoot,LinkOption.NOFOLLOW_LINKS))throw new IOException("Migration directory");
        file=privateRoot.resolve(handle+".stage");
        try{digest=MessageDigest.getInstance("SHA-256");}catch(NoSuchAlgorithmException impossible){throw new IOException(impossible);}
        Files.createFile(file);try{stream=new FileOutputStream(file.toFile(),false);}catch(IOException e){Files.deleteIfExists(file);throw e;}
    }
    public long append(ProductCatalogWindow window)throws IOException{
        if(!current.getAsBoolean()||sealed||stream==null||!"migration".equals(window.purpose)||!handle.equals(window.handle)||window.revision!=revision||window.offset!=received||received>ref.size-window.length())throw new IOException("Migration window denied");
        byte[] bytes=window.payload();try{stream.write(bytes);stream.getFD().sync();digest.update(bytes);received+=bytes.length;}
        catch(IOException failure){close();throw failure;}
        if(!current.getAsBoolean()){close();throw new IOException("Migration revoked");}return received;
    }
    public MediaLab.Source finish()throws IOException{
        if(!current.getAsBoolean()||sealed||stream==null||received!=ref.size)throw new IOException("Incomplete migration media");
        stream.getFD().sync();stream.close();stream=null;
        StringBuilder hex=new StringBuilder(64);for(byte b:digest.digest())hex.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
        if(!ref.sha.equals(hex.toString())||Files.size(file)!=ref.size||!current.getAsBoolean()){close();throw new IOException("Migration hash/owner mismatch");}
        sealed=true;
        return ()->{if(!sealed||consumed||!current.getAsBoolean())throw new IOException("Migration source denied");consumed=true;return Files.newInputStream(file,StandardOpenOption.READ,LinkOption.NOFOLLOW_LINKS);};
    }
    @Override public void close()throws IOException{
        sealed=false;try{if(stream!=null){stream.close();stream=null;}}finally{Files.deleteIfExists(file);}
    }
}
