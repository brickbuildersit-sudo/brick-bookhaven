package org.brick.bookhaven.labbridge;

/** Testable admission predicates; frame/origin arguments must come from WebViewCompat. */
final class FrameAdmission {
    static final int MAX_MESSAGE=8192;
    static final String ORIGIN="https://appassets.androidplatform.net";
    static final String WRONG_ORIGIN="https://synthetic.invalid";
    static boolean caller(boolean supported,boolean active,boolean owned,boolean mainFrame,String origin){
        return supported&&active&&owned&&mainFrame&&ORIGIN.equals(origin);
    }
    static boolean generation(String expected,String supplied){return expected!=null&&expected.equals(supplied);}
    static boolean id(String value){return value!=null&&value.matches("[A-Za-z0-9_-]{1,32}");}
}
