package org.brick.bookhaven.r13;
/** Probe-only volatile navigation snapshot for legacy synchronous transfer RPC.
 * Not actual caller frame authentication: only typed channel can prove that. */
final class FixtureBridgeTrust {
 private final String expected;private volatile boolean active,closed;private boolean started;
 FixtureBridgeTrust(String url){expected=url;}
 synchronized void started(String actual,boolean main){if(!main)return;if(started||closed){close();return;}started=true;active=expected.equals(actual);if(!active)closed=true;}
 synchronized void finished(String actual,boolean main){if(!main)return;if(!started||closed||!expected.equals(actual)){close();return;}active=true;}
 boolean allowed(){return active&&!closed;}
 synchronized void close(){active=false;closed=true;}
}
