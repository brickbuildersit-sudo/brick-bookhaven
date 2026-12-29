#!/usr/bin/env python3
from pathlib import Path
import hashlib, shutil,sys
source,original,target=map(Path,sys.argv[1:]);here=Path(__file__).resolve().parent
assert not target.exists()
def pin(p,h):
 b=p.read_bytes();assert hashlib.sha256(b).hexdigest()==h,('preimage drift',str(p));return b.decode()
def one(s,a,b):
 assert s.count(a)==1,('anchor',a[:120]);return s.replace(a,b)
n=source/'src/org/brick/bookhaven/r13'
main=pin(n/'MainActivity.java','95eb0ad2cfa17cf952a1b0c84dfd20e599df7c2ad4eb0e3d73152e41402469a9')
speech=pin(n/'NativeSpeechController.java','74ae061f97a3f7aea06596c0f51dc182f398c85bace5a5f06e352113b86d4bc2')
controller=pin(n/'RoomMusicController.java','5a94406f30caa7bf4c999aaa426a736d68c09f33fa8d4bfb8e248451bbda1938')
backend=pin(n/'AndroidRoomMusic.java','d60cb7b68fda259e689075af4d0aaecde58ff2d89215044a8d2c09eff0e6d715')
runtime=pin(original/'prototype/sound-runtime.mjs','d11a58652e769b35999be522bc48a3162ed24b7bfa2617e8cc1db78c9ab516ab')
mixer=pin(original/'prototype/sound-mixer.mjs','a2c67ab3ced5322fbd6e7cc4de8d7d13f5c9a13e936cd6281608018ebfc004fe')
main=one(main,'    private SecureSpeechChannel secureSpeech;','    private SecureSpeechChannel secureSpeech;\n    private SecureRoomMusicChannel secureRoomMusic;')
main=one(main,'        speech.bindSecureSpeech(secureSpeech);secureSpeech.install();','''        speech.bindSecureSpeech(secureSpeech);secureSpeech.install();
        secureRoomMusic=new SecureRoomMusicChannel(view,secureUpdates.url(),new SecureRoomMusicChannel.Port(){
            public org.json.JSONObject status()throws org.json.JSONException{return speech.secureRoomMusicStatus();}
            public void configure(String track,float gain,boolean enabled){speech.secureRoomMusicConfigure(track,gain,enabled);}
            public void revoke(){speech.revokeRoomMusic();}
        });
        speech.bindSecureRoomMusic(secureRoomMusic);secureRoomMusic.install();''')
main=one(main,'secureSpeech.started(url);speech.pageChanged();','secureSpeech.started(url);secureRoomMusic.started(url);speech.pageChanged();')
main=one(main,'destroyed=true;if(secureSpeech!=null)','destroyed=true;if(secureRoomMusic!=null){secureRoomMusic.close();secureRoomMusic=null;}if(secureSpeech!=null)')
for line in ['@JavascriptInterface public void setRoomMusic(String track,double gain,boolean enabled){if(speech!=null)speech.setRoomMusic(track,gain,enabled);}','@JavascriptInterface public String roomMusicState(){return speech==null?"{}":speech.roomMusicState();}']:
 # exact formatting is pinned below; no semantic pattern substitution.
 main=one(main,'        '+line+'\n','')
