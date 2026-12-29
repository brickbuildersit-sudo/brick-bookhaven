#!/usr/bin/env python3
"""Exact source-only synthetic paired G14 stage; no fetching, device or publication."""
import argparse, base64, hashlib, json, pathlib as P, re, subprocess as S, tarfile, xml.etree.ElementTree as ET
BASE='4d84849711d51963e719a6e50d749e483e4dec2f'
CAND='1e7e84da57312a2a76bc4220237bea8f58d58346'
REVS={'base':BASE,'candidate':CAND}
PACKAGES={a:'org.brick.bookhaven.g14perf'+a for a in REVS}
SRC='android-build/src/org/brick/bookhaven/r13/'
A='{http://schemas.android.com/apk/res/android}'
ARCHIVES={'pdfjs-dist-6.5.438.tgz':'vg8Pw1x+AFKy4AMDvhuWl5cOYV8d698UoEANoFFhc79hqXDnZQqnOXoxw3HG907WHOg1JYOvLhP756boddFxpA==','fflate-0.8.4.tgz':'31zLjOeUJqsPvFbeH42HtJbWsD1yuoqmx8qkBr34rC7FbWbN8R8wdFydoXLcT2zM+LjOdXZxUQ6e7lcub5vuoQ=='}
FIXTURES={'new.pdf':(946,'449c6bcbbb36d5da66da51c5ec3b5f9c94d6a8a82cfeec52d86b884ff0338496'),'new.txt':(10519,'799e45afabd1656d81a11d2e780d776f5452ba9e1c0b02fa90847f44222e9e46')}
def require(ok,reason):
 if not ok:raise ValueError(reason)
def sha(b):return hashlib.sha256(b).hexdigest()
def blob(b):return hashlib.sha1(b'blob '+str(len(b)).encode()+b'\0'+b).hexdigest()
def git(root,*args):return S.check_output(['git','-C',str(root),*args],stderr=S.PIPE,timeout=30)
def exact(s,old,new):
 require(s.count(old)==1,'exact transform anchor mismatch')
 return s.replace(old,new)
def remove(s,pattern):
 s,n=re.subn(pattern,'',s,flags=re.M);require(n==1,'exact removal anchor mismatch');return s
def manifest(raw,arm):
 s=raw.decode()
 for perm in ('INTERNET','ACCESS_NETWORK_STATE','REQUEST_INSTALL_PACKAGES','POST_NOTIFICATIONS','FOREGROUND_SERVICE','FOREGROUND_SERVICE_MEDIA_PLAYBACK'):
  s=remove(s,r'^    <uses-permission android:name="android.permission.'+perm+r'" />\n')
 for element in ('receiver','activity'):
  s=remove(s,r'^        <'+element+r' android:name="org\.brick\.bookhaven\.r13\.Update[^\n]+\n')
 s=remove(s,r'^        <service android:name="org\.brick\.bookhaven\.r13\.ReaderService"[^\n]+\n')
 s=exact(s,'package="org.brick.bookhaven"','package="'+PACKAGES[arm]+'" android:versionCode="7101" android:versionName="g14-diagnostic"')
 s=exact(s,'android:label="BookHaven"','android:label="G14 Synthetic '+arm+'"')
 s=exact(s,' android:icon="@drawable/ic_launcher"','')
 root=ET.fromstring(s);app=root.find('application')
 require(root.get('package')==PACKAGES[arm] and not any(x.tag.startswith('uses-permission') for x in root),'manifest identity or permissions')
 require(app.get(A+'allowBackup')=='false' and app.get(A+'usesCleartextTraffic')=='false','manifest privacy')
 require([x.tag for x in app]==['activity'] and app.find('activity').get(A+'name')=='org.brick.bookhaven.r13.MainActivity','only isolated launcher permitted')
 require(app.find('activity').get(A+'screenOrientation')=='portrait','orientation drift')
 return s.encode()
# Same generated placeholder response, pattern reused from existing G12 synthetic integration.
# No changing any reader, storage, DOM, or timing logic. No animation claims.
FALLBACK=r'''String rel = path.substring(1);
        if(rel.startsWith("assets/")&&rel.matches(".*\\.(png|webp|svg)")){
            boolean scenery=rel.contains("backgrounds/")||rel.contains("room-clean-candidate"),cabinet=rel.contains("/cabinet/");
            int w=scenery?1448:cabinet?900:200,h=scenery?1086:cabinet?1300:240;
            String svg="<svg xmlns=\\"http://www.w3.org/2000/svg\\" width=\\""+w+"\\" height=\\""+h+"\\"><rect width=\\"100%\\" height=\\"100%\\" fill=\\"#784a38\\"/><circle cx=\\""+w/2+"\\" cy=\\""+h/2+"\\" r=\\"30\\" fill=\\"#b88375\\"/></svg>";
            return new WebResourceResponse("image/svg+xml","UTF-8",200,"OK",new java.util.HashMap<>(),new java.io.ByteArrayInputStream(svg.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        }'''
