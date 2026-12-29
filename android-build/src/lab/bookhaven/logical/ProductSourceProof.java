package lab.bookhaven.logical;
import java.io.*;
import java.util.function.BooleanSupplier;
/** Reuse canonical raw/fingerprint computation for native acquisitions; no parallel digest algorithm. */
public final class ProductSourceProof {
    public final long size;public final String rawSha,fingerprint;
    private ProductSourceProof(SourceProof p){size=p.size;rawSha=p.rawSha;fingerprint=p.fingerprint;}
    public static ProductSourceProof read(File file,long expected,BooleanSupplier live)throws IOException{
        if(file.length()!=expected||expected<=0)throw new IOException("Source size");
        try(InputStream in=new FileInputStream(file)){SourceProof proof=SourceProof.read(in,expected,()->!live.getAsBoolean());if(proof.size!=expected)throw new IOException("Source changed");return new ProductSourceProof(proof);}
    }
}
