package org.brick.bookhaven.r13;

import org.json.*;

/** Typed native capability dispatch. Offline lab policy cannot authenticate or install. */
final class NativeCapabilityDispatcher {
    private final MainActivity.LegacySpeech legacy;
    private final NativeSpeechController.LocalSpeech speech;
    private final UpdateBridge updates;
    private final boolean fixtureDrive;
    NativeCapabilityDispatcher(MainActivity.LegacySpeech legacy,NativeSpeechController.LocalSpeech speech,UpdateBridge updates,boolean fixtureDrive){
        this.legacy=legacy;this.speech=speech;this.updates=updates;this.fixtureDrive=fixtureDrive;
    }
    Object invoke(String op,JSONArray a)throws JSONException {
        switch(op){
            case "snapshot": arity(a,0);return snapshot();
            case "saveReadingPosition": return save(a);
            case "forgetReadingPosition": arity(a,1);legacy.forgetReadingPosition(str(a,0,160));return legacy.readingPositions();
            case "localSpeak":case "localStop":case "speak":case "cancel":case "silence":
                return ForegroundSpeechDispatch.invoke(op,a,new ForegroundSpeechDispatch.SpeechPort(){
                    public void speak(String t,String i,String v,double r){legacy.speak(t,i,v,r);}
                    public void localSpeak(String t,String v,String i){speech.speak(t,v,i);}
                    public void cancel(){legacy.cancel();}
                    public void localStop(){speech.stop();}
                    public void silence(int ms,String i){legacy.silence(ms,i);}
                });
            default: return driveOrMedia(op,a);
        }
    }
    private Object driveOrMedia(String op,JSONArray a)throws JSONException {
        switch(op){
            // Valid shapes, but do not ever open real authentication/picker/install dialogs in this lab.
            case "connectOriginalLibrary": arity(a,0);requireDisabledCapability();legacy.connectOriginalLibrary();return JSONObject.NULL;
            case "connectOriginalLibraryV2": arity(a,0);if(!fixtureDrive)requireDisabledCapability();legacy.connectOriginalLibraryV2();return JSONObject.NULL;
            case "refreshOriginalLibrary": arity(a,0);requireDisabledCapability();legacy.refreshOriginalLibrary();return JSONObject.NULL;
            case "disconnectOriginalLibrary": arity(a,0);if(!fixtureDrive)requireDisabledCapability();legacy.disconnectOriginalLibrary();return JSONObject.NULL;
            case "updateLink": arity(a,0);requireDisabledCapability();updates.link();return JSONObject.NULL;
            case "updateDownload": arity(a,0);requireDisabledCapability();updates.download();return JSONObject.NULL;
            case "updateInstall": arity(a,0);requireDisabledCapability();updates.install();return JSONObject.NULL;
            case "installLocalVoices": arity(a,0);requireDisabledCapability();legacy.installLocalVoices();return JSONObject.NULL;
            case "setOriginalWifiOnly": arity(a,1);legacy.setOriginalWifiOnly(bool(a,0));return JSONObject.NULL;
            case "refreshOriginalLibraryV2": return catalog(a);
            case "cancelOriginalLibraryV2": arity(a,0);legacy.cancelOriginalLibraryV2();return JSONObject.NULL;
            case "importOriginalBook": return importBook(a);
            case "previewOriginalPdf": arity(a,1);legacy.previewOriginalPdf(pdfId(a,0));return JSONObject.NULL;
            case "previewOriginalPdfExplicit": arity(a,1);legacy.previewOriginalPdfExplicit(pdfId(a,0));return JSONObject.NULL;
            case "cancelOriginalPreview": arity(a,0);legacy.cancelOriginalPreview();return JSONObject.NULL;
            case "importOriginalPdf": arity(a,1);legacy.importOriginalPdf(pdfId(a,0));return JSONObject.NULL;
            case "downloadNetworkState": arity(a,0);return legacy.downloadNetworkState();
            case "availableDownloadBytes": arity(a,0);return legacy.availableDownloadBytes();
            case "updateStatus": arity(a,0);return updates.status();
            case "updateCancel": arity(a,0);updates.cancel();return JSONObject.NULL;
            case "updateCheck": return unlinkedCheck(a);
            default: return soundOrMedia(op,a);
        }
    }
    private Object soundOrMedia(String op,JSONArray a)throws JSONException{
        switch(op){
            case "endMedia": arity(a,0);legacy.endMedia();return JSONObject.NULL;
            case "setRoomMusic": arity(a,3);legacy.setRoomMusic(pattern(a,0,"herbs|snow",5),number(a,1,0,1),bool(a,2));return JSONObject.NULL;
            case "mediaState": return media(a);
            case "exportPassageWav": arity(a,3);String text=nonempty(a,0,3000),voice=nonempty(a,1,256),title=str(a,2,64);requireDisabledCapability();legacy.exportPassageWav(text,voice,title);return JSONObject.NULL;
            default: throw new IllegalArgumentException("operation");
        }
    }
    private Object catalog(JSONArray a){
        arity(a,2);String folder=str(a,0,512),cursor=str(a,1,4096);
        if(!folder.isEmpty()&&!OriginalDriveClient.v2Id(folder)||!cursor.isEmpty()&&!OriginalDriveClient.v2Cursor(cursor))throw new IllegalArgumentException("catalog");
        // Lab never has a token or catalog; root fetch would invoke remote transport. A nonempty unscoped
        // ID exercises the real native membership rejection, with no network because cache is empty.
        if(folder.isEmpty()&&!fixtureDrive)requireDisabledCapability();
        legacy.refreshOriginalLibraryV2(folder,cursor);return JSONObject.NULL;
    }
    private Object importBook(JSONArray a){
        arity(a,4);String id=str(a,0,512),format=str(a,1,4),version=str(a,2,80);
        if(!OriginalDriveClient.v2Id(id)||!OriginalDriveClient.v2Version(version)||OriginalDriveClient.capFor(format)<=0)throw new IllegalArgumentException("asset");
        long size=whole(a,3,1,OriginalDriveClient.capFor(format));
        legacy.importOriginalBook(id,format,version,size);return JSONObject.NULL;
    }
    private Object unlinkedCheck(JSONArray a)throws JSONException{
        arity(a,1);boolean manual=bool(a,0);
        // No vault token may be read by the network client: linked is denied in the isolated package.
        if(new JSONObject(updates.status()).optBoolean("linked",true))requireDisabledCapability();
        updates.check(manual);return JSONObject.NULL;
    }
    private Object media(JSONArray a){
        arity(a,9);String id=nonempty(a,0,160),title=str(a,1,140),chapter=str(a,4,75);
        int page=integer(a,2,0,Integer.MAX_VALUE),total=integer(a,3,1,Integer.MAX_VALUE);
        // Large art belongs to a future private native router, not this message channel.
        if(!str(a,5,0).isEmpty()||page>total)throw new IllegalArgumentException("media");
        boolean playing=bool(a,6),previous=bool(a,7),next=bool(a,8);
        // No foreground media-service permission in lab. Neutral, nonplaying state is safe.
        if(playing)requireDisabledCapability();
        legacy.mediaState(id,title,page,total,chapter,"",playing,previous,next);return JSONObject.NULL;
    }
    static final class LabBlocked extends RuntimeException{}
    private static void requireDisabledCapability(){throw new LabBlocked();} // Immutable offline lab policy; NO runtime flag enables network, prompts or install.
    private static String pdfId(JSONArray a,int i){String id=str(a,i,48);if(!OriginalDriveClient.validId(id))throw new IllegalArgumentException("pdf");return id;}
    private static String speechId(JSONArray a,int i){return pattern(a,i,"(bh|kids)-[0-9]{1,12}",17);}
    private static String nonempty(JSONArray a,int i,int max){String s=str(a,i,max);if(s.isEmpty())throw new IllegalArgumentException("empty");return s;}
    private static String pattern(JSONArray a,int i,String regex,int max){String s=str(a,i,max);if(!s.matches(regex))throw new IllegalArgumentException("pattern");return s;}
    private JSONObject snapshot()throws JSONException{
        JSONObject result=new JSONObject();
        putSnapshot(result,"readingPositions",legacy::readingPositions);
        putSnapshot(result,"speechReady",legacy::speechReady);
        putSnapshot(result,"availableVoices",legacy::availableVoices);
        putSnapshot(result,"voices",speech::voices);
        putSnapshot(result,"roomMusicState",legacy::roomMusicState);
        putSnapshot(result,"updateStatus",updates::status);
        putSnapshot(result,"downloadNetworkState",legacy::downloadNetworkState);
        putSnapshot(result,"availableDownloadBytes",legacy::availableDownloadBytes);
        return result;
    }
    private static void putSnapshot(JSONObject target,String field,java.util.function.Supplier<?> source)throws JSONException{
        try{target.put(field,source.get());}
        catch(RuntimeException|JSONException failure){
            // Fixed internal field name + exception class only. No state, message, token or stack.
            android.util.Log.i("BH_G17_REAL","SNAPSHOT_FAILED_"+field+"_"+failure.getClass().getSimpleName());
            throw failure;
        }
    }
    private JSONObject save(JSONArray a)throws JSONException{
        arity(a,6);
        boolean saved=legacy.saveReadingPosition(str(a,0,160),integer(a,1,0,2147483647),integer(a,2,0,2147483647),bool(a,3),
            whole(a,4,0,9007199254740991L),integer(a,5,0,2147483647));
        // ReadingPositionStore may keep a newer row: return authoritative read, never optimistic success.
        return new JSONObject().put("saved",saved).put("readingPositions",legacy.readingPositions());
    }
    private static void arity(JSONArray a,int n){if(a.length()!=n)throw new IllegalArgumentException("arity");}
    private static String str(JSONArray a,int i,int max){Object v=a.opt(i);if(!(v instanceof String)||((String)v).length()>max)throw new IllegalArgumentException("string");return (String)v;}
    private static boolean bool(JSONArray a,int i){Object v=a.opt(i);if(!(v instanceof Boolean))throw new IllegalArgumentException("bool");return (Boolean)v;}
    private static double number(JSONArray a,int i,double low,double high){Object v=a.opt(i);if(!(v instanceof Number))throw new IllegalArgumentException("number");double n=((Number)v).doubleValue();if(!Double.isFinite(n)||n<low||n>high)throw new IllegalArgumentException("range");return n;}
    private static long whole(JSONArray a,int i,long low,long high){double n=number(a,i,low,high);if(n!=Math.rint(n))throw new IllegalArgumentException("integer");return (long)n;}
    private static int integer(JSONArray a,int i,int low,int high){return (int)whole(a,i,low,high);}
}
