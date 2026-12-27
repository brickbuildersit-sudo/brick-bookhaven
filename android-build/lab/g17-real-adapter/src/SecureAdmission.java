package org.brick.bookhaven.r13;

/** Per-document, bounded native admission; no queue or clock from page content. */
final class SecureAdmission {
    static final int MAX_REQUEST_CHARS=32768;
    private final Bucket raw=new Bucket(64,32);
    private final Bucket reading=new Bucket(8,4);
    private boolean busy;
    private boolean closed;
    synchronized boolean raw(long now){return !closed&&raw.take(now);}
    synchronized boolean enter(String operation,long now){
        if(closed||busy)return false;
        if(isReading(operation)&&!reading.take(now))return false;
        busy=true;return true;
    }
    synchronized void leave(){busy=false;}
    synchronized void close(){closed=true;}
    static boolean rawLength(String value){return value!=null&&value.length()<=MAX_REQUEST_CHARS;}
    private static boolean isReading(String op){return "snapshot".equals(op)||"saveReadingPosition".equals(op)||"forgetReadingPosition".equals(op);}
    private static final class Bucket {
        final double capacity,rate;
        double tokens;
        long last;
        boolean initialized;
        Bucket(double capacity,double rate){this.capacity=capacity;this.rate=rate;tokens=capacity;}
        boolean take(long now){
            if(!initialized){last=now;initialized=true;}
            long elapsed=now-last;
            if(elapsed>0){tokens=Math.min(capacity,tokens+elapsed/1_000_000_000.0*rate);last=now;}
            if(tokens<1)return false;
            tokens-=1;return true;
        }
    }
}