a=speech.index('        public void setRoomMusic(');b=speech.index('        public void installLocalVoices()',a)
speech=speech[:a]+'''    private SecureRoomMusicChannel secureRoomMusic;
    void bindSecureRoomMusic(SecureRoomMusicChannel channel){secureRoomMusic=channel;roomMusic.observe(()->{try{if(secureRoomMusic!=null)secureRoomMusic.event(roomMusicSnapshot());}catch(org.json.JSONException ignored){}});}
    void secureRoomMusicConfigure(String track,float gain,boolean enabled){
        if(!trusted.getAsBoolean()||roomMusic==null)throw new IllegalStateException("ROOM_MUSIC_DENIED");roomMusic.configure(track,gain,enabled);
    }
    void revokeRoomMusic(){if(roomMusic!=null)roomMusic.foreground(false);}
    private JSONObject roomMusicSnapshot()throws org.json.JSONException{RoomMusicController m=roomMusic;if(m==null)throw new IllegalStateException("ROOM_MUSIC_CLOSED");return new JSONObject().put("track",m.track()).put("phase",m.phase()).put("target",m.target()).put("applied",m.applied()).put("native",true).put("paused",!"playing".equals(m.phase()));}
    JSONObject secureRoomMusicStatus()throws org.json.JSONException{if(!trusted.getAsBoolean())throw new IllegalStateException("ROOM_MUSIC_DENIED");return roomMusicSnapshot();}
'''+speech[b:]
speech=one(speech,'void resume(){if(roomMusic!=null)roomMusic.foreground(true);}','void resume(){if(roomMusic!=null&&secureRoomMusic!=null&&secureRoomMusic.active())roomMusic.foreground(true);}')
# Room engine observation without exposing false live gain. Observer is per actual state change callback.
controller=one(controller,'        void cancelRamp();','        void cancelRamp();\n        default void rampChecked(Player player,float from,float to,Runnable finished,Runnable failed){try{ramp(player,from,to,finished);}catch(RuntimeException ex){failed.run();}}')
controller=one(controller,'    private volatile float target; private float current;','    private volatile float target; private float current;\n    private Runnable observer=()->{};private long rampEpoch;\n    void observe(Runnable cb){observer=cb==null?()->{}:cb;}\n    private void publish(){observer.run();}')
controller=one(controller,'        reconcile();\n    }\n    void foreground','        reconcile();publish();\n    }\n    void foreground')
controller=one(controller,'        reconcile();\n    }\n    private void reconcile','        reconcile();publish();\n    }\n    private void reconcile')
controller=one(controller,'        backend.cancelRamp();\n        if(prepared&&playing){try{player.pause();}catch(Exception ignored){}playing=false;}','        rampEpoch++;backend.cancelRamp();\n        if(prepared&&playing){try{player.pause();}catch(Exception failure){releaseCurrent();phase="error";publish();return;}playing=false;}')
controller=one(controller,'if(prepared&&player!=null)try{player.setVolume(0);}catch(Exception ignored){}','if(prepared&&player!=null)try{player.setVolume(0);}catch(Exception failure){releaseCurrent();phase="error";publish();return;}')
controller=one(controller,'if(player!=null&&prepared)phase="paused";','if(player!=null&&prepared)phase="paused";publish();')
controller=one(controller,'player=candidate;prepared=false;playing=false;current=0;phase="preparing";','player=candidate;prepared=false;playing=false;current=0;phase="preparing";publish();')
controller=one(controller,'prepared=true;phase="ready";reconcile();','prepared=true;phase="ready";publish();reconcile();')
controller=controller.replace('releaseCurrent();phase="error";}','releaseCurrent();phase="error";publish();}').replace('releaseCurrent();phase="error";\n','releaseCurrent();phase="error";publish();\n')
controller=one(controller,'            backend.ramp(candidate,current,destination,()->{if(candidate==player)current=destination;});','''            final long epoch=++rampEpoch;publish();backend.rampChecked(candidate,current,destination,
                ()->{if(candidate==player&&epoch==rampEpoch){current=destination;publish();}},
                ()->{if(candidate==player&&epoch==rampEpoch){releaseCurrent();phase="error";publish();}});''')
controller=one(controller,'        backend.cancelRamp();Player old=player;','        rampEpoch++;backend.cancelRamp();Player old=player;')
controller=one(controller,'    float target(){return target;}','    float target(){return target;}\n    float applied(){return current;}')
backend=one(backend,'    @Override public void ramp(RoomMusicController.Player player,float from,float to,Runnable finished){','''    @Override public void ramp(RoomMusicController.Player player,float from,float to,Runnable finished){rampChecked(player,from,to,finished,()->{});}
    @Override public void rampChecked(RoomMusicController.Player player,float from,float to,Runnable finished,Runnable failed){''')
