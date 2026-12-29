// Stage-only LAB57. No production source changes or bridge timeout increase.
import {readFileSync,writeFileSync,copyFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
const out=resolve(process.argv[2]),source=resolve(process.argv[3]),p=join(out,'assets/prototype'),j=join(out,'src/org/brick/bookhaven/r13');
const once=(s,a,b)=>{if(s.split(a).length!==2)throw Error('Stage preimage '+a.slice(0,90));return s.replace(a,b);};
function patch(file,steps){let s=readFileSync(file,'utf8');for(const [a,b] of steps)s=once(s,a,b);writeFileSync(file,s);}
copyFileSync(join(source,'labs/native-durable-media/game-vertical/library-raster-coverage.mjs'),join(p,'library-raster-coverage.mjs'));
const game=join(p,'game.mjs');let s=readFileSync(game,'utf8');
s=once(s,"function frame(ts){","let ciRasterCovered=false;function frame(ts){");
s=once(s,"update(dt);draw();refreshSceneContext(ts);","update(dt);const covered=canSkipRoomRaster($('sheet'),cv);if(covered!==ciRasterCovered){ciRasterCovered=covered;console.info('BH_UI_TRACE RASTER '+(covered?'suspended':'resumed')+' '+Math.round(performance.now()));}if(!covered)draw();refreshSceneContext(ts);");
writeFileSync(game,"import {canSkipRoomRaster} from './library-raster-coverage.mjs';\n"+s);
patch(join(p,'secure-native.mjs'),[
 ["pending.delete(id);clearTimeout(item.timer);item[fn](value);","pending.delete(id);clearTimeout(item.timer);console.info('BH_UI_TRACE JS_SETTLE '+item.op+' '+id+' '+Math.round(performance.now()-item.sent)+' '+(fn==='resolve'?'ok':value?.message==='BRIDGE_TIMEOUT'?'timeout':'error'));item[fn](value);"],
 ["    if(closed||reply?.nav!==nav||!Number.isSafeInteger(reply.id)||!pending.has(reply.id)||typeof reply.ok!=='boolean')return;","    if(closed||reply?.nav!==nav||!Number.isSafeInteger(reply.id)||typeof reply.ok!=='boolean')return;if(!pending.has(reply.id)){console.info('BH_UI_TRACE JS_LATE '+reply.id);return;}"],
 ["      pending.set(id,{resolve,reject,timer});","      pending.set(id,{resolve,reject,timer,op,sent:performance.now()});console.info('BH_UI_TRACE JS_SEND '+op+' '+id);"]
]);
patch(join(j,'SecureNativeChannel.java'),[
 ['            dispatcher.submit((String)op,(JSONArray)args,(success,value)->owner.post(()->{\n                admission.leave();\n                if(active())try{respond(reply,id,success,value);}catch(JSONException failure){log("DROP_REPLY");}\n            }));',`            final long requestAt=android.os.SystemClock.elapsedRealtime();
            final String traceOp=((String)op).matches("[A-Za-z]{1,40}")?(String)op:"denied";
            android.util.Log.i("BH_UI_TRACE","NATIVE_REQUEST "+traceOp+" "+id);
            dispatcher.submit((String)op,(JSONArray)args,(success,value)->{
                final long done=android.os.SystemClock.elapsedRealtime();
                android.util.Log.i("BH_UI_TRACE","NATIVE_DONE "+traceOp+" "+id+" "+(done-requestAt)+" "+(success?"ok":"error"));
                owner.post(()->{
                    admission.leave();
                    android.util.Log.i("BH_UI_TRACE","NATIVE_POST "+traceOp+" "+id+" "+(android.os.SystemClock.elapsedRealtime()-done));
                    if(active())try{respond(reply,id,success,value);}catch(JSONException failure){log("DROP_REPLY");}
                });
            });`]
]);
patch(join(j,'NativeGameLabActivity.java'),[
 ['            WebView.setWebContentsDebuggingEnabled(false);',`            WebView.setWebContentsDebuggingEnabled(false);
            web.setWebChromeClient(new WebChromeClient(){
                @Override public boolean onConsoleMessage(ConsoleMessage message){
                    String m=message.message();
                    if(m!=null&&m.matches("BH_UI_TRACE (?:JS_SEND|JS_SETTLE|JS_LATE|RASTER) [a-zA-Z0-9_. :+-]{1,130}")){
                        android.util.Log.i("BH_UI_TRACE",m.substring("BH_UI_TRACE ".length()));
                    }
                    return true;
                }
            });`]
]);
console.log('PASS strict opaque panel raster guard and scoped operation/latency-only telemetry staged; no timeout/admission mutation');
