#!/usr/bin/env python3
"""Pinned source, only isolated synthetic staging/network denial. Never edits actual repo."""
import hashlib,pathlib,shutil,sys,re
source,out,cert=pathlib.Path(sys.argv[1]),pathlib.Path(sys.argv[2]),sys.argv[3]
if not re.fullmatch('[a-f0-9]{64}',cert):raise SystemExit('invalid lab signer digest')
source=source/'android-build/src/org/brick/bookhaven/r13';dest=out/'src/org/brick/bookhaven/r13';dest.mkdir(parents=True,exist_ok=True)
blobs={'UpdateController.java':'840c3a4845b2375a10d860d994baf62bfa186f5e','PrivateUpdateClient.java':'0089c1867274f7c5d2313b33ba89c89041d91f0c',
 'UpdateReturnActivity.java':'525dfb171b95725a8fad3a5fd5e27869d9b36a8b','UpdateReturnPolicy.java':'cc5a8cc0a32f32f5e15eb6fa1e9404525b4d207d',
 'UpdateCompletionBus.java':'26a78bf7b4bf2101831d19cd2780c32abd1b8679','UpdateFinishedReceiver.java':'f4b4b3722cc7762f3ce1022f77fcb474bce43fa0','UpdateVault.java':'a03a86de7dd8c0bf48e6f25aa7f99f2e542f78bf'}
for name,expected in blobs.items():
 raw=(source/name).read_bytes();actual=hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()
 if actual!=expected:raise SystemExit('Pinned update source mismatch: '+name)
 (dest/name).write_bytes(raw)
def replace(s,a,b):
 if s.count(a)!=1:raise SystemExit('Source anchor mismatch '+a[:80])
 return s.replace(a,b)
def cut(s,start,end,repl):
 a=s.index(start);b=s.index(end,a+len(start));return s[:a]+repl+'\n'+s[b:]
p=dest/'PrivateUpdateClient.java';s=p.read_text();verify_tail=s[s.index('    static void verifyArchive('):]
s=replace(s,'PKG="org.brick.bookhaven"','PKG="org.brick.bookhaven.updatelab"')
s=replace(s,'static final String CERT="40cc0c167ed2cad09fc87b4b1ee5b81edefc0704e2d6950fbf74daf96e84ca39";','static final String CERT="'+cert+'";')
s=cut(s,'    static HttpsURLConnection connect(', '    static String hex(','''    // Immutable offline lab guard; retained verifier below is the exact production implementation.
    static Release latest(String token)throws Exception{throw new IOException("LAB_NETWORK_DISABLED");}''')
s=cut(s,'    static void download(', '    static void verifyArchive(','''    static void download(String token,Release release,File file,Progress progress,java.util.function.BooleanSupplier cancelled)throws Exception{
        throw new IOException("LAB_NETWORK_DISABLED");
    }''')
if 'OriginalDriveClient' in s or '.openConnection(' in s:raise SystemExit('Network code remains')
assert s[s.index('    static void verifyArchive('):]==verify_tail
p.write_text(s)
p=dest/'UpdateController.java';s=p.read_text();install_tail=s[s.index('    void cancel(){'):]
s=cut(s,'    void link(){','    void cancel(){','''    void link(){throw new IllegalStateException("LAB_NETWORK_DISABLED");}
    void check(boolean manual){throw new IllegalStateException("LAB_NETWORK_DISABLED");}
    void download(){throw new IllegalStateException("LAB_NETWORK_DISABLED");}
    /** Offline asset supplier only; actual install, final hash/signature verification and
     * system callback remain the pinned production methods below. */
    void labStage(JSONObject metadata,String asset,boolean slow){
        if(closed||busy)return;
        if(!asset.matches("fixtures/(correct|foreign|downgrade|truncated)[.]apk")){emit("error","LAB_ASSET_DENIED",null);return;}
        final PrivateUpdateClient.Release release;
        try{release=new PrivateUpdateClient.Release(metadata);}catch(Exception e){emit("error","LAB_METADATA_INVALID",null);return;}
        busy=true;cancelled=false;candidate=null;file.delete();emit("downloading","LAB_LOCAL_STAGING",0L);
        worker.execute(()->labCopy(release,asset,slow));
    }
    private void labCopy(PrivateUpdateClient.Release release,String asset,boolean slow){
        boolean good=false;
        String message="LAB_REJECT_ARCHIVE";
        try{
            java.security.MessageDigest digest=java.security.MessageDigest.getInstance("SHA-256");
            long count=0;
            try(InputStream in=activity.getAssets().open(asset);FileOutputStream out=new FileOutputStream(file)){
                byte[] buf=new byte[16384];int n;
                while((n=in.read(buf))!=-1){
                    if(closed||cancelled)throw new IOException("UPDATE_CANCELLED");
                    count+=n;if(count>release.bytes)throw new IOException("UPDATE_LENGTH");
                    out.write(buf,0,n);digest.update(buf,0,n);
                    if(slow)Thread.sleep(2500);
                }
                out.getFD().sync();
            }
            if(closed||cancelled)throw new IOException("UPDATE_CANCELLED");
            if(count!=release.bytes)throw new IOException("UPDATE_LENGTH");
            if(!release.hash.equals(PrivateUpdateClient.hex(digest.digest())))throw new IOException("UPDATE_INTEGRITY");
            PrivateUpdateClient.verifyArchive(activity.getPackageManager(),file,release,installed());
            if(closed||cancelled)throw new IOException("UPDATE_CANCELLED");
            good=true;message="LAB_VERIFIED";
        }catch(Exception failure){
            String code=failure.getMessage();
            if(cancelled||closed||"UPDATE_CANCELLED".equals(code))message="LAB_CANCELLED";
            else message=code!=null&&code.matches("UPDATE_[A-Z_]+")?"LAB_REJECT_"+code:"LAB_REJECT_ARCHIVE";
        }finally{if(!good)file.delete();}
        final boolean verified=good;final String result=message;
        activity.runOnUiThread(()->{
            // Serialize transition back to UI. A late cancellation cannot publish ready.
            if(cancelled||closed){file.delete();candidate=null;busy=false;emit("available","LAB_CANCELLED",null);return;}
            candidate=verified?release:null;busy=false;emit(verified?"ready":"error",result,verified?release.bytes:null);
        });
    }
    void labTamper(){
        if(closed||busy||candidate==null||!"ready".equals(snapshot.optString("state")))return;
        try(RandomAccessFile f=new RandomAccessFile(file,"rw")){
            long offset=f.length()/2;f.seek(offset);int initial=f.read();f.seek(offset);f.write(initial^1);
            emit("ready","LAB_TAMPERED_BEFORE_INSTALL",candidate.bytes);
        }catch(Exception e){emit("error","LAB_TAMPER_FAILED",null);}
    }''')
if 'OriginalDriveClient' in s or 'enrollUpdateToken' in s:raise SystemExit('Remote link remains')
# Keep actual beginInstall/stageAndCommit/callback/close byte-identical.
assert s[s.index('    void cancel(){'):]==install_tail
p.write_text(s)
here=pathlib.Path(__file__).resolve().parent
shutil.copy2(here/'src/MainActivity.java',dest/'MainActivity.java')
