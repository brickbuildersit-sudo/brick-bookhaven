#!/usr/bin/env python3
"""Convert only pinned staged controller callback sinks to typed events."""
import hashlib,pathlib,sys
root=pathlib.Path(sys.argv[1])
def read(name,expected=None):
 p=root/name
 raw=p.read_bytes()
 if expected:
  blob=hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()
  if blob!=expected:raise SystemExit('Typed overlay source mismatch: '+name)
 return p,raw.decode()
def replace(s,a,b):
 if s.count(a)!=1:raise SystemExit('Typed overlay anchor mismatch: '+a[:100])
 return s.replace(a,b)
def stage_speech():
 p,s=read('NativeSpeechController.java','4ac073877100a11b4ed38f0c958578a08aa4b51a')
 s=s.replace('java.util.function.Consumer<String> dispatch','java.util.function.BiConsumer<String,Object> dispatch')
 s=replace(s,'private void emit(String javascript,Object ignored){if(trusted.getAsBoolean())dispatch.accept(javascript);}', '''private void emit(String event,Object detail){if(trusted.getAsBoolean())dispatch.accept(event,detail);}
     private static JSONObject detail(Object... fields){
         JSONObject result=new JSONObject();try{for(int i=0;i<fields.length;i+=2)result.put((String)fields[i],fields[i+1]);}catch(Exception ignored){}
         return result;
     }''')
 # Match exact pinned statement by its source line; no evaluated strings from callbacks.
 replacements={
  'emit("window.__bookhavenVoicesChanged': 'emit("bh-native-tts",detail("type","voices","id",""));',
  'emit("window.dispatchEvent(new CustomEvent(\'bh-media-control\'': 'emit("bh-media-control",command);',
  'emit("window.dispatchEvent(new CustomEvent(\'bh-wav-export\'': 'emit("bh-wav-export",detail("state",state,"message",message));',
  'emit("window.dispatchEvent(new CustomEvent(\'bh-native-tts\',{detail:{id:"+JSONObject.quote(id)+",type:\'range\'': 'emit("bh-native-tts",detail("id",id,"type","range","offset",offset));',
  'emit("window.dispatchEvent(new CustomEvent(\'bh-native-tts\',{detail:{id:"+JSONObject.quote(id)+",type:"+JSONObject.quote(event)': 'emit("bh-native-tts",detail("id",id,"type",event));',
  'emit("window.__bookhavenSpeechEvent': 'emit("bh-local-speech",detail("id",id,"type",event));',
  'emit("(function(){if(window.__bookhavenSpeechInstalled': '// JS shim is bundled; no injected script.'
 }
 for anchor,new in replacements.items():
  lines=[x for x in s.splitlines() if anchor in x]
  if len(lines)!=1:raise SystemExit('Speech callback mismatch: '+anchor)
  line=lines[0]
  if anchor.startswith('emit("window.__bookhavenVoicesChanged'):
   replacement='            activity.runOnUiThread(() -> { '+new+' });'
  elif "bh-media-control" in anchor:
   replacement=line[:line.index(anchor)]+new+'}'
  else:replacement=line[:len(line)-len(line.lstrip())]+new
  s=replace(s,line,replacement)
 if 'window.dispatchEvent' in s or 'window.__bookhaven' in s:raise SystemExit('Legacy speech script remains')
 p.write_text(s,encoding="utf-8",newline="\n")
if len(sys.argv)==3 and sys.argv[2]=='--speech-only':
 stage_speech()
 raise SystemExit(0)
p,s=read('NativeDriveController.java','4ee5942f511155eddff503f2b46d10da0b54dcb2')
s=s.replace('java.util.function.Consumer<String> emit','java.util.function.BiConsumer<String,Object> emit')
s=replace(s,'emit.accept("window.dispatchEvent(new CustomEvent(\'bh-original-library\',{detail:"+data.toString()+"}))");','emit.accept("bh-original-library",data);')
if 'window.dispatchEvent' in s:raise SystemExit('Legacy Drive script remains')
p.write_text(s,encoding="utf-8",newline="\n")
stage_speech()
# The disposable lab cannot materialize an unbounded native position map. Do not
# silently truncate: 513th row or SQLite failure rejects the command explicitly.
p,s=read('ReadingPositionStore.java','641c823e242bf97e544870ecee2af28d4328d57e')
s=replace(s,'null, null, null, null, null)) {','null, null, null, null, null, "513")) {')
s=replace(s,'                while (rows.moveToNext()) {','                int count=0;while (rows.moveToNext()) {\n                    if(++count>512)throw new IllegalStateException("LAB_POSITION_LIMIT");')
s=replace(s,'            } catch (Exception ignored) { }\n            return result.toString();','            } catch (Exception failure) {throw new IllegalStateException("LAB_POSITION_SNAPSHOT_UNAVAILABLE",failure);}\n            return result.toString();')
p.write_text(s,encoding="utf-8",newline="\n")
p,s=read('MainActivity.java') # prior stage.py checked exact MainActivity git blob already
s=replace(s,'js->{if(view!=null&&trustedDrivePage())view.evaluateJavascript(js,null);}','this::emitSecureEvent') if s.count('js->{if(view!=null&&trustedDrivePage())view.evaluateJavascript(js,null);}')==1 else s.replace('js->{if(view!=null&&trustedDrivePage())view.evaluateJavascript(js,null);}','this::emitSecureEvent')
if s.count('this::emitSecureEvent')!=2:raise SystemExit('Main callback mismatch')
old='updates=new UpdateController(this,j->{if(view!=null&&trustedDownloadBridge)view.evaluateJavascript("window.dispatchEvent(new CustomEvent(\'bh-private-update\',{detail:"+j.toString()+"}))",null);});'
s=replace(s,old,'updates=new UpdateController(this,j->emitSecureEvent("bh-private-update",j));')
s=replace(s,'    @Override public void onBackPressed() {\n        if(view==null){super.onBackPressed();return;}\n        view.evaluateJavascript("(function(){var x=document.getElementById(\'sheet\');if(x&&!x.hidden){var y=document.getElementById(\'close\');if(y){y.click();return true;}}return false;})();",result->{if(!"true".equals(result))finish();});\n    }','    @Override public void onBackPressed(){finish();} // Lab fixture has no game sheets.')
old=[line for line in s.splitlines() if '@Override protected void onResume()' in line]
if len(old)!=1:raise SystemExit('Resume callback mismatch')
s=replace(s,old[0],'''    @Override protected void onResume(){super.onResume();if(view!=null){view.onResume();emitSecureEvent("bh-native-resume",org.json.JSONObject.NULL);}if(speech!=null)speech.resume();}
    private void emitSecureEvent(String name,Object detail){if(trustedBridgeCall())secure.event(name,detail);}''')
if 'evaluateJavascript(' in s or 'addJavascriptInterface(' in s:raise SystemExit('Legacy script/interface registration remains')
p.write_text(s,encoding="utf-8",newline="\n")
