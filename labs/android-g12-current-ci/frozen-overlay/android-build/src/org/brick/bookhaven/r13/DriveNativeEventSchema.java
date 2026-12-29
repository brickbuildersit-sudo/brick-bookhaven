package org.brick.bookhaven.r13;
import org.json.*;
import java.util.*;
/** Outgoing native DTO only: strict types, no provider URL, token or secret field. */
final class DriveNativeEventSchema {
 private static final String BASE="state|message|generation";
 static JSONObject validate(JSONObject d)throws JSONException{
  if(d==null||!txt(d.opt("message"),240,false)||!num(d.opt("generation"),2147483647L,false)||!(d.opt("state") instanceof String))throw new JSONException("base");String state=d.getString("state");if(!validShape(d,state))throw new JSONException("drive event shape");return d;
 }
 private static boolean validShape(JSONObject d,String state)throws JSONException{
  if("connecting".equals(state)||"connected".equals(state)||"disconnected".equals(state)||"importing".equals(state))return keys(d,BASE,"");
  boolean ok;
  switch(state){
   case "error":ok=validError(d);break;
   case "catalogV2":ok=catalogPage(d);break;
   case "catalogLegacy":ok=legacyCatalog(d);break;
   case "importReady":ok=importReady(d);break;
   case "previewReady":ok=previewReady(d);break;
   case "rangeReady":ok=rangeReady(d);break;
   case "previewError":ok=keys(d,BASE+"|id","")&&v1(d.opt("id"));break;
   default:ok=false;
  }return ok;
 }
 private static boolean validError(JSONObject d){return keys(d,BASE,"id")&&(!d.has("id")||id(d.opt("id"),512,false));}
 private static boolean catalogPage(JSONObject d)throws JSONException{return keys(d,BASE+"|folder|cursor|folders|books|nextCursor","")&&id(d.opt("folder"),512,true)&&id(d.opt("cursor"),4096,true)&&(d.isNull("nextCursor")||id(d.opt("nextCursor"),4096,false))&&page(d);}
 private static boolean legacyCatalog(JSONObject d)throws JSONException{return keys(d,BASE+"|books|legacyFallback","")&&Boolean.TRUE.equals(d.opt("legacyFallback"))&&books(d.opt("books"),true,200);}
 private static boolean importReady(JSONObject d)throws JSONException{return keys(d,BASE+"|id|title|url","format|size")&&id(d.opt("id"),512,false)&&txt(d.opt("title"),160,true)&&token(d.opt("url"),false)&&(d.has("format")?format(d.opt("format"))&&num(d.opt("size"),9007199254740991L,true):!d.has("size")&&v1(d.opt("id")));}
 private static boolean previewReady(JSONObject d)throws JSONException{return keys(d,BASE+"|id|title|url","")&&v1(d.opt("id"))&&txt(d.opt("title"),160,true)&&token(d.opt("url"),false);}
 private static boolean rangeReady(JSONObject d)throws JSONException{return keys(d,BASE+"|id|url|size","")&&v1(d.opt("id"))&&token(d.opt("url"),true)&&num(d.opt("size"),2147483647L,true);}
 private static boolean page(JSONObject d)throws JSONException{Object f=d.opt("folders"),b=d.opt("books");if(!(f instanceof JSONArray)||!(b instanceof JSONArray))return false;JSONArray fs=(JSONArray)f,bs=(JSONArray)b;if(fs.length()+bs.length()>50||!books(bs,false,50))return false;Set<String> ids=new HashSet<>();for(int i=0;i<fs.length();i++){Object x=fs.opt(i);if(!(x instanceof JSONObject))return false;JSONObject o=(JSONObject)x;if(!keys(o,"id|title","")||!id(o.opt("id"),512,false)||!txt(o.opt("title"),160,true)||!ids.add(o.getString("id")))return false;}return true;}
 private static boolean books(Object x,boolean old,int cap)throws JSONException{if(!(x instanceof JSONArray)||((JSONArray)x).length()>cap)return false;JSONArray a=(JSONArray)x;Set<String> ids=new HashSet<>();for(int i=0;i<a.length();i++){Object b=a.opt(i);if(!(b instanceof JSONObject))return false;JSONObject o=(JSONObject)b;boolean ok;if(old)ok=keys(o,"id|title|theme","")&&v1(o.opt("id"));else ok=validModernBook(o);if(!ok||!txt(o.opt("title"),160,true)||!txt(o.opt("theme"),80,false)||!ids.add(o.getString("id")))return false;}return true;}
 private static boolean validModernBook(JSONObject o){return keys(o,"id|title|format|modifiedTime|size|theme|importable","legacyId")&&id(o.opt("id"),512,false)&&format(o.opt("format"))&&o.opt("modifiedTime") instanceof String&&((String)o.opt("modifiedTime")).matches("[A-Za-z0-9_.:-]{1,80}")&&num(o.opt("size"),9007199254740991L,true)&&o.opt("importable") instanceof Boolean&&(!o.has("legacyId")||"pdf".equals(o.opt("format"))&&o.opt("legacyId") instanceof String&&((String)o.opt("legacyId")).matches("[a-f0-9]{40}"));}
 private static boolean keys(JSONObject d,String required,String optional){for(String k:required.split("\\|"))if(!d.has(k))return false;for(Iterator<String> it=d.keys();it.hasNext();){String k=it.next();if(!k.matches(required)&&!(optional.length()>0&&k.matches(optional)))return false;}return true;}
 private static boolean txt(Object o,int cap,boolean nonempty){if(!(o instanceof String))return false;String s=(String)o;return s.length()<=cap&&(!nonempty||!s.trim().isEmpty())&&!s.matches("(?s).*[\\p{Cc}\\p{Cf}].*");}
 private static boolean num(Object o,long max,boolean nonzero){if(!(o instanceof Number))return false;double n=((Number)o).doubleValue();return Double.isFinite(n)&&n>=0&&(!nonzero||n>0)&&n<=max&&n==Math.rint(n);}
 private static boolean id(Object o,int cap,boolean empty){return o instanceof String&&((String)o).length()<=cap&&((String)o).matches(empty?"[A-Za-z0-9_-]*":"[A-Za-z0-9_-]+");}
 private static boolean v1(Object o){return o instanceof String&&((String)o).matches("[a-z0-9][a-z0-9-]{0,47}");}
 private static boolean format(Object o){return o instanceof String&&((String)o).matches("pdf|epub|cbz|cbr|txt");}
 private static boolean token(Object o,boolean range){return o instanceof String&&((String)o).matches((range?"/__native_drive_range/":"/__native_drive/")+"[a-f0-9]{32}");}
}
