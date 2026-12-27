package org.brick.bookhaven.r13;
public final class ReturnPolicyTest{
 static int checks;
 static void verify(boolean b){checks++;if(!b)throw new AssertionError("check "+checks);}
 public static void main(String[] args){
  String act="org.brick.bookhaven.UPDATE_RESULT",uri="bookhaven-update://result/nonce";
  verify(UpdateReturnPolicy.matches(act,uri,7,"nonce",7,4962,10,20));
  verify(!UpdateReturnPolicy.matches("wrong",uri,7,"nonce",7,4962,10,20));
  verify(!UpdateReturnPolicy.matches(act,uri,8,"nonce",7,4962,10,20));
  verify(!UpdateReturnPolicy.matches(act,uri+"x",7,"nonce",7,4962,10,20));
  verify(!UpdateReturnPolicy.matches(act,uri,7,"nonce",7,4962,21,20));
  verify(!UpdateReturnPolicy.matches(act,uri,7,null,7,4962,10,20));
  verify(!UpdateReturnPolicy.matches(act,uri,7,"nonce",7,4962,-1,20));
  int[] delivered={0};UpdateCompletionBus.register("test",()->7,s->{delivered[0]++;verify(s==1);});
  verify(!UpdateCompletionBus.deliver("wrong",7,1));verify(!UpdateCompletionBus.deliver("test",8,1));
  verify(UpdateCompletionBus.deliver("test",7,1));verify(delivered[0]==1);
  verify(!UpdateCompletionBus.deliver("test",7,1));
  UpdateCompletionBus.register("test",()->7,s->{throw new AssertionError("stale");});UpdateCompletionBus.unregister("test");
  verify(!UpdateCompletionBus.deliver("test",7,1));System.out.println("PASS "+checks+" return-policy/bus assertions");
 }
}
