"""Stage exact actual modules, cut3 native vault, G17 hardened channel. No user assets."""
import hashlib,pathlib,shutil,sys,subprocess
lab,source,authority,g17,pdf,vendor_out,out=map(pathlib.Path,sys.argv[1:])
# source: integrated repo prototype; authority: canonical integrated lab root; g17: hardened source directory
# Verified 35 transitive prototype module Git blobs at exact 8e1ed913; fail closed on drift.
for line in (lab/'tests/exact-prototype-blobs.txt').read_text().splitlines():
 expected,name=line.split('  ',1);data=(source/'prototype'/name).read_bytes()
 actual=hashlib.sha1(('blob '+str(len(data))+'\0').encode()+data).hexdigest()
 if actual!=expected:raise SystemExit('Prototype dependency preimage changed: '+name)
assets=out/'assets/prototype';assets.mkdir(parents=True)
for p in (source/'prototype').glob('*.mjs'):shutil.copyfile(p,assets/p.name)
# Only these explicit LAB feature seams may overlay the pinned source.
for p in ('library-repository.mjs','native-library-lab.mjs','pdf-library.mjs'):shutil.copyfile(lab.parents[2]/'prototype'/p,assets/p)
for p in (lab/'assets').iterdir():shutil.copyfile(p,assets/p.name)
def exact(p,sha):
 if hashlib.sha256(p.read_bytes()).hexdigest()!=sha:raise SystemExit('Unexpected G17/vendor preimage '+p.name)
exact(g17/'src/SecureNativeChannel.java','6c2e1b2f38e4cd0f670979d5f100ccb3e4cdb89398725031b8d3880247bdf970')
exact(g17/'src/SecureAdmission.java','3e6ba06d81fd08b3ca68a071bbf57fc26a7bede65045b20b6869ceb43e1c5ab2')
exact(g17/'src/SecureEventSchema.java','fe401c0bd08e404f24d24c0adc755a7ec851875d6865056f4e538e977994c802')
exact(g17/'assets/prototype/secure-native.mjs','8e7aa460c48a39d723e784ec9a21b237514d8dd5d6eaecfe804862456073b07a')
exact(pdf/'pdf.min.mjs','522ad2c83bc8a0010e7f0cc60d0892b77c8d2bf2c9702dc12288311d94270f42')
exact(pdf/'pdf.worker.min.mjs','b4c8353ded0d88d2e2009574a29eb4e0c3ff7e942ecdf51ef5f71566a9667f31')
shutil.copyfile(g17/'assets/prototype/secure-native.mjs',assets/'secure-native.mjs')
shutil.copytree(pdf,assets/'vendor/pdfjs')
# exact G17 admission/origin/nonce/replay mechanism reused; replace only dispatcher/lifecycle for async storage.
target=out/'src/org/brick/bookhaven/r13';target.mkdir(parents=True)
channel=(g17/'src/SecureNativeChannel.java').read_text()
def replace_once(old,new):
 global channel
 if channel.count(old)!=1:raise SystemExit('G17 stage anchor changed: '+old[:50])
 channel=channel.replace(old,new)
replace_once('private final NativeCapabilityDispatcher dispatcher;', '''private lab.bookhaven.logical.VerticalStoragePort dispatcher;
    private final java.util.concurrent.ExecutorService storage=java.util.concurrent.Executors.newSingleThreadExecutor();
    private final java.util.concurrent.atomic.AtomicBoolean inFlight=new java.util.concurrent.atomic.AtomicBoolean();''')
replace_once('SecureNativeChannel(WebView view,NativeCapabilityDispatcher actions){owner=view;dispatcher=actions;}', '''SecureNativeChannel(WebView view){owner=view;}
    void bind(lab.bookhaven.logical.VerticalStoragePort port){if(dispatcher!=null)throw new IllegalStateException("bound");dispatcher=port;}''')
replace_once('active=false;closed=true;eventProxy=null;admission.close();','''if(closed)return;
        active=false;closed=true;eventProxy=null;admission.close();
        if(dispatcher!=null){dispatcher.revoke();storage.submit(()->{try{dispatcher.close();}catch(Exception ignored){}});}storage.shutdown();''')
old='''                Object value=dispatcher.invoke((String)op,(JSONArray)args);
                if(active())respond(reply,id,true,value);
            }catch(IllegalArgumentException bad){respond(reply,id,false,"DENIED");log("DENY_OPERATION");}
             catch(NativeCapabilityDispatcher.LabBlocked restricted){respond(reply,id,false,"LAB_CAPABILITY_DISABLED");log("DENY_LAB_POLICY");}
             catch(RuntimeException|JSONException failure){respond(reply,id,false,"NATIVE_OPERATION_FAILED");log("DENY_OPERATION_FAILED");}'''
new='''                if(dispatcher==null||!((String)op).startsWith("library")||!inFlight.compareAndSet(false,true)){respond(reply,id,false,"STORAGE_BUSY_OR_DENIED");return;}
                storage.submit(()->{
                    Object value;boolean ok;
                    try{value=dispatcher.invoke((String)op,(JSONArray)args);ok=true;}
                    catch(Exception failure){value="STORAGE_OPERATION_FAILED";ok=false;log("DENY_STORAGE");}
                    final Object receipt=value;final boolean success=ok;
                    owner.post(()->{inFlight.set(false);if(active())try{respond(reply,id,success,receipt);}catch(JSONException denied){log("DROP_REPLY");}});
                });
            }catch(RuntimeException|JSONException failure){inFlight.set(false);respond(reply,id,false,"STORAGE_OPERATION_FAILED");}'''
replace_once(old,new)
(target/'SecureNativeChannel.java').write_text(channel)
for name in ('SecureAdmission.java','SecureEventSchema.java'):shutil.copyfile(g17/'src'/name,target/name)
shutil.copyfile(lab/'android/VerticalLabActivity.java',target/'VerticalLabActivity.java')
logical=out/'src/lab/bookhaven/logical';logical.mkdir(parents=True)
for sub in ('logical/src/lab/bookhaven/logical','logical/normalized/src/lab/bookhaven/logical','logical/derived/src/lab/bookhaven/logical'):
 for p in (authority/sub).glob('*.java'):shutil.copyfile(p,logical/p.name)
for p in (authority/'src/lab/bookhaven').glob('*.java'):shutil.copyfile(p,logical.parent/p.name)
shutil.copyfile(lab/'src/lab/bookhaven/logical/VerticalStoragePort.java',logical/'VerticalStoragePort.java')
subprocess.run([sys.executable,str(lab/'tests/make-fixtures.py'),str(out/'assets/fixtures')],check=True)
