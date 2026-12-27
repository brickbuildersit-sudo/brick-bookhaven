#!/usr/bin/env python3
"""Exact-source staging for the synthetic game lab, not the approved/private asset pack."""
import hashlib,pathlib,shutil,sys,json
source,out=map(pathlib.Path,sys.argv[1:3])
source=source/'prototype'
dest=out/'assets/prototype'
targets={
 'index.html':'6b493906cd582a478ef2b5809bffbe125c9c8180',
 'game.mjs':'df192af876611e42154047611e68fd6a64fa8081',
 'sound-mixer.mjs':'f723d6f7e3c945c1e84e96f37974afd01eb4d7a9',
 'reader-narrator.mjs':'fd0a081e6f70f614e3ac2ec2d62104f467e752d0',
 'local-player.mjs':'f02aa02aa6fdca538f775a4a2bafb1b23aff6f21',
 'private-updates-ui.mjs':'3d0eeedd7d0cd9c952515f7645c82bef87dd79e3',
 'original-catalog-r49.mjs':'51b85f154cd132186d4df1b1c74639eeb54b77c8'
}
def check(p,expected):
 raw=p.read_bytes()
 blob=hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()
 if blob!=expected:raise SystemExit('Secure game source mismatch: '+p.name)
for name,expected in targets.items():check(source/name,expected)
dest.mkdir(parents=True,exist_ok=True)
for p in source.iterdir():
 if p.is_file() and not p.is_symlink() and p.suffix in {'.mjs','.css','.html','.json'}:shutil.copy2(p,dest/p.name)
shutil.copytree(source/'vendor/page-flip',dest/'vendor/page-flip',dirs_exist_ok=True)
here=pathlib.Path(__file__).resolve().parent
for name in ['secure-native.mjs','game-secure-bootstrap.mjs']:shutil.copy2(here/'assets/prototype'/name,dest/name)
motion=out/'assets/motion-assets';motion.mkdir(parents=True,exist_ok=True)
(motion/'flow-manifest.json').write_text('{"schema":1,"clips":{}}')
# Original synthetic cabinet geometry, not the approved artwork or authored reference.
cabinet=out/'assets/assets/r24';cabinet.mkdir(parents=True,exist_ok=True)
geometry={'schema':1,'cabinet':{'width':904,'height':1482,'carcass':'assets/cabinet/synthetic-carcass.png',
 'doorLeft':{'file':'assets/cabinet/synthetic-left.png','closedRect':[60,180,392,960],'pivotInDoorNormalized':[0,0.5],'swingDeg':-105},
 'doorRight':{'file':'assets/cabinet/synthetic-right.png','closedRect':[452,180,392,960],'pivotInDoorNormalized':[1,0.5],'swingDeg':105},
 'shelfOpenings':[{'rect':[80,y,744,300],'baseY':y+300} for y in (200,520,840)]}}
(cabinet/'asset-manifest.json').write_text(json.dumps(geometry))

def patch(name,changes):
 p=dest/name;s=p.read_text()
 for a,b in changes:
  if s.count(a)!=1:raise SystemExit('Secure game anchor mismatch in '+name+': '+a[:60])
  s=s.replace(a,b)
 p.write_text(s)
