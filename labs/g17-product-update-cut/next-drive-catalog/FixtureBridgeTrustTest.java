package org.brick.bookhaven.r13;
import java.util.concurrent.*;
public class FixtureBridgeTrustTest {
 static final String U="https://appassets.androidplatform.net/prototype/index.html?updateNav=12345678-1234-abcd-1234-123456789abc";
 static void ck(boolean v){if(!v)throw new AssertionError();}
 public static void main(String[] args)throws Exception{FixtureBridgeTrust t=new FixtureBridgeTrust(U);ck(!t.allowed());t.started(U,false);t.finished(U,false);ck(!t.allowed());t.started(U,true);ck(t.allowed());t.finished(U,true);ExecutorService io=Executors.newSingleThreadExecutor();ck(io.submit(t::allowed).get(2,TimeUnit.SECONDS));t.finished(U.replace("12345678","87654321"),true);ck(!io.submit(t::allowed).get(2,TimeUnit.SECONDS));t.started(U,true);ck(!t.allowed());t.close();ck(!t.allowed());FixtureBridgeTrust wrong=new FixtureBridgeTrust(U);wrong.started(U+"&bad=1",true);ck(!wrong.allowed());wrong.finished(U,true);ck(!wrong.allowed());FixtureBridgeTrust repeated=new FixtureBridgeTrust(U);repeated.started(U,true);repeated.started(U,true);ck(!repeated.allowed());io.shutdown();System.out.println("PASS fixture volatile trust snapshot: false initially, wrong frame lifecycle ignored, exact mainframe, worker-thread read, wrong epoch, repeat navigation/close denied; not legacy caller-frame authentication");}
}