# Java source escaped quotes/backslashes as literal expected below.
FALLBACK=FALLBACK.replace('\\\\\"','\\\"')
def activity(raw,arm):
 s=raw.decode()
 s=exact(s,'        UpdateFinishedReceiver.homeOpened(this);\n','')
 s=remove(s,r'^        updates=new UpdateController\([^\n]+\n')
 bridge='new UpdateBridge()' if arm=='base' else 'new UpdateBridge(()->trustedBridgeCall()?updates:null)'
 s=exact(s,'        view.addJavascriptInterface('+bridge+',"BookhavenUpdates");\n','')
 s=exact(s,'WebView.setWebContentsDebuggingEnabled(false);','WebView.setWebContentsDebuggingEnabled(true); // G14 isolated diagnostic only')
 require('settings.setBlockNetworkLoads(true);' in s and not re.search(r'addJavascriptInterface[^;]*BookhavenUpdates',s),'network/bridge control drift')
 # Disable unneeded native bridge exports, never alter source reader position or SAF.
 for method in ('connectOriginalLibrary','connectOriginalLibraryV2','refreshOriginalLibrary','disconnectOriginalLibrary','downloadNetworkState','availableDownloadBytes','setOriginalWifiOnly','refreshOriginalLibraryV2','cancelOriginalLibraryV2','importOriginalBook','previewOriginalPdf','previewOriginalPdfExplicit','cancelOriginalPreview','importOriginalPdf','setRoomMusic','installLocalVoices','mediaState','exportPassageWav'):
  s,n=re.subn(r'^(        )@JavascriptInterface (public [^\n]*?\b'+method+r'\()',r'\1\2',s,flags=re.M);require(n==1,'bridge annotation drift: '+method)
 if arm=='base':s=exact(s,'String rel = path.substring(1);',FALLBACK)
 return s.encode()
def router(raw):return exact(raw.decode(),'String rel = path.substring(1);',FALLBACK).encode()
def put(root,name,b):
 q=P.PurePosixPath(name);require(not q.is_absolute() and all(x not in ('.','..') for x in q.parts),'path rejected')
 target=root.joinpath(*q.parts);require(not target.exists() and not target.is_symlink(),'duplicate stage path')
 target.parent.mkdir(parents=True,exist_ok=True)
 with target.open('xb') as out:out.write(b)
def safe_member(t,name):
 ms=[x for x in t.getmembers() if x.name==name];require(len(ms)==1 and ms[0].isfile(),'archive duplicate/nonfile')
 return t.extractfile(ms[0]).read()
def vendor(cache):
 out={}
 for archive,integrity in ARCHIVES.items():
  p=cache/archive;require(p.is_file() and not p.is_symlink(),'cache absent')
  require(base64.b64encode(hashlib.sha512(p.read_bytes()).digest()).decode()==integrity,'cache hash mismatch')
  with tarfile.open(p,'r:gz') as t:
   if archive.startswith('pdfjs'):
    fixed={f'package/legacy/build/{n}':'pdfjs/'+n for n in ('pdf.min.mjs','pdf.worker.min.mjs')}
    fixed['package/LICENSE']='pdfjs/LICENSE'
    for m in t.getmembers():
     if m.isfile() and m.name.startswith(('package/cmaps/','package/standard_fonts/','package/iccs/','package/wasm/')):
      fixed[m.name]='pdfjs/'+m.name.removeprefix('package/')
   else:fixed={'package/esm/browser.js':'fflate/index.mjs','package/LICENSE':'fflate/LICENSE'}
   for name,dest in fixed.items():
    require(dest not in out,'duplicate vendor path');out[dest]=safe_member(t,name)
 for name,h in {'pdfjs/pdf.min.mjs':'522ad2c83bc8a0010e7f0cc60d0892b77c8d2bf2c9702dc12288311d94270f42','pdfjs/pdf.worker.min.mjs':'b4c8353ded0d88d2e2009574a29eb4e0c3ff7e942ecdf51ef5f71566a9667f31','fflate/index.mjs':'5b481cfde32ce03ade6f88e8be3561ffacb56962ae4451da4506b0ed3a6c378c'}.items():require(sha(out[name])==h,'vendor member pin drift')
 return out
