package org.brick.bookhaven.r13;
/** UI-thread owner arbiter. Old requests/callbacks cannot control the current reader or decor. */
final class ReaderUtteranceOwner {
 interface Engine {boolean speak(String text,String voice,float rate,String nativeId);boolean silence(int ms,String nativeId);boolean stop();}
 interface Events {void emit(long owner,long request,String type,int offset);}
 private final String nav;private final Engine engine;private final Events events;
 private long owner,request;private String nativeId;private int length;private boolean closed,started;
 ReaderUtteranceOwner(String nav,Engine engine,Events events){this.nav=nav;this.engine=engine;this.events=events;}
 boolean active(){return nativeId!=null;}
 boolean permits(long other){return !closed&&(owner==0||owner==other);}
 private boolean admit(long other,long id,int size){if(closed||owner!=0&&owner!=other||active())return false;owner=other;request=id;nativeId="reader-"+nav+"-"+id;length=size;started=false;return true;}
 boolean speak(long other,long id,String text,String voice,int rate){if(!admit(other,id,text.length()))return false;if(engine.speak(text,voice,rate/1000f,nativeId))return true;clear();return false;}
 boolean silence(long other,long id,int ms){if(!admit(other,id,0))return false;if(engine.silence(ms,nativeId))return true;clear();return false;}
 boolean cancel(long other){if(closed)return false;if(owner==0)return true;if(owner!=other)return false;if(active()&&!engine.stop())return false;clear();owner=0;return true;}
 void callback(String id,String event,int offset){if(closed||!active()||!nativeId.equals(id))return;
  if("start".equals(event)){if(!started){started=true;events.emit(owner,request,event,0);}return;}
  if("range".equals(event)){if(started&&offset>=0&&offset<=length)events.emit(owner,request,event,offset);return;}
  if(!"end".equals(event)&&!"error".equals(event)&&!"stop".equals(event))return;
  long o=owner,r=request;clear();events.emit(o,r,event,0);
 }
 private void clear(){nativeId=null;request=0;length=0;started=false;}
 void close(){if(closed)return;closed=true;if(active())engine.stop();clear();owner=0;}
}
