#!/usr/bin/env python3
"""Private retirement experiment only; historical SQLite data and existing JS storage remain untouched."""
from pathlib import Path
import sys,hashlib,shutil
source,target=map(Path,sys.argv[1:]);assert not target.exists()
p=source/'src/org/brick/bookhaven/r13/MainActivity.java';b=p.read_bytes();assert hashlib.sha256(b).hexdigest()=='e4143598f01e76905764a215fe0e20ea98a1009453540371c1d4b44fe4b3364e','position preimage drift';s=b.decode()
def one(x,y=''):
 global s
 assert s.count(x)==1,('position anchor drift',x[:80]);s=s.replace(x,y)
one('    private ReadingPositionStore readingDb;\n')
one('    private final NativeReadingBridge readingPositionBridge=new NativeReadingBridge(()->trustedBridgeCall()?readingDb:null);\n')
one('        readingDb=new ReadingPositionStore(this);\n')
one('''        @JavascriptInterface public boolean saveReadingPosition(String id,int page,int block,boolean narrating,long time,int structureVersion){
            return readingPositionBridge.save(id,page,block,narrating,time,structureVersion);
        }
        @JavascriptInterface public String readingPositions(){return readingPositionBridge.read();}
        @JavascriptInterface public void forgetReadingPosition(String id){readingPositionBridge.forget(id);}
''')
one('if(readingDb!=null){readingDb.close();readingDb=null;}')
old=b.decode();assert old.count('@JavascriptInterface')-s.count('@JavascriptInterface')==3
assert all(x not in s for x in ['saveReadingPosition','readingPositions','forgetReadingPosition','readingDb','readingPositionBridge'])
shutil.copytree(source/'src',target/'src');shutil.copytree(source/'prototype',target/'prototype');(target/'src/org/brick/bookhaven/r13/MainActivity.java').write_text(s)
# No database delete, reset or JS storage migration. Native classes retained for future explicit migration/rollback.
for n in ['ReadingPositionStore.java','NativeReadingBridge.java']:
 assert (source/'src/org/brick/bookhaven/r13'/n).read_bytes()==(target/'src/org/brick/bookhaven/r13'/n).read_bytes()
for f in (source/'prototype').rglob('*'):
 if f.is_file():assert f.read_bytes()==(target/'prototype'/f.relative_to(source/'prototype')).read_bytes()
print('STAGED retire 3 unused position facade methods only; 23 other BookhavenAndroid methods remain; data untouched')
