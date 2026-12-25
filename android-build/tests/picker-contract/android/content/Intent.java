package android.content;
import java.util.*;
/** Minimal test double for the public Android Intent API. Not DocumentsUI. */
public final class Intent {
 public static final String ACTION_OPEN_DOCUMENT="android.intent.action.OPEN_DOCUMENT";
 public static final String CATEGORY_OPENABLE="android.intent.category.OPENABLE";
 public static final String EXTRA_ALLOW_MULTIPLE="android.intent.extra.ALLOW_MULTIPLE";
 public static final String EXTRA_MIME_TYPES="android.intent.extra.MIME_TYPES";
 public static final int FLAG_GRANT_READ_URI_PERMISSION=1;
 public final String action;public final Set<String> categories=new HashSet<>();public final Map<String,Object> extras=new HashMap<>();
 public String type; public int flags;
 public Intent(String action){this.action=action;}
 public Intent addCategory(String x){categories.add(x);return this;}
 public Intent setType(String x){type=x;return this;}
 public Intent addFlags(int f){flags|=f;return this;}
 public Intent putExtra(String k,boolean v){extras.put(k,v);return this;}
}
