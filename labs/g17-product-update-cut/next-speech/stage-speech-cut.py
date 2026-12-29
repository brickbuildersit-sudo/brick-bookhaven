#!/usr/bin/env python3
"""Private stage of next product cut on reviewed updater candidate. No official app mutation."""
from pathlib import Path
import shutil,sys,hashlib
source,original,target=map(Path,sys.argv[1:]);here=Path(__file__).resolve().parent
if target.exists():raise SystemExit('fresh target required')
def pin(p,h):
 data=p.read_bytes();assert hashlib.sha256(data).hexdigest()==h,('preimage drift',p);return data.decode()
def one(s,a,b):
 assert s.count(a)==1,('anchor drift',a[:100]);return s.replace(a,b)
native=source/'src/org/brick/bookhaven/r13'
main=pin(native/'MainActivity.java','47bd344794b9bf25ebb27e7db513e73a3d28fcf78c53a081cea0c6a212280d0c')
speech=pin(native/'NativeSpeechController.java','14a780361465c33cef7af61cb95d59db43a0bda6b271d738c3da5aa28f8b0cc5')
decor=pin(original/'prototype/decor-runtime.mjs','112ba2febd49086c8529ff3876f9cc5ffddc076dcc0b20dffa741a4da328dfd9')
main=one(main,'    private SecureUpdateChannel secureUpdates;','    private SecureUpdateChannel secureUpdates;\n    private SecureSpeechChannel secureSpeech;')
main=one(main,'        view.addJavascriptInterface(speech.new LocalSpeech(), "BookhavenLocalSpeech");\n','')
main=one(main,'        secureUpdates.install(false); // No legacy fallback on missing AndroidX feature.', '''        secureUpdates.install(false); // No legacy fallback on missing AndroidX feature.
        secureSpeech=new SecureSpeechChannel(view,secureUpdates.url(),new SecureSpeechChannel.Port(){
            public org.json.JSONArray voices()throws org.json.JSONException{return speech.secureLocalVoices();}
            public boolean speak(String text,String voice,String id){return speech.secureLocalSpeak(text,voice,id);}
            public boolean stop(){return speech.secureLocalStop();}
        });
        speech.bindSecureSpeech(secureSpeech);secureSpeech.install();''')
