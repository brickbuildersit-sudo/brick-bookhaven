package lab.bookhaven.logical;
import java.io.*;
import java.nio.file.Path;
import java.util.function.BooleanSupplier;
/** Injected native isolated worker; never exposed to renderer. */
public interface CbrPackPreparer {
    final class Prepared{
        public final Path file;public final CbrPack.Built built;
        public Prepared(Path file,CbrPack.Built built){this.file=file;this.built=built;}
    }
    Prepared prepare(FileInputStream selected,CbrPack.Source source,BooleanSupplier cancelled)throws IOException;
}
