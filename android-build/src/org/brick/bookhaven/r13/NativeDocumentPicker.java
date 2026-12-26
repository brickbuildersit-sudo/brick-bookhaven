package org.brick.bookhaven.r13;

import android.app.Activity;
import android.content.Intent;
import android.content.ActivityNotFoundException;
import android.net.Uri;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.function.BooleanSupplier;

/** SAF capability: only explicit content URIs and only while the trusted page owns the picker. */
final class NativeDocumentPicker {
    static final int REQUEST=6001;
    private final Activity activity;
    private final BooleanSupplier trusted;
    private ValueCallback<Uri[]> chooser;
    NativeDocumentPicker(Activity activity,BooleanSupplier trusted){this.activity=activity;this.trusted=trusted;}
    boolean open(ValueCallback<Uri[]> callback,boolean multiple){
        close();
        if(!trusted.getAsBoolean()){callback.onReceiveValue(null);return true;}
        chooser=callback;
        try{activity.startActivityForResult(BookDocumentPicker.create(multiple),REQUEST);}
        catch(ActivityNotFoundException unavailable){close();Toast.makeText(activity,"No hay selector de documentos disponible.",Toast.LENGTH_LONG).show();}
        return true;
    }
    void result(int result,Intent data){
        if(chooser==null)return;
        if(!trusted.getAsBoolean()){close();return;}
        Uri[] picked=WebChromeClient.FileChooserParams.parseResult(result,data);
        if(result==Activity.RESULT_OK&&data!=null&&data.getClipData()!=null){
            int n=data.getClipData().getItemCount();picked=new Uri[n];
            for(int i=0;i<n;i++)picked[i]=data.getClipData().getItemAt(i).getUri();
        }
        ArrayList<Uri> explicit=new ArrayList<>();
        if(picked!=null)for(Uri candidate:picked)if(candidate!=null&&"content".equals(candidate.getScheme()))explicit.add(candidate);
        ValueCallback<Uri[]> callback=chooser;chooser=null;
        callback.onReceiveValue(explicit.isEmpty()?null:explicit.toArray(new Uri[0]));
    }
    void close(){ValueCallback<Uri[]> callback=chooser;chooser=null;if(callback!=null)callback.onReceiveValue(null);}
}
