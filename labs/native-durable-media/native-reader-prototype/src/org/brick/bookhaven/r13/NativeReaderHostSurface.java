package org.brick.bookhaven.r13;
import android.app.Activity;
import android.view.*;
import android.widget.*;
import java.io.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.*;
import java.util.function.BooleanSupplier;
import lab.bookhaven.logical.NativeReaderSession;
import lab.bookhaven.logical.NativeReaderAndroidDecoder.PixelFrame;
/** Synthetic host-only surface probe, never installed in ordinary app.
 * Existing room, web UI and production reader untouched. Host must reserve
 * native route, hide WebView, and establish authoritative catalog owner. */
final class NativeReaderHostSurface implements AutoCloseable {
 interface Provider {NativeReaderSession<PixelFrame> open(BooleanSupplier visible)throws IOException;void released();}
 private final Activity activity;private final Provider provider;private final FrameLayout overlay;private final ImageView image;private final TextView label;private final Button next,previous,back;private final SeekBar seek;
 private final ExecutorService work=Executors.newSingleThreadExecutor(),cleanup=Executors.newSingleThreadExecutor();
 private final AtomicBoolean active=new AtomicBoolean(),pending=new AtomicBoolean(),used=new AtomicBoolean();private final AtomicReference<NativeReaderSession<PixelFrame>> session=new AtomicReference<>();
 private int page=1;
 NativeReaderHostSurface(Activity a,FrameLayout parent,Provider p){activity=a;provider=p;overlay=new FrameLayout(a);overlay.setBackgroundColor(0xff17100e);
  LinearLayout body=new LinearLayout(a);body.setOrientation(LinearLayout.VERTICAL);
  image=new ImageView(a);image.setScaleType(ImageView.ScaleType.FIT_CENTER);image.setContentDescription("Página del cómic QA");body.addView(image,new LinearLayout.LayoutParams(-1,0,1));
  label=new TextView(a);label.setTextColor(0xffe7d9c0);label.setGravity(Gravity.CENTER);body.addView(label,new LinearLayout.LayoutParams(-1,-2));
  seek=new SeekBar(a);seek.setMax(109);seek.setProgress(0);seek.setContentDescription("Ir a página");seek.setEnabled(false);body.addView(seek,new LinearLayout.LayoutParams(-1,-2));
  seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){public void onStartTrackingTouch(SeekBar b){}public void onProgressChanged(SeekBar b,int value,boolean user){}public void onStopTrackingTouch(SeekBar b){int target=b.getProgress()+1;if(target!=page)request(target);}});
  LinearLayout buttons=new LinearLayout(a);previous=new Button(a);previous.setText("‹");previous.setContentDescription("Página anterior");next=new Button(a);next.setText("›");next.setContentDescription("Página siguiente");back=new Button(a);back.setText("×");back.setContentDescription("Volver al librero");
  for(Button b:new Button[]{previous,next,back})buttons.addView(b,new LinearLayout.LayoutParams(0,-2,1));body.addView(buttons);overlay.addView(body,new FrameLayout.LayoutParams(-1,-1));overlay.setVisibility(View.GONE);parent.addView(overlay,new FrameLayout.LayoutParams(-1,-1));
  previous.setOnClickListener(v->request(page-1));next.setOnClickListener(v->request(page+1));back.setOnClickListener(v->close());
 }
 /** Native button action only. No JavascriptInterface, no bridge operation. */
 void open(){if(!used.compareAndSet(false,true)||!active.compareAndSet(false,true))return;overlay.setVisibility(View.VISIBLE);android.util.Log.i("BH_NATIVE_READER_LAB","HOST_INTENT");label.setText("Preparando lectura…");previous.setEnabled(false);next.setEnabled(false);pending.set(true);
  work.execute(()->{try{NativeReaderSession<PixelFrame> s=provider.open(active::get);session.set(s);if(!active.get()){s.cancel();return;}s.initialize();render(s,s.initialPage());}
   catch(Exception e){failed();}});
 }
 private void request(int n){if(!active.get()||n<1||n>110||!pending.compareAndSet(false,true))return;android.util.Log.i("BH_NATIVE_READER_LAB","PAGE_REQUEST "+n);image.setImageDrawable(null);label.setText("Preparando página…");previous.setEnabled(false);next.setEnabled(false);seek.setEnabled(false);
  work.execute(()->{try{NativeReaderSession<PixelFrame> s=session.get();if(s==null)throw new IOException("No current session");s.releaseFrame();render(s,n);}catch(Exception e){failed();}});
 }
 private void render(NativeReaderSession<PixelFrame> s,int n)throws IOException{
  PixelFrame f=s.page(n);if(!s.mayPresent(f))throw new IOException("Frame stale");
  activity.runOnUiThread(()->{try{if(!active.get()||session.get()!=s||!s.mayPresent(f))return;
   image.setImageBitmap(f.bitmap());page=n;label.setText(n+" / 110");seek.setProgress(n-1);pending.set(false);previous.setEnabled(n>1);next.setEnabled(n<110);seek.setEnabled(true);android.util.Log.i("BH_NATIVE_READER_LAB","FRAME_PRESENT "+n);
  }catch(IOException|RuntimeException stale){failed();}});
 }
 private void failed(){activity.runOnUiThread(()->{if(active.get()){image.setImageDrawable(null);label.setText("Lectura no disponible");pending.set(false);previous.setEnabled(false);next.setEnabled(false);seek.setEnabled(false);android.util.Log.i("BH_NATIVE_READER_LAB","HOST_FAILED");}});}
 boolean visible(){return active.get();}
 /** Called on UI before lifecycle route is hidden. Blank synchronously;
  * revoke visibility immediately. Cleanup may run independently of decoder,
  * whose final owner/generation check rejects any late result. */
 @Override public void close(){if(!active.compareAndSet(true,false))return;image.setImageDrawable(null);overlay.setVisibility(View.GONE);pending.set(false);seek.setEnabled(false);android.util.Log.i("BH_NATIVE_READER_LAB","HOST_REVOKE");
  NativeReaderSession<PixelFrame> s=session.getAndSet(null);
  Future<?> retired=cleanup.submit(()->{try{if(s!=null)s.cancel();}catch(IOException ignored){}});
  work.execute(()->{try{retired.get();}catch(Exception ignored){}finally{android.util.Log.i("BH_NATIVE_READER_LAB","HOST_RELEASE");provider.released();}});
 }
 void destroy(){close();work.shutdown();cleanup.shutdown();}
}
