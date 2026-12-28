package org.brick.bookhaven.r13;
import java.lang.reflect.Method;
/** Run against compiled actual staged CBR GameStorageOwner, not the unstaged source. */
public final class ReaderProjectionArityTest {
    public static void main(String[] args)throws Exception{
        Method m=GameStorageOwner.class.getDeclaredMethod("arity",String.class,int.class);m.setAccessible(true);
        for(String op:new String[]{"libraryReaderDeltaProjection","libraryReaderDelta","libraryCbrOpen","libraryCbrIssue"}){
            int expected=op.equals("libraryCbrOpen")?4:op.equals("libraryCbrIssue")?9:7;
            for(int n=0;n<=10;n++)if(((Boolean)m.invoke(null,op,n))!=(n==expected))throw new AssertionError(op+" arity "+n);
        }
        System.out.println("PASS actual staged CBR owner projected/legacy and CBR arities (44 checks)");
    }
}