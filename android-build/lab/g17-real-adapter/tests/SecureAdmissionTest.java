package org.brick.bookhaven.r13;
public final class SecureAdmissionTest {
    private static void require(boolean value,String label){if(!value)throw new AssertionError(label);}
    public static void main(String[] args){
        SecureAdmission a=new SecureAdmission();
        for(int i=0;i<64;i++)require(a.raw(0),"initial raw burst");
        require(!a.raw(0),"raw 65 denied");
        require(!a.raw(-1),"clock regression cannot refill");
        require(a.raw(1_000_000_000L),"monotonic refill");
        for(int i=0;i<31;i++)require(a.raw(1_000_000_000L),"bounded refill");
        require(!a.raw(1_000_000_000L),"refill capped");
        require(a.enter("snapshot",0),"snapshot admitted");
        require(!a.enter("cancel",0),"no concurrent dispatcher operation");
        a.leave();
        for(int i=0;i<7;i++){require(a.enter("saveReadingPosition",0),"shared reading budget");a.leave();}
        require(!a.enter("forgetReadingPosition",0),"shared reading budget exhausted");
        require(a.enter("cancel",0),"reading quota does not block cancel");a.leave();
        require(a.enter("snapshot",250_000_000L),"one reading token refilled");a.leave();
        require(!a.enter("snapshot",250_000_000L),"second snapshot blocked");
        require(SecureAdmission.rawLength(new String(new char[32768])),"max char size");
        require(!SecureAdmission.rawLength(new String(new char[32769]))&&!SecureAdmission.rawLength(null),"pre-UTF8 bound");
        a.close();a.leave();
        require(!a.raw(100_000_000_000L)&&!a.enter("cancel",100_000_000_000L),"closed generation never reopens");
        System.out.println("PASS native admission: bounded raw/refill, shared reading budget, single dispatch, close and character size");
    }
}
