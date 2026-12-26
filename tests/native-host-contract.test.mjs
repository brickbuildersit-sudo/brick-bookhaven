import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source = name => readFileSync(new URL('../android-build/src/org/brick/bookhaven/r13/'+name+'.java',import.meta.url),'utf8');
function ABI(text){return [...text.matchAll(/@JavascriptInterface\s+public\s+(\w+)\s+(\w+)\s*\(([^)]*)\)/g)].map(([,rt,n,args])=>rt+' '+n+'('+args.split(',').filter(x=>x.trim()).map(x=>x.trim().split(/\s+/)[0]).join(',')+')').sort();}
const expected = [
  'String availableVoices()', 'String downloadNetworkState()', 'String readingPositions()', 'String roomMusicState()', 'boolean saveReadingPosition(String,int,int,boolean,long,int)', 'boolean speechReady()', 'long availableDownloadBytes()', 'void cancel()', 'void cancelOriginalLibraryV2()', 'void cancelOriginalPreview()', 'void connectOriginalLibrary()', 'void connectOriginalLibraryV2()', 'void disconnectOriginalLibrary()', 'void endMedia()', 'void exportPassageWav(String,String,String)', 'void forgetReadingPosition(String)', 'void importOriginalBook(String,String,String,long)', 'void importOriginalPdf(String)', 'void installLocalVoices()', 'void mediaState(String,String,int,int,String,String,boolean,boolean,boolean)', 'void previewOriginalPdf(String)', 'void previewOriginalPdfExplicit(String)', 'void refreshOriginalLibrary()', 'void refreshOriginalLibraryV2(String,String)', 'void setOriginalWifiOnly(boolean)', 'void setRoomMusic(String,double,boolean)', 'void silence(int,String)', 'void speak(String,String,String,double)'
].sort();
test('Android bridge preserves exact legacy ABI and separates offline speech capability',()=>{
  const host=source('MainActivity'), speech=source('NativeSpeechController');
  assert.deepEqual(ABI(host),expected);
  assert.deepEqual(ABI(speech),['String voices()','void speak(String,String,String)','void stop()'].sort());
  assert.match(host,/addJavascriptInterface\(speech\.new LocalSpeech\(\), "BookhavenLocalSpeech"\)/);
  assert.match(host,/addJavascriptInterface\(new LegacySpeech\(\), "BookhavenAndroid"\)/);
  assert.match(host,/addJavascriptInterface\(new UpdateBridge/);
  assert.deepEqual(ABI(source('NativeDriveController')),[]);
  assert.deepEqual(ABI(source('NativeDocumentPicker')),[]);
});
test('Android host wiring owns no document chooser, speech engine, or Drive catalog state',()=>{
  const host=source('MainActivity'), drive=source('NativeDriveController'), speech=source('NativeSpeechController'), picker=source('NativeDocumentPicker');
  for(const token of ['TextToSpeech','driveFiles','driveTitles','driveV2Books','exportFile','ValueCallback<Uri[]> chooser','OriginalDriveClient','new RoomMusicController']) assert.ok(!host.includes(token),token);
  for(const module of [drive,speech,picker]) assert.doesNotMatch(module,/import android\.webkit\.WebView;|WebView view|evaluateJavascript\(/);
  assert.match(drive,/bridgeTrusted\.getAsBoolean\(\)&&!destroyed\?networkState\(\)/);
  assert.match(drive,/if\(destroyed\|\|!trusted\.getAsBoolean\(\)\)\{Arrays\.fill\(password/);
  assert.match(picker,/if\(!trusted\.getAsBoolean\(\)\)\{close\(\);return;/);
  assert.match(picker,/"content"\.equals\(candidate\.getScheme\(\)\)/);
  assert.match(host,/settings\.setAllowFileAccess\(false\)/);
  assert.match(host,/settings\.setBlockNetworkLoads\(true\)/);
});