def files(root,arm):
 rev=REVS[arm];require(git(root,'rev-parse','HEAD').decode().strip()==rev,'source revision drift')
 listing=git(root,'ls-tree','-r',rev,'android-build/src','android-build/res/values/styles.xml','android-build/AndroidManifest.xml','prototype').decode().splitlines()
 out={}
 for row in listing:
  head,name=row.split('\t',1);mode,kind,h=head.split();q=P.PurePosixPath(name)
  if name.startswith(SRC) and q.suffix=='.java' or name in ('android-build/AndroidManifest.xml','android-build/res/values/styles.xml'):
   dest=name.removeprefix('android-build/')
  elif len(q.parts)==2 and q.parts[0]=='prototype' and q.suffix in ('.mjs','.js','.css','.html','.json') or name.startswith('prototype/vendor/page-flip/') and q.suffix in ('.mjs','.txt',''):
   dest='assets/'+name
  else:continue
  require(mode=='100644' and kind=='blob','source mode rejected')
  raw=git(root,'cat-file','blob',h);require(blob(raw)==h,'source blob mismatch')
  data=manifest(raw,arm) if name.endswith('AndroidManifest.xml') else activity(raw,arm) if name.endswith('/MainActivity.java') else router(raw) if name.endswith('/OfflineRequestRouter.java') else raw
  out[dest]=(name,h,data)
 require('assets/prototype/index.html' in out and 'assets/prototype/reader-v2.mjs' in out and 'assets/prototype/comic-reader.mjs' in out,'incomplete reader')
 return out
def run(base,cand,cache,fixtures,out):
 roots=[p.resolve() for p in (base,cand,cache,fixtures,out)]
 require(len(set(roots))==5 and not out.exists() and all(x not in y.parents and y not in x.parents for i,x in enumerate(roots) for y in roots[i+1:]),'distinct fresh nonnested stage roots required')
 bv=vendor(cache);common={'assets/prototype/vendor/'+k:v for k,v in bv.items()}
 common['assets/motion-assets/flow-manifest.json']=b'{"schema":1,"clips":{}}'
 common['assets/assets/r24/asset-manifest.json']=json.dumps({'schema':1,'cabinet':{'width':904,'height':1482,'carcass':'assets/cabinet/synthetic-carcass.png','doorLeft':{'file':'assets/cabinet/synthetic-left.png','closedRect':[60,180,392,960],'pivotInDoorNormalized':[0,0.5],'swingDeg':-105},'doorRight':{'file':'assets/cabinet/synthetic-right.png','closedRect':[452,180,392,960],'pivotInDoorNormalized':[1,0.5],'swingDeg':105},'shelfOpenings':[{'rect':[80,y,744,300],'baseY':y+300} for y in (200,520,840)]}},sort_keys=True).encode()
 for n,(size,h) in FIXTURES.items():
  p=fixtures/n;require(p.is_file() and not p.is_symlink(),'fixture absent')
  b=p.read_bytes();require(len(b)==size and sha(b)==h,'fixture drift')
  # Import only through user Android SAF, never bundled/seeded into the book store.
  common['external-fixtures/'+n]=b
 paired={a:files(root,a) for a,root in [('base',base),('candidate',cand)]}
 pf='assets/prototype/vendor/page-flip/page-flip.mjs'
 require(all(sha(paired[a][pf][2])=='6e05b18ba5f8f11b83001de22bf6ebe5835d8eb2872e573a8d4c6ad9f3ee511f' for a in REVS),'pageflip drift')
 out.mkdir()
 for arm,rows in paired.items():
  dest=out/arm;dest.mkdir()
  for n,(_,_,b) in rows.items():put(dest,n,b)
  for n,b in common.items():put(dest,n,b)
  inventory={n:{'source':src,'gitBlob':h,'stagedSha256':sha(b),'bytes':len(b)} for n,(src,h,b) in rows.items()}
  shared={n:{'sha256':sha(b),'bytes':len(b)} for n,b in common.items()}
  put(dest,'STAGE-PINS.json',json.dumps({'revision':REVS[arm],'package':PACKAGES[arm],'source':inventory,'common':shared},sort_keys=True,indent=2).encode())
 print(json.dumps({'status':'SOURCE_STAGE_PASS','revisions':REVS,'packages':PACKAGES,'sourceCounts':{a:len(v) for a,v in paired.items()},'commonCount':len(common),'commonDigest':sha(json.dumps({n:sha(b) for n,b in common.items()},sort_keys=True).encode()),'runtime':'NOT_RUN'},sort_keys=True))
if __name__=='__main__':
 p=argparse.ArgumentParser()
 for n in ('base','candidate','cache','fixtures','out'):p.add_argument('--'+n,required=True,type=P.Path)
 a=p.parse_args();run(a.base,a.candidate,a.cache,a.fixtures,a.out)
