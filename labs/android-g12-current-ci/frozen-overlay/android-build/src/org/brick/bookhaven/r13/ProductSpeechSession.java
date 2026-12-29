package org.brick.bookhaven.r13;
/** UI-thread local speech lifecycle. Not an engine; engine codes must be checked by adapter. */
final class ProductSpeechSession {
 interface Engine { boolean speak(String text,String voice,String nativeId); boolean stop(); }
 interface Sink { void event(long request,String type); }
 private final String generation;private final Engine engine;private final Sink sink;
 private long active;private String nativeId;private boolean started,closed,uncertain;
 ProductSpeechSession(String generation,Engine engine,Sink sink){if(generation==null||!generation.matches("[a-f0-9-]{36}"))throw new IllegalArgumentException("generation");this.generation=generation;this.engine=engine;this.sink=sink;}
 boolean speak(long request,String text,String voice){
  if(closed||request<1)return false;
  // Old utterance is invalidated before invoking TTS to prevent late callbacks.
  if((active!=0||uncertain)&&!stop())return false;
  long token=request;String id="local-"+generation+"-"+request;
  active=token;nativeId=id;started=false;
  boolean accepted;try{accepted=engine.speak(text,voice,id);}catch(RuntimeException failure){accepted=false;}
  if(!accepted&&active==token){clear();sink.event(token,"error");}return accepted;
 }
 boolean stop(){
  if(closed)return false;if(active==0&&!uncertain)return true;
  long token=active;clear();boolean ok;
  try{ok=engine.stop();}catch(RuntimeException error){ok=false;}
  uncertain=!ok;if(token!=0)sink.event(token,ok?"stop":"error");return ok;
 }
 void callback(String id,String event){
  if(closed||active==0||!nativeId.equals(id))return;
  if("start".equals(event)){if(!started){started=true;sink.event(active,"start");}return;}
  if(!"end".equals(event)&&!"error".equals(event)&&!"stop".equals(event))return;
  long token=active;clear();sink.event(token,event);
 }
 // Called synchronously prior to shared-engine use by another capability.
 boolean releaseForOtherCapability(){return !closed&&stop();}
 void close(){if(closed)return;boolean had=active!=0||uncertain;clear();closed=true;if(had)try{engine.stop();}catch(RuntimeException ignored){}}
 private void clear(){active=0;nativeId=null;started=false;}
}
