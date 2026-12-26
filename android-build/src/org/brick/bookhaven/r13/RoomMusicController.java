package org.brick.bookhaven.r13;

/** Main-thread state machine. Backend prepares a single local compressed track.
 * Tracks are enum-like IDs from the app, never user-provided URLs. */
final class RoomMusicController {
    interface Player {
        void prepare(Runnable ready, Runnable error) throws Exception;
        void setVolume(float gain);
        void start();
        void pause();
        void release();
    }
    interface Backend {
        Player open(String track) throws Exception;
        void ramp(Player player, float from, float to, Runnable finished);
        void cancelRamp();
    }
    final Backend backend;
    private Player player;
    private volatile String track = "herbs", phase = "idle";
    private boolean enabled, foreground = true, prepared, playing, closed;
    private volatile float target; private float current;
    RoomMusicController(Backend backend) { this.backend = backend; }
    void configure(String id, float gain, boolean active) {
        if(closed || !("herbs".equals(id)||"snow".equals(id)) || !Float.isFinite(gain)) return;
        boolean changed=!id.equals(track);
        track=id;target=Math.max(0f,Math.min(1f,gain));enabled=active&&target>0f;
        if(changed)releaseCurrent();
        reconcile();
    }
    void foreground(boolean value) {
        if(closed)return;
        foreground=value;
        reconcile();
    }
    private void reconcile() {
        if(closed)return;
        if(!foreground||!enabled){pauseCurrent();return;}
        if(player==null){prepareCurrent();return;}
        if(prepared)startOrRamp();
    }
    private void pauseCurrent() {
        // No hidden playback, no second player, keep the selected position.
        backend.cancelRamp();
        if(prepared&&playing){try{player.pause();}catch(Exception ignored){}playing=false;}
        current=0;
        if(prepared&&player!=null)try{player.setVolume(0);}catch(Exception ignored){}
        if(player!=null&&prepared)phase="paused";
    }
    private void prepareCurrent() {
        try{
            final Player candidate=backend.open(track);
            player=candidate;prepared=false;playing=false;current=0;phase="preparing";
            candidate.prepare(()->{
                if(candidate!=player||closed)return;
                prepared=true;phase="ready";reconcile();
            },()->{
                if(candidate!=player||closed)return;
                releaseCurrent();phase="error";
            });
        }catch(Exception error){releaseCurrent();phase="error";}
    }
    private void startOrRamp() {
        try{
            if(!playing){player.setVolume(0);current=0;player.start();playing=true;phase="playing";}
            final Player candidate=player;final float destination=target;
            backend.ramp(candidate,current,destination,()->{if(candidate==player)current=destination;});
        }catch(Exception failure){releaseCurrent();phase="error";}
    }
    private void releaseCurrent() {
        backend.cancelRamp();Player old=player;player=null;prepared=false;playing=false;current=0;phase="idle";
        if(old!=null)try{old.release();}catch(Exception ignored){}
    }
    void close(){closed=true;releaseCurrent();}
    String phase(){return phase;}
    String track(){return track;}
    float target(){return target;}
}
