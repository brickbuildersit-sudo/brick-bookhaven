#!/usr/bin/env python3
"""Check owned compiled game host, not AndroidX dependency bytecode. Fail closed.
A conservative constant-pool UTF8 prohibition; not a proof against reflection or DAST.
"""
import pathlib,sys,struct,json

def verify(classes):
    files=sorted((classes/'org/brick/bookhaven/r13').rglob('*.class')) + sorted((classes/'lab/bookhaven').rglob('*.class'))
    names={p.name for p in files}
    if not {'NativeGameLabActivity.class','SecureNativeChannel.class','GameStorageOwner.class'}.issubset(names):raise ValueError('missing owned host classes')
    if any(n=='MainActivity.class' or n.startswith('MainActivity$') for n in names):raise ValueError('legacy Activity compiled')
    forbidden=('addJavascriptInterface','Landroid/webkit/JavascriptInterface;','evaluateJavascript','BookhavenAndroid','BookhavenLocalSpeech','BookhavenUpdates')
    for p in files:
        data=p.read_bytes()
        if data[:4]!=b'\xca\xfe\xba\xbe':raise ValueError('not class '+p.name)
        for marker in forbidden:
            value=marker.encode('utf8')
            if b'\x01'+struct.pack('>H',len(value))+value in data:raise ValueError('legacy native authority '+p.name+' '+marker)
    host=(classes/'org/brick/bookhaven/r13/SecureNativeChannel.class').read_bytes()
    if not all(x in host for x in (b'addWebMessageListener',b'BookhavenSecureNative',b'DENY_FRAME',b'DENY_ORIGIN',b'DENY_GENERATION_OR_REPLAY')):raise ValueError('secure admission missing')
    return {'ownedClassCount':len(files),'legacySymbols':'ABSENT','secureChannel':'PRESENT','scope':'owned classpool static check; AndroidX excluded; no runtime claim'}
if __name__=='__main__': print(json.dumps(verify(pathlib.Path(sys.argv[1]))))
