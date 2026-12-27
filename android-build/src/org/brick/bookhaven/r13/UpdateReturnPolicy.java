package org.brick.bookhaven.r13;

/** Pure validation of a result routed by the explicit private installer Activity. */
final class UpdateReturnPolicy {
    private UpdateReturnPolicy(){}
    static boolean matches(String action,String data,int receivedSession,String nonce,int expected,int target,long age,long window){
        return "org.brick.bookhaven.UPDATE_RESULT".equals(action)&&nonce!=null&&expected>=0&&target>=1&&age>=0&&age<=window&&
               ("bookhaven-update://result/"+nonce).equals(data)&&receivedSession==expected;
    }
}
