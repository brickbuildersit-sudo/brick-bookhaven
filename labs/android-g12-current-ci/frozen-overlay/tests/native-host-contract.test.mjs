import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source = name => readFileSync(new URL('../android-build/src/org/brick/bookhaven/r13/'+name+'.java',import.meta.url),'utf8');
function ABI(text){return [...text.matchAll(/@JavascriptInterface\s+public\s+(\w+)\s+(\w+)\s*\(([^)]*)\)/g)].map(([,rt,n,args])=>rt+' '+n+'('+args.split(',').filter(x=>x.trim()).map(x=>x.trim().split(/\s+/)[0]).join(',')+')').sort();}
const expected = ['String availableVoices()', 'boolean speechReady()', 'void cancel()', 'void endMedia()', 'void exportPassageWav(String,String,String)', 'void installLocalVoices()', 'void mediaState(String,String,int,int,String,String,boolean,boolean,boolean)', 'void silence(int,String)', 'void speak(String,String,String,double)'].sort();
test('Staged native bridge retires 19 former facade methods plus decor/updater globals, remaining reader ABI explicit',()=>{
 const host=source('MainActivity'),speech=source('NativeSpeechController');
 assert.deepEqual(ABI(host),expected);assert.deepEqual(ABI(speech),[]);
 assert.doesNotMatch(host,/addJavascriptInterface[^;]*"BookhavenLocalSpeech"|addJavascriptInterface[^;]*"BookhavenUpdates"/);
 assert.match(host,/addJavascriptInterface\(new LegacySpeech\(\), "BookhavenAndroid"\)/);
 for(const channel of ['SecureUpdateChannel','SecureSpeechChannel','SecureRoomMusicChannel','SecureDriveCatalogChannel','SecureDriveTransferChannel'])assert.match(host,new RegExp('new '+channel+'\\('));
 assert.deepEqual(ABI(source('NativeDriveController')),[]);assert.deepEqual(ABI(source('NativeDocumentPicker')),[]);
});
test('Android host wiring owns no document chooser, speech engine, or Drive catalog state',()=>{
  const host=source('MainActivity'), drive=source('NativeDriveController'), speech=source('NativeSpeechController'), picker=source('NativeDocumentPicker');
  for(const token of ['TextToSpeech','driveFiles','driveTitles','driveV2Books','exportFile','ValueCallback<Uri[]> chooser','OriginalDriveClient','new RoomMusicController']) assert.ok(!host.includes(token),token);
  for(const module of [drive,speech,picker]) assert.doesNotMatch(module,/import android\.webkit\.WebView;|WebView view|evaluateJavascript\(/);
  assert.match(drive,/bridgeTrusted\.getAsBoolean\(\)&&!destroyed\?networkState\(\)/);
  assert.match(drive,/if\(destroyed\|\|promptGeneration!==?driveGeneration\|\|!trusted\.getAsBoolean\(\)\)\{Arrays\.fill\(password/);
  assert.match(drive,/JSONObject typedTransferConstraints\(\)\{\s*requireCatalogHost\(\)/);
  assert.match(picker,/if\(!trusted\.getAsBoolean\(\)\)\{close\(\);return;/);
  assert.match(picker,/"content"\.equals\(candidate\.getScheme\(\)\)/);
  assert.match(host,/settings\.setAllowFileAccess\(false\)/);
  assert.match(host,/settings\.setBlockNetworkLoads\(true\)/);
});
