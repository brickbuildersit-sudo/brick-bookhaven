package org.brick.bookhaven.r13;
import java.util.concurrent.atomic.AtomicInteger;
public final class G17UpdateChannelTest {
    private static void check(boolean value,String label){if(!value)throw new AssertionError(label);}
    public static void main(String[] args){
        final String action="synthetic.UPDATE_RESULT.random",nonce="synthetic-nonce";
        final String systemAction="org.brick.bookhaven.UPDATE_RESULT",data="bookhaven-update://result/"+nonce;
        final long window=20L*60*1000;
        check(UpdateReturnPolicy.matches(systemAction,data,7,nonce,7,5055,0,window),"valid callback");
        check(!UpdateReturnPolicy.matches("other.action",data,7,nonce,7,5055,0,window),"wrong action");
        check(!UpdateReturnPolicy.matches(systemAction,"bookhaven-update://result/forged",7,nonce,7,5055,0,window),"wrong nonce");
        check(!UpdateReturnPolicy.matches(systemAction,data,8,nonce,7,5055,0,window),"wrong installer session");
        check(!UpdateReturnPolicy.matches(systemAction,data,7,nonce,7,5055,window+1,window),"expired result");
        check(!UpdateReturnPolicy.matches(systemAction,data,7,nonce,7,5055,-1,window),"negative age");
        check(!UpdateReturnPolicy.matches(systemAction,data,7,null,7,5055,0,window),"missing nonce");
        check(!UpdateReturnPolicy.matches(systemAction,data,7,nonce,7,0,0,window),"invalid version");
        AtomicInteger session=new AtomicInteger(7),calls=new AtomicInteger(),result=new AtomicInteger(-1);
        UpdateCompletionBus.register(action,session::get,status->{calls.incrementAndGet();result.set(status);});
        check(!UpdateCompletionBus.deliver("wrong",7,0),"wrong route");
        check(!UpdateCompletionBus.deliver(action,-1,0),"invalid session");
        check(!UpdateCompletionBus.deliver(action,8,0),"foreign session");
        check(calls.get()==0,"no effects");
        check(UpdateCompletionBus.deliver(action,7,1)&&calls.get()==1&&result.get()==1,"terminal dispatch");
        check(!UpdateCompletionBus.deliver(action,7,1)&&calls.get()==1,"replay denied");
        session.set(9);UpdateCompletionBus.register(action,session::get,status->calls.incrementAndGet());
        check(!UpdateCompletionBus.deliver(action,7,1),"old session after new enrollment");
        UpdateCompletionBus.unregister(action);
        check(!UpdateCompletionBus.deliver(action,9,1)&&calls.get()==1,"closed controller denied");
        System.out.println("PASS G17UpdateChannelTest: 16 assertions, process-local action/session/nonce/expiry/replay");
    }
}
