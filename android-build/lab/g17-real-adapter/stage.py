#!/usr/bin/env python3
"""Generate an isolated lab-only MainActivity from pinned byte-identical source."""
import hashlib,pathlib,shutil,sys,subprocess
src,out=map(pathlib.Path,sys.argv[1:])
relative='android-build/src/org/brick/bookhaven/r13'
base=src/relative
dest=out/'src/org/brick/bookhaven/r13'
shutil.copytree(base,dest,dirs_exist_ok=True)
main=dest/'MainActivity.java'
raw=main.read_bytes().replace(b'\r\n',b'\n')
# Exact pinned git blob still required, even when Windows checkout materializes CRLF.
blob=hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()
if blob!='ef7eae6cb3ab5a4f0875cf686c1985bacef97f3d':raise SystemExit('MainActivity base mismatch')
s=raw.decode()
def replace(a,b):
 global s
 if s.count(a)!=1:raise SystemExit('Overlay anchor mismatch: '+a[:60])
 s=s.replace(a,b)
replace('private UpdateController updates;','private UpdateController updates;\n    private SecureNativeChannel secure;')
replace('view.addJavascriptInterface(speech.new LocalSpeech(), "BookhavenLocalSpeech");','// Secure lab never registers a legacy JS object.')
replace('view.addJavascriptInterface(new LegacySpeech(), "BookhavenAndroid");','')
replace('view.addJavascriptInterface(new UpdateBridge(()->trustedBridgeCall()?updates:null),"BookhavenUpdates");','secure=new SecureNativeChannel(view,new NativeCapabilityDispatcher(new LegacySpeech(),speech.new LocalSpeech(),new UpdateBridge(()->trustedBridgeCall()?updates:null),false));')
replace('return !isLocal(req.getUrl()) || (req.isForMainFrame() && !isPageRoute(req.getUrl().getPath()));','return req.isForMainFrame() || !isLocal(req.getUrl());')
replace('Uri page=Uri.parse(url==null?"":url);trustedDownloadBridge=isLocal(page)&&isPageRoute(page.getPath());speech.pageChanged();','secure.started(url);trustedDownloadBridge=false;speech.pageChanged();')
replace('Uri page=Uri.parse(url==null?"":url);trustedDownloadBridge=isLocal(page)&&isPageRoute(page.getPath());\n                if (url != null && url.startsWith(ORIGIN + "/")) speech.installSpeechShim();','secure.finished(url);trustedDownloadBridge=secure.active();')
replace('view.loadUrl(HOME);','if(secure.install(getIntent().getBooleanExtra("forceUnsupported",false)))view.loadUrl(secure.url());else {android.widget.TextView denied=new android.widget.TextView(this);denied.setText("SECURE_FEATURE_UNAVAILABLE");setContentView(denied);}')
replace('return trustedDownloadBridge&&!destroyed&&!isFinishing();','return secure!=null&&secure.active()&&trustedDownloadBridge&&!destroyed&&!isFinishing();')
replace('return isLocal(location)&&isPageRoute(location.getPath());','return trustedBridgeCall()&&isLocal(location)&&secure.url().equals(location.toString());')
replace('if(view!=null){view.onResume();view.evaluateJavascript','if(view!=null){view.onResume();if(trustedBridgeCall())view.evaluateJavascript')
replace('@Override protected void onDestroy(){destroyed=true;','@Override protected void onDestroy(){destroyed=true;if(secure!=null)secure.close();')
if 'addJavascriptInterface(' in s:raise SystemExit('legacy registration remains')
main.write_text(s,newline='\n')
here=pathlib.Path(__file__).resolve().parent
subprocess.run([sys.executable,str(here/"typed-stage.py"),str(dest)],check=True)
for f in (here/'src').glob('*.java'):shutil.copy2(f,dest/f.name)
shutil.copytree(here/'assets',out/'assets',dirs_exist_ok=True)
