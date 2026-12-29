package org.brick.bookhaven.r13;

import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONException;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import lab.bookhaven.transcript.TranscriptFields;
import lab.bookhaven.transcript.TranscriptV2;

/** Reuses the exact package-private strict lexical parser from the existing lab. */
final class TranscriptJsonAndroid {
    private TranscriptJsonAndroid(){}
    static Object parse(String raw)throws IOException{
        if(raw==null||raw.length()>TranscriptV2.MAX_RECORD_BYTES||raw.getBytes(StandardCharsets.UTF_8).length>TranscriptV2.MAX_RECORD_BYTES)throw new IOException("Transcript JSON bound");
        StrictJson.check(raw);
        try{return convert(new JSONObject(raw));}catch(JSONException e){throw new IOException("Invalid transcript JSON",e);}
    }
    private static Object convert(Object value)throws JSONException{
        if(value==JSONObject.NULL)return null;
        if(value instanceof JSONObject){
            JSONObject object=(JSONObject)value;Map<String,Object> map=new LinkedHashMap<>();
            for(Iterator<String> it=object.keys();it.hasNext();){String key=it.next();map.put(key,convert(object.get(key)));}
            return map;
        }
        if(value instanceof JSONArray){
            JSONArray array=(JSONArray)value;List<Object> values=new ArrayList<>();
            for(int i=0;i<array.length();i++)values.add(convert(array.get(i)));return values;
        }
        return value;
    }
    static TranscriptV2.Page page(TranscriptV2.Owner owner,int number,String document,int envelopeBytes)throws IOException{
        if(document==null||document.length()>TranscriptV2.MAX_RECORD_BYTES||document.getBytes(StandardCharsets.UTF_8).length>envelopeBytes)throw new IOException("Actual envelope bound");
        return TranscriptFields.decode(owner,number,parse(document),envelopeBytes);
    }
}
