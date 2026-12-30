package org.brick.bookhaven.r13;

import java.nio.charset.StandardCharsets;
import java.util.*;
import org.json.*;
import lab.bookhaven.logical.CbrPackPreparer;

/** R50.5 local comic presentation metadata. Never an admission identity. */
final class ProductCbrMetadata {
    final String title;final List<String> collections;
    private ProductCbrMetadata(String title,List<String> collections){this.title=title;this.collections=collections;}
    static ProductCbrMetadata apply(String origin,String sourceTitle,List<String> explicit,JSONObject record,CbrPackPreparer.Prepared prepared)throws JSONException{
        Map<String,String> info=prepared.comicInfo;JSONObject metadata=new JSONObject(info);
        String writer=info.getOrDefault("writer",""),manga=info.getOrDefault("manga","");
        metadata.put("pages",prepared.built.index.pages.size()).put("author",writer)
            .put("direction",manga.toLowerCase(Locale.ROOT).contains("yesandrighttoleft")?"rtl":"ltr");
        record.put("metadata",metadata);
        // Frozen Drive source explicitly overrode archive title/path. Native Drive
        // lacks authoritative folder path; do not invent one from archive metadata.
        if(!"saf".equals(origin))return new ProductCbrMetadata(sourceTitle,explicit);
        String archived=info.getOrDefault("title",""),fallback=sourceTitle.replaceFirst("(?i)\\.cbr$","");
        if(fallback.isEmpty())fallback=sourceTitle;
        return new ProductCbrMetadata(titleBound(archived.isEmpty()?fallback:archived),seriesPath(explicit,info.get("series")));
    }
    private static List<String> seriesPath(List<String> explicit,String series)throws JSONException{
        if(!explicit.isEmpty()||series==null||series.isEmpty())return explicit;
        String path=new JSONObject().put("id","series:"+series).put("title",series).toString();
        // Preserve exact series metadata, but do not truncate identity into a colliding collection.
        return path.getBytes(StandardCharsets.UTF_8).length<=512?Collections.singletonList(path):explicit;
    }
    private static String titleBound(String value){
        int used=0,end=0;
        while(end<value.length()){
            int code=value.codePointAt(end),width=Character.charCount(code),bytes=code<=0x7f?1:code<=0x7ff?2:code<=0xffff?3:4;
            if(used+bytes>200)break;used+=bytes;end+=width;
        }return value.substring(0,end);
    }
}
