package lab.bookhaven.logical;
import java.io.*;
import java.nio.file.Path;
import java.util.*;
import java.util.function.BooleanSupplier;
/** Injected native isolated worker; never exposed to renderer. */
public interface CbrPackPreparer {
    final class Prepared{
        public final Path file;public final CbrPack.Built built;public final Map<String,String> comicInfo;
        public Prepared(Path file,CbrPack.Built built){this(file,built,Collections.emptyMap());}
        public Prepared(Path file,CbrPack.Built built,Map<String,String> comicInfo){
            this.file=Objects.requireNonNull(file);this.built=Objects.requireNonNull(built);
            Map<String,String> fields=new LinkedHashMap<>(Objects.requireNonNull(comicInfo));
            for(Map.Entry<String,String> field:fields.entrySet())if(!Arrays.asList("title","series","number","volume","writer","manga").contains(field.getKey())||field.getValue()==null||field.getValue().length()>140)throw new IllegalArgumentException("ComicInfo field");
            this.comicInfo=Collections.unmodifiableMap(fields);
        }
    }
    Prepared prepare(FileInputStream selected,CbrPack.Source source,BooleanSupplier cancelled)throws IOException;
}