backend=one(backend,'catch(Exception failure){cancelRamp();return;}','catch(Exception failure){cancelRamp();failed.run();return;}')
# Native bridge must be used on appasset origin; browser fallback only for browser mode.
mixer=one(mixer,'// R44: prerecorded, user-provided licensed music; a single streaming element and dedicated music bus.',"import {createRoomMusicPort,isNativeRoomMusic} from './room-music-port.mjs';\n// R44: prerecorded, user-provided licensed music; a single streaming element and dedicated music bus.")
mixer=one(mixer,'nativeMusicKey=null;','nativeMusicKey=null,nativeMusicPort=null,nativeMusicState=null,nativeMusicPending=false,nativeMusicDesired=null,nativeRevision=0,nativeAttempted=false,nativeDisposing=false;')
a=mixer.index(' function syncNativeMusic(');b=mixer.index(' function makeMusic()',a)
mixer=mixer[:a]+''' function initNativeMusic(){
  if(nativeAttempted)return;nativeAttempted=true;nativeMusicPort=createRoomMusicPort(host);
  if(!nativeMusicPort){musicError='native-music-unavailable';return;}
  nativeMusicPort.subscribe(value=>{nativeRevision++;nativeMusicState=value;if(value.phase==='error')musicError='native-music-error';});
  const before=nativeRevision;void nativeMusicPort.status().then(value=>{if(before===nativeRevision)nativeMusicState=value;}).catch(()=>{musicError='native-music-status';});
 }
 function flushNativeMusic(){
  if(disposed||nativeMusicPending||!nativeMusicPort||!nativeMusicDesired)return;
  const desired=nativeMusicDesired;if(desired.key===nativeMusicKey&&!desired.retry)return;desired.retry=false;
  nativeMusicPending=true;musicError=null;
  void nativeMusicPort.configure(desired.track,desired.gain,desired.active).then(()=>{nativeMusicKey=desired.key;}).catch(()=>{musicError='native-music-command';}).finally(()=>{nativeMusicPending=false;if(nativeDisposing)finishNativeDispose();else if(nativeMusicDesired!==desired)flushNativeMusic();});
 }
 function finishNativeDispose(){if(!nativeMusicPort||nativeMusicPending)return;nativeMusicPending=true;void nativeMusicPort.configure(prefs.track,0,false).catch(()=>{musicError='native-music-stop';}).finally(()=>nativeMusicPort.close());}
 function syncNativeMusic(retry){
  initNativeMusic();const target=targets(state,prefs),gain=target.music*target.master,active=gain>0&&!state.hidden;
  const key=JSON.stringify([prefs.track,Math.round(gain*10000)/10000,active]);
  if(nativeMusicDesired?.key!==key||retry&&musicError)nativeMusicDesired={key,track:prefs.track,gain,active,retry:!!(retry&&musicError)};
  flushNativeMusic();
 }
'''+mixer[b:]
mixer=one(mixer,"  const bridge=host.BookhavenAndroid;\n  if(typeof bridge?.setRoomMusic==='function'){syncNativeMusic(bridge,retry);return;}","  if(isNativeRoomMusic(host)){syncNativeMusic(retry);return;}")
a=mixer.index(' function nativeMusicSnapshot()');b=mixer.index(' function musicSnapshot(',a)
mixer=mixer[:a]+''' function nativeMusicSnapshot(){return isNativeRoomMusic(host)?nativeMusicState||{native:true,phase:'unavailable',error:musicError}:null;}
'''+mixer[b:]
mixer=one(mixer,"try{host.BookhavenAndroid?.setRoomMusic?.(prefs.track,0,false);}catch{}","nativeDisposing=true;finishNativeDispose();")
assert 'BookhavenAndroid?.setRoomMusic' not in mixer and 'roomMusicState()' not in mixer
shutil.copytree(source/'src',target/'src');shutil.copytree(source/'prototype',target/'prototype');n=target/'src/org/brick/bookhaven/r13'
for name,data in [('MainActivity.java',main),('NativeSpeechController.java',speech),('RoomMusicController.java',controller),('AndroidRoomMusic.java',backend)]: (n/name).write_text(data)
for name in ['ProductRoomMusicProtocol.java','SecureRoomMusicChannel.java']:shutil.copyfile(here/name,n/name)
(target/'prototype/sound-mixer.mjs').write_text(mixer);runtime=one(runtime,"import {createMixer,MUSIC_TRACKS} from './sound-mixer.mjs';","import {createMixer,MUSIC_TRACKS} from './sound-mixer.mjs';\nimport {isNativeRoomMusic} from './room-music-port.mjs';");runtime=one(runtime,'if(window.BookhavenAndroid){','if(isNativeRoomMusic(window)){');(target/'prototype/sound-runtime.mjs').write_text(runtime);shutil.copyfile(here/'room-music-port.mjs',target/'prototype/room-music-port.mjs')
print('STAGED isolated room music slice; legacy BookhavenAndroid remains for others')
