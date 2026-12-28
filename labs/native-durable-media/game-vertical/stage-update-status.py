#!/usr/bin/env python3
"""Derive the actual UpdateController's unlinked state/check path only.
No token store, socket, package installer, link/install prompts, or fake release.
"""
import hashlib,pathlib,sys
repo,target=map(pathlib.Path,sys.argv[1:])
raw=(repo/'android-build/src/org/brick/bookhaven/r13/UpdateController.java').read_bytes().replace(b'\r\n',b'\n')
assert hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()=='840c3a4845b2375a10d860d994baf62bfa186f5e'
s=raw.decode()
# Retain exact installed identity extraction and actual state snapshot publication.
a=s.index('    private int installed()');b=s.index('    private void fail(',a);core=s[a:b]
core=core.replace('            if(candidate!=null)j.put("release",candidate.display());\n','').replace('            if(bytes!=null)j.put("downloaded",bytes);\n','')
assert 'candidate' not in core and 'downloaded' not in core
check=s[s.index('    void check(boolean manual)'):s.index('    private boolean wifi()')]
anchor='        String token=vault.read();if(token==null){linked=false;emit("unlinked","Vincula tu acceso para recibir nuevas versiones.",null);return;}'
assert check.count(anchor)==1
# Explicitly remove privileged branch and make this controller permanently unlinked.
check=check[:check.index(anchor)]+'        emit("unlinked","Vincula tu acceso para recibir nuevas versiones.",null);\n    });}\n'
check=check.replace('closed||busy||','closed||').replace('long checked','long checked')
out='''package org.brick.bookhaven.r13;
import android.app.Activity;
import android.content.pm.*;
import android.os.Build;
import org.json.*;
import java.util.function.Consumer;
/** Staged unlinked-only subset of pinned actual UpdateController; no credential vault. */
final class OfflineUpdateStatus implements ForegroundUpdateCapabilities.Port {
    private final Activity activity;
    private final Consumer<JSONObject> sink;
    private volatile boolean closed;
    private final boolean linked=false;
    private long checked;
    private volatile JSONObject snapshot=new JSONObject();
    OfflineUpdateStatus(Activity a,Consumer<JSONObject> s){activity=a;sink=s;emit("unlinked","",null);}
'''+core.replace('    String status()','    public String status()')+check.replace('    void check(','    public void check(')+'''    public void close(){closed=true;}
}
'''
assert not any(x in out for x in ('UpdateVault','PrivateUpdateClient','OriginalDriveClient','PackageInstaller','AlertDialog','startActivity','token','candidate','busy'))
(target/'OfflineUpdateStatus.java').write_text(out,encoding="utf-8",newline="\n")