main=one(main,'secureUpdates.started(url);speech.pageChanged();','secureUpdates.started(url);secureSpeech.started(url);speech.pageChanged();')
main=one(main,'                if (url != null && url.startsWith(ORIGIN + "/")) speech.installSpeechShim();\n','')
main=one(main,'destroyed=true;if(secureUpdates!=null)', 'destroyed=true;if(secureSpeech!=null){secureSpeech.close();secureSpeech=null;}if(secureUpdates!=null)')
main=one(main,'view.removeJavascriptInterface("BookhavenLocalSpeech");','')
assert main.count('addJavascriptInterface(')==1
# Preserve voice enumeration and existing BookhavenAndroid method contracts while removing annotated inner class.
a=speech.index('    public final class LocalSpeech {');b=speech.index('    private static String bounded',a)
voice_list=speech[a:speech.index('        @JavascriptInterface public void speak',a)]
voice_list=voice_list.replace('    public final class LocalSpeech {\n        @JavascriptInterface public String voices() {','    private JSONArray localVoiceList() {').replace('if(!bridgeTrusted.getAsBoolean())return "[]";','if(!bridgeTrusted.getAsBoolean())return new JSONArray();').replace('return result.toString();','return result;')
speech=speech[:a]+voice_list+'''    private SecureSpeechChannel secureSpeech;
    void bindSecureSpeech(SecureSpeechChannel channel){secureSpeech=channel;}
    JSONArray secureLocalVoices(){return localVoiceList();}
    boolean secureLocalSpeak(String text,String voice,String id){
        // Never disrupt an existing book narration or WAV export from a decorative action.
        if(closed||!trusted.getAsBoolean()||exportFile!=null||ReaderService.hasSession()||tts==null||tts.isSpeaking())return false;
        Voice selected=localVoice(voice);if(selected==null||!selected.getName().equals(voice)||text==null||text.trim().isEmpty()||text.length()>4000)return false;
        if(tts.setVoice(selected)!=TextToSpeech.SUCCESS)return false;
        tts.setSpeechRate(.95f);return tts.speak(text,TextToSpeech.QUEUE_FLUSH,null,id)==TextToSpeech.SUCCESS;
    }
    boolean secureLocalStop(){return tts!=null&&tts.stop()==TextToSpeech.SUCCESS;}
    private boolean releaseSecureSpeech(){return secureSpeech==null||secureSpeech.releaseForOtherCapability();}

'''+speech[b:]
speech=one(speech,'        public String availableVoices() { return new LocalSpeech().voices(); }','        public String availableVoices() { return localVoiceList().toString(); }')
speech=one(speech,'        public void cancel() { new LocalSpeech().stop(); }','        public void cancel() {activity.runOnUiThread(()->{if(trusted.getAsBoolean()&&releaseSecureSpeech()&&tts!=null)tts.stop();});}')
speech=one(speech,'@Override public void onStop(String id,boolean interrupted) { /* Explicit cancellation is not speech completion. */ }','@Override public void onStop(String id,boolean interrupted) {if(id!=null&&id.startsWith("local-"))notifySpeech(id,"stop"); /* Legacy explicit cancellation is not speech completion. */ }')
speech=one(speech,'window.__bookhavenVoicesChanged&&window.__bookhavenVoicesChanged();','')
speech=one(speech,'void pause(){if(roomMusic!=null)','void pause(){releaseSecureSpeech();if(roomMusic!=null)')
speech=one(speech,'void close(){closed=true;','void close(){if(secureSpeech!=null){secureSpeech.close();secureSpeech=null;}closed=true;')
speech=one(speech,'if(("pause".equals(command)||"stop".equals(command))&&tts!=null)tts.stop();','if(("pause".equals(command)||"stop".equals(command))&&tts!=null){releaseSecureSpeech();tts.stop();}')
speech=one(speech,'if(ReaderService.hasSession()||(tts!=null&&tts.isSpeaking()))','if(!releaseSecureSpeech()||ReaderService.hasSession()||(tts!=null&&tts.isSpeaking()))')
speech=one(speech,'if (exportFile!=null || id==null','if (!releaseSecureSpeech()||exportFile!=null || id==null')
speech=one(speech,'if(exportFile!=null){notifySpeech(id,"error");return;}','if(!releaseSecureSpeech()||exportFile!=null){notifySpeech(id,"error");return;}')
speech=one(speech,'            }else{\n                emit("window.__bookhavenSpeechEvent&&window.__bookhavenSpeechEvent("+JSONObject.quote(id)+","+JSONObject.quote(event)+")",null);\n            }','            }else if(id.startsWith("local-")&&secureSpeech!=null){secureSpeech.callback(id,event);}')
a=speech.index('    void installSpeechShim()');speech=speech[:a]+'}\n';speech=speech.replace('import android.webkit.JavascriptInterface;\n','')
assert 'LocalSpeech()' not in speech and '__bookhavenSpeechEvent' not in speech and 'installSpeechShim' not in main
# Native-origin path never calls browser speechSynthesis; decorator-specific events only.
decor=one(decor,"import {emitNarration} from './sound-mixer.mjs';","import {emitNarration} from './sound-mixer.mjs';\nimport {createDecorSpeech} from './speech-port.mjs';")
decor=one(decor,' let light=false,',' const decorSpeech=createDecorSpeech(window);\n let light=false,')
decor=one(decor,"window.speechSynthesis?.cancel();emitNarration('ended');","decorSpeech.stop();emitNarration('ended');")
a=decor.index(' function speak(line)');b=decor.index('\n const busy',a)
decor=decor[:a]+" function speak(line){void decorSpeech.speak(line,event=>emitNarration(event==='start'?'playing':'ended'));}"+decor[b:]
shutil.copytree(source/'src',target/'src');shutil.copytree(source/'prototype',target/'prototype')
n=target/'src/org/brick/bookhaven/r13';(n/'MainActivity.java').write_text(main);(n/'NativeSpeechController.java').write_text(speech)
for f in ['ProductSpeechProtocol.java','ProductSpeechSession.java','SecureSpeechChannel.java']:shutil.copyfile(here/f,n/f)
(target/'prototype/decor-runtime.mjs').write_text(decor);shutil.copyfile(here/'speech-port.mjs',target/'prototype/speech-port.mjs')
print('STAGED speech only atop staged updater; single remaining BookhavenAndroid legacy global')
