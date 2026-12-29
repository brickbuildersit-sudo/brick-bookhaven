package org.brick.bookhaven.r13;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;

/** Local MediaPlayer avoids WebView media-element switching/range races. */
final class AndroidRoomMusic implements RoomMusicController.Backend {
    private final Context context;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private Runnable pendingRamp;
    private NativePlayer fading;
    AndroidRoomMusic(Context context) { this.context=context; }
    @Override public RoomMusicController.Player open(String track) throws Exception {
        final String name;
        if("herbs".equals(track)) name="assets/music/herbs.ogg";
        else if("snow".equals(track)) name="assets/music/snow-queen.ogg";
        else throw new IllegalArgumentException("Unknown room theme");
        final MediaPlayer mp=new MediaPlayer();
        try(AssetFileDescriptor afd=context.getAssets().openFd(name)){
            mp.setAudioAttributes(new AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_GAME).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build());
            mp.setDataSource(afd.getFileDescriptor(), afd.getStartOffset(), afd.getLength());
            return new NativePlayer(mp);
        }catch(Exception e){mp.release();throw e;}
    }
    private static final class NativePlayer implements RoomMusicController.Player {
        final MediaPlayer mp; float current;
        NativePlayer(MediaPlayer mp){this.mp=mp;}
        @Override public void prepare(Runnable ready,Runnable error){
            mp.setOnErrorListener((p,w,e)->{error.run();return true;});
            mp.setOnPreparedListener(p->{p.setLooping(true);p.setVolume(0,0);ready.run();});
            mp.prepareAsync();
        }
        @Override public void setVolume(float gain){mp.setVolume(gain,gain);current=gain;}
        @Override public void start(){mp.start();}
        @Override public void pause(){if(mp.isPlaying())mp.pause();}
        @Override public void release(){mp.release();}
    }
    @Override public void cancelRamp(){if(pendingRamp!=null)handler.removeCallbacks(pendingRamp);pendingRamp=null;fading=null;}
    @Override public void ramp(RoomMusicController.Player player,float from,float to,Runnable finished){rampChecked(player,from,to,finished,()->{});}
    @Override public void rampChecked(RoomMusicController.Player player,float from,float to,Runnable finished,Runnable failed){
        cancelRamp();NativePlayer p=(NativePlayer)player;fading=p;final float start=p.current;
        final long begin=SystemClock.uptimeMillis();final long duration=to<start?120L:400L;
        if(Math.abs(start-to)<0.0001f){p.setVolume(to);finished.run();return;}
        pendingRamp=new Runnable(){@Override public void run(){
            if(fading!=p)return;float fraction=Math.min(1f,(SystemClock.uptimeMillis()-begin)/(float)duration);
            try{p.setVolume(start+(to-start)*fraction);}catch(Exception failure){cancelRamp();failed.run();return;}
            if(fraction<1f)handler.postDelayed(this,20);else{pendingRamp=null;fading=null;finished.run();}
        }};
        handler.post(pendingRamp);
    }
}
