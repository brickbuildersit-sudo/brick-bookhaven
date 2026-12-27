package org.brick.bookhaven.r13;

import org.json.JSONObject;

/** Validate the typed event boundary before serialization. No network success events
 * can originate from this permissions-free lab. Product catalog schemas are separate. */
final class SecureEventSchema {
    private SecureEventSchema(){}
    static boolean valid(String name,Object detail,boolean fixtureDrive){
        if("bh-native-resume".equals(name))return detail==null||detail==JSONObject.NULL;
        if("bh-media-control".equals(name))return detail instanceof String&&((String)detail).matches("play|pause|stop|previous|next|open");
        if(!(detail instanceof JSONObject))return false;
        JSONObject j=(JSONObject)detail;
        switch(name){
            case "bh-private-update":return text(j,"state",32)&&j.opt("linked") instanceof Boolean
                &&Boolean.FALSE.equals(j.opt("linked"))&&"unlinked".equals(j.opt("state"));
            case "bh-original-library":return whole(j,"generation",Integer.MAX_VALUE)
                &&text(j,"message",1024)&&text(j,"state",32)&&(driveState(j)||fixtureDrive&&fixtureDriveState(j));
            case "bh-native-tts":return speech(j,false);
            case "bh-local-speech":return speech(j,true);
            case "bh-wav-export":return false; // native WAV disabled in this lab
            default:return false;
        }
    }
    private static boolean driveState(JSONObject j){
        String state=(String)j.opt("state");
        return "error".equals(state)||"disconnected".equals(state)
            ||"previewError".equals(state)&&text(j,"id",160);
    }
    private static boolean fixtureDriveState(JSONObject j){
        String state=(String)j.opt("state");
        if(state.matches("connecting|connected|importing"))return j.length()==3;
        if("importReady".equals(state))return j.length()==8&&asset(j)&&text(j,"url",64)
            &&((String)j.opt("url")).matches("/__native_drive/[a-f0-9]{32}");
        if(!"catalogV2".equals(state)||j.length()!=7||!text(j,"folder",32))return false;
        String folder=(String)j.opt("folder");
        if(!folder.isEmpty()&&!FixtureDriveTransport.FOLDER.equals(folder))return false;
        if(!(j.opt("folders") instanceof org.json.JSONArray)||!(j.opt("books") instanceof org.json.JSONArray))return false;
        org.json.JSONArray fs=(org.json.JSONArray)j.opt("folders"),bs=(org.json.JSONArray)j.opt("books");
        if(fs.length()>1||bs.length()>3||fs.length()+bs.length()>3)return false;
        Object cursor=j.opt("nextCursor");
        if(cursor!=JSONObject.NULL&&!FixtureDriveTransport.CURSOR.equals(cursor))return false;
        for(int i=0;i<fs.length();i++){Object f=fs.opt(i);if(!(f instanceof JSONObject))return false;JSONObject o=(JSONObject)f;
            if(o.length()!=2||!FixtureDriveTransport.FOLDER.equals(o.opt("id"))||!text(o,"title",160))return false;}
        for(int i=0;i<bs.length();i++){Object b=bs.opt(i);if(!(b instanceof JSONObject))return false;JSONObject o=(JSONObject)b;
            if(o.length()!=7||!asset(o)||!FixtureDriveTransport.VERSION.equals(o.opt("modifiedTime"))||!text(o,"theme",80)||!Boolean.TRUE.equals(o.opt("importable")))return false;}
        return true;
    }
    private static boolean asset(JSONObject j){
        return text(j,"id",32)&&FixtureDriveTransport.bookId((String)j.opt("id"))&&text(j,"title",160)
            &&"cbz".equals(j.opt("format"))&&whole(j,"size",2*1024*1024)&&j.optLong("size")>0;
    }
    private static boolean speech(JSONObject j,boolean local){
        if(!text(j,"type",16)||!text(j,"id",24))return false;
        String type=(String)j.opt("type"),id=(String)j.opt("id");
        if(!local&&"voices".equals(type))return id.isEmpty();
        if(!id.matches(local?"bookhaven-[0-9]{1,12}":"(bh|kids)-[0-9]{1,12}"))return false;
        if(!local&&"range".equals(type))return whole(j,"offset",4000);
        return type.matches("start|end|error");
    }
    private static boolean text(JSONObject j,String key,int max){Object v=j.opt(key);return v instanceof String&&((String)v).length()<=max;}
    private static boolean whole(JSONObject j,String key,int max){
        Object v=j.opt(key);if(!(v instanceof Number))return false;
        double n=((Number)v).doubleValue();return Double.isFinite(n)&&n>=0&&n<=max&&n==Math.rint(n);
    }
}
