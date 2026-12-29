package lab.bookhaven.logical;
import java.io.*;
import java.util.*;
import java.util.function.BooleanSupplier;
/**
 * Typed native composition contract. Actual port supplies exact owner/source
 * re-admission, same-store terminal CAS, existing reader progress CAS.
 * No URI, bearer, JS transport or new grant lifetime.
 */
public final class NativeReaderHostBinding implements NativeReaderSession.Authority{
 public interface OwnerPort{
  boolean current()throws IOException;
  NativeReaderSession.Lease openVerified()throws IOException;
  int position();
  void terminal(UUID request,NativeReaderSession.Phase phase)throws IOException;
  void commitPosition(UUID request,int ordinal)throws IOException;
 }
 private final OwnerPort port;private final BooleanSupplier visible;private final UUID request=UUID.randomUUID();
 public NativeReaderHostBinding(OwnerPort owner,BooleanSupplier routeVisible){port=Objects.requireNonNull(owner);visible=Objects.requireNonNull(routeVisible);}
 public boolean current()throws IOException{return visible.getAsBoolean()&&port.current()&&visible.getAsBoolean();}
 public NativeReaderSession.Lease openExact()throws IOException{if(!current())throw new IOException("NATIVE_READER_ROUTE");NativeReaderSession.Lease l=port.openVerified();try{if(!current())throw new IOException("NATIVE_READER_ROUTE");return l;}catch(IOException|RuntimeException e){l.close();throw e;}}
 public int initialPage(){return port.position();}
 public void terminal(NativeReaderSession.Phase phase)throws IOException{if((phase==NativeReaderSession.Phase.OPENING||phase==NativeReaderSession.Phase.READY)&&!current())throw new IOException("NATIVE_READER_ROUTE");port.terminal(request,phase);}
 public void commitPosition(int ordinal)throws IOException{if(!current())throw new IOException("NATIVE_READER_ROUTE");port.commitPosition(request,ordinal);if(!current())throw new IOException("NATIVE_READER_ROUTE");}
}
