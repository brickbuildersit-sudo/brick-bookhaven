package org.brick.bookhaven.r13;

import android.app.Activity;
import android.os.Bundle;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.widget.*;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

/** Offline synthetic update fixture only. No WebView, login, private source or credential entry. */
public final class MainActivity extends Activity {
    private UpdateController updates;
    private TextView status;
    private int version;
    private static String textAsset(Context context,String path)throws Exception{
        try(InputStream in=context.getAssets().open(path);ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buf=new byte[4096];int n;while((n=in.read(buf))!=-1){if(out.size()+n>32768)throw new IOException("LAB_MANIFEST_TOO_LARGE");out.write(buf,0,n);}
            return out.toString("UTF-8");
        }
    }
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        UpdateFinishedReceiver.homeOpened(this);
        try{PackageInfo info=getPackageManager().getPackageInfo(getPackageName(),0);version=info.versionCode;}catch(Exception e){throw new IllegalStateException(e);}
        ScrollView scroll=new ScrollView(this);LinearLayout column=new LinearLayout(this);column.setOrientation(LinearLayout.VERTICAL);
        column.setPadding(20,24,20,24);scroll.addView(column);setContentView(scroll);
        String marker=getSharedPreferences("g19-marker",MODE_PRIVATE).getString("value",null);
        if(marker==null){marker="G19_MARKER_"+java.util.UUID.randomUUID();if(!getSharedPreferences("g19-marker",MODE_PRIVATE).edit().putString("value",marker).commit())throw new IllegalStateException("LAB_MARKER");}
        TextView title=new TextView(this);title.setText("G19 OFFLINE PACKAGEINSTALLER LAB");title.setTextSize(20);column.addView(title);
        TextView build=new TextView(this);build.setText("VERSION_CODE="+version);column.addView(build);
        TextView durable=new TextView(this);durable.setText(marker);column.addView(durable);
        status=new TextView(this);status.setText("STATE:BOOT");column.addView(status);
        updates=new UpdateController(this,this::render);
        if(version==4961){
            button(column,"Stage correct",()->stage("correct",false));
            button(column,"Stage foreign signer",()->stage("foreign",false));
            button(column,"Stage downgrade",()->stage("downgrade",false));
            button(column,"Stage truncated",()->stage("truncated",false));
            button(column,"Stage wrong hash",()->stage("wronghash",false));
            button(column,"Stage slow",()->stage("correct",true));
            button(column,"Cancel staging",updates::cancel);
            button(column,"Tamper verified fixture",updates::labTamper);
            button(column,"Install verified update",updates::install);
            button(column,"Install twice verified",()->{updates.install();updates.install();});
        }else{
            TextView done=new TextView(this);done.setText(version==4962?"UPDATED_UI_READY":"NEGATIVE_FIXTURE_ONLY");column.addView(done);
        }
    }
    private void button(LinearLayout column,String label,Runnable fn){Button b=new Button(this);b.setText(label);b.setAllCaps(false);b.setOnClickListener(v->fn.run());column.addView(b);}
    private void stage(String key,boolean slow){
        try{
            JSONObject item=new JSONObject(textAsset(this,"fixtures/catalog.json")).getJSONObject(key);
            updates.labStage(item.getJSONObject("release"),item.getString("asset"),slow);
        }catch(Exception error){status.setText("STATE:error|LAB_FIXTURE_METADATA");}
    }
    private void render(JSONObject value){if(status!=null)status.setText("STATE:"+value.optString("state")+"|"+value.optString("message"));}
    @Override public void onRequestPermissionsResult(int request,String[] permissions,int[] grants){super.onRequestPermissionsResult(request,permissions,grants);if(request==UpdateController.UPDATE_NOTIFICATION_REQUEST&&updates!=null)updates.install();}
    @Override protected void onDestroy(){if(updates!=null)updates.close();super.onDestroy();}
}