patch('index.html',[
 ('<body><main class="app">','<body><p id="secure-lab-status" role="status">SECURE_GAME_BOOTSTRAPPING</p><main class="app" hidden inert>'),
 ('<script type="module" src="game.mjs"></script><script type="module" src="ui-effects.mjs"></script>','<script type="module" src="game-secure-bootstrap.mjs"></script>')
])
patch('sound-mixer.mjs',[
 ('nativeMusicKey=null;','nativeMusicKey=null,nativeMusicPending=null;'),
 ('if(key!==nativeMusicKey||retry&&musicError){\n   try{bridge.setRoomMusic(prefs.track,gain,active);nativeMusicKey=key;musicError=null;}catch(e){musicError=e.name||\'native-music\';}', '''if((key!==nativeMusicKey||retry&&musicError)&&nativeMusicPending!==key){
   const pending=key;nativeMusicPending=pending;
   try{Promise.resolve(bridge.setRoomMusic(prefs.track,gain,active)).then(()=>{
     if(nativeMusicPending===pending){nativeMusicKey=key;nativeMusicPending=null;musicError=null;}
   },()=>{if(nativeMusicPending===pending){nativeMusicPending=null;musicError='native-music';}});}catch(e){nativeMusicPending=null;musicError=e.name||'native-music';}'''),
 ('try{host.BookhavenAndroid?.setRoomMusic?.(prefs.track,0,false);}catch{}','try{void Promise.resolve(host.BookhavenAndroid?.setRoomMusic?.(prefs.track,0,false)).catch(()=>{});}catch{}')
])
patch('reader-narrator.mjs',[
 ('try{native()?native().cancel():host.speechSynthesis?.cancel();}catch{}','try{void Promise.resolve(native()?native().cancel():host.speechSynthesis?.cancel()).catch(()=>{});}catch{}'),
 ("native().silence(segment.pause,id);timer=host.setTimeout", "void Promise.resolve(native().silence(segment.pause,id)).catch(()=>{if(epoch===generation&&phase==='waiting'){host.clearTimeout(timer);id=null;timer=host.setTimeout(()=>{if(epoch===generation)run();},segment.pause);}});timer=host.setTimeout"),
 ("native().speak(text,id,voice.voiceURI||voice.name,rate);","void Promise.resolve(native().speak(text,id,voice.voiceURI||voice.name,rate)).catch(()=>{if(generation===epoch)fail();});")
])
patch('local-player.mjs',[
 ('if(bridge())bridge().cancel(); else synth()?.cancel();','if(bridge())void Promise.resolve(bridge().cancel()).catch(()=>{}); else synth()?.cancel();'),
 ('bridge().speak(text,nativeId,voice.voiceURI,1);','void Promise.resolve(bridge().speak(text,nativeId,voice.voiceURI,1)).catch(()=>whenEnd(true));')
])
patch('private-updates-ui.mjs',[
 ("const bridge=window.BookhavenUpdates;","const bridge=window.BookhavenUpdates;\nasync function updateCommand(fn){try{await fn();}catch{state={...state,message:'Operación no disponible en el laboratorio seguro.'};render();}}"),
 ("b.onclick=fn;return b;","b.onclick=()=>{void updateCommand(fn);};return b;"),
 ("window.addEventListener('bh-native-resume',()=>bridge.check(false));","window.addEventListener('bh-native-resume',()=>{void updateCommand(()=>bridge.check(false));});"),
 ("render();bridge.check(false);","render();void updateCommand(()=>bridge.check(false));")
])
patch('original-catalog-r49.mjs',[
 ("message='Disponible en la aplicación Android.';catalogStatus='error';","message=host.BookhavenSecureGameLab?'Biblioteca remota deshabilitada en el laboratorio seguro.':'Disponible en la aplicación Android.';catalogStatus='error';")
])
# For Android only, mimic G16 browser fixture's synthetic image replies; no actual private files.
if len(sys.argv)>3:
 p=pathlib.Path(sys.argv[3])/'OfflineRequestRouter.java';check(p,'3abcbe7d09a4b2b695809f441dc795ca8a149c15');s=p.read_text()
 a='String rel = path.substring(1);'
 b='''String rel = path.substring(1);
        if(rel.startsWith("assets/")&&rel.matches(".*\\\\.(png|webp|svg)")){
            boolean scenery=rel.contains("backgrounds/")||rel.contains("room-clean-candidate"),cabinet=rel.contains("/cabinet/");
            int w=scenery?1448:cabinet?900:200,h=scenery?1086:cabinet?1300:240;
            String svg="<svg xmlns=\\"http://www.w3.org/2000/svg\\" width=\\""+w+"\\" height=\\""+h+"\\"><rect width=\\"100%\\" height=\\"100%\\" fill=\\"#784a38\\"/><circle cx=\\""+w/2+"\\" cy=\\""+h/2+"\\" r=\\""+Math.min(w,h)/5+"\\" fill=\\"#b88375\\"/></svg>";
            Map<String,String> heads=new HashMap<>();heads.put("Cache-Control","no-store");heads.put("X-Content-Type-Options","nosniff");
            return new WebResourceResponse("image/svg+xml","UTF-8",200,"OK",heads,new ByteArrayInputStream(svg.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        }'''
 if s.count(a)!=1:raise SystemExit('Synthetic image anchor mismatch')
 p.write_text(s.replace(a,b))
