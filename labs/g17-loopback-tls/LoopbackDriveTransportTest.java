package lab.bookhaven.logical;
import java.io.*;
import java.nio.file.*;
import java.net.*;
import java.util.Arrays;
import java.util.concurrent.atomic.AtomicInteger;
final class LoopbackDriveTransportTest {
    interface Checked{void run()throws Exception;}
    static void deny(Checked c)throws Exception{try{c.run();throw new AssertionError("accepted");}catch(IOException expected){}}
    public static void main(String[] args)throws Exception{
        LoopbackDriveTransport t=new LoopbackDriveTransport(Files.readAllBytes(Paths.get(args[0])));
        deny(()->t.open(new URL("https://example.invalid/__bookhaven/login")));
        deny(()->t.open(new URL("http://127.0.0.1/__bookhaven/login")));
        deny(()->new OriginalDriveClient().login("synthetic-native-drive-only".toCharArray()));
        OriginalDriveClient c=t.client();Path dst=Files.createTempFile("bh-loopback",".txt");
        try{
            c.login("synthetic-native-drive-only".toCharArray());
            String catalog=new String(c.catalogV2("fixture-child",""),"UTF-8");if(!catalog.contains("fixture-new-txt"))throw new AssertionError("catalog");
            c.downloadV2("fixture-new-txt","txt","fixture-v1",10519,dst.toFile(),()->false);
            if(!Arrays.equals(Files.readAllBytes(dst),Files.readAllBytes(Paths.get(args[1]))))throw new AssertionError("source");
            deny(()->c.downloadV2("fixture-range-invalid","txt","fixture-v1",10519,dst.toFile(),()->false));
            if(Files.exists(dst))throw new AssertionError("bad range residue");
            AtomicInteger calls=new AtomicInteger();deny(()->c.downloadV2("fixture-cancel","txt","fixture-v1",10519,dst.toFile(),()->calls.incrementAndGet()>3));
            if(Files.exists(dst))throw new AssertionError("cancel residue");
            c.logout();deny(()->c.catalogV2("",""));System.out.println("PASS exact staged Android lab transport on JVM: confined loopback TLS, range/hash, cancel, logout, no default connection");
        } finally {Files.deleteIfExists(dst);}
    }
}
