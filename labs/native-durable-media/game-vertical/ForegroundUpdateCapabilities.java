package org.brick.bookhaven.r13;
import org.json.*;
final class ForegroundUpdateCapabilities {
    interface Port {String status();void check(boolean manual);void close();}
    private final Port status;
    ForegroundUpdateCapabilities(Port controller){status=controller;}
    boolean handles(String op){return "updateStatus".equals(op)||"updateCheck".equals(op);}
    Object invoke(String op,JSONArray args){
        if("updateStatus".equals(op)&&args.length()==0)return status.status();
        if("updateCheck".equals(op)&&args.length()==1&&args.opt(0) instanceof Boolean){status.check((Boolean)args.opt(0));return JSONObject.NULL;}
        throw new IllegalArgumentException("Update capability or shape");
    }
    void close(){status.close();}
}
