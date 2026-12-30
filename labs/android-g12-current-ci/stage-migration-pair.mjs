// H2 migration profile of the existing G12 harness; offline, exact public source.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath,pathToFileURL} from 'node:url';

const BASE='4d84849711d51963e719a6e50d749e483e4dec2f';
const PKG='org.brick.bookhaven.refactorcandidate';
const A='http://schemas.android.com/apk/res/android';
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const blob=b=>crypto.createHash('sha1').update('blob '+b.length+'\0').update(b).digest('hex');
const req=(ok,why)=>{if(!ok)throw Error(why)};
const exact=(s,old,next)=>{req(s.split(old).length===2,'staging anchor mismatch: '+old);return s.replace(old,next)};
const safeName=n=>typeof n==='string'&&n.length>0&&!n.includes('\\')&&!n.includes(':')&&!n.startsWith('/')&&n.split('/').every(s=>s&&s!=='.'&&s!=='..');
const permissions=['ACCESS_NETWORK_STATE','FOREGROUND_SERVICE','FOREGROUND_SERVICE_MEDIA_PLAYBACK'];
const marker='org.brick.bookhaven.CATALOG_AUTHORITY', binding='org.brick.bookhaven.CATALOG_CANDIDATE_PACKAGE';
export function migrationManifest(raw,arm){
  req(['base','candidate'].includes(arm),'arm');
  const code=arm==='base'?7001:7002;
  let s=raw.replace(/\r\n/g,'\n');
  req(!s.includes(marker)&&!s.includes(binding),'unexpected existing catalog marker');
  for(const perm of ['INTERNET','REQUEST_INSTALL_PACKAGES','POST_NOTIFICATIONS']){
    const line='    <uses-permission android:name="android.permission.'+perm+'" />\n';
    s=exact(s,line,'');
  }
  s=exact(s,'package="org.brick.bookhaven"','package="'+PKG+'" android:versionCode="'+code+'" android:versionName="g12-migration-'+arm+'"');
  s=exact(s,'android:label="BookHaven"','android:label="G12 migration '+arm+'"');
  const appEnd='android:supportsRtl="true">';
  if(arm==='candidate')s=exact(s,appEnd,appEnd+'\n        <meta-data android:name="'+marker+'" android:value="native-candidate-v1"/>\n        <meta-data android:name="'+binding+'" android:value="'+PKG+'"/>');
  const listed=[...s.matchAll(/<uses-permission android:name="android\.permission\.([^"]+)"\s*\/>/g)].map(m=>m[1]).sort();
  req(JSON.stringify(listed)===JSON.stringify([...permissions].sort()),'unexpected permissions');
  req(s.includes('android:allowBackup="false"')&&s.includes('android:usesCleartextTraffic="false"'),'privacy manifest drift');
  req(s.includes('org.brick.bookhaven.r13.MainActivity')&&s.includes('android.intent.category.LAUNCHER'),'real launch entry missing');
  if(arm==='candidate')req(s.includes('lab.bookhaven.cbr.CbrService')&&s.includes('android:isolatedProcess="true"'),'isolated reader service missing');
  return s;
}
// Same original placeholder router used by G12/G14. Only staged code; no reader/state/transport change.
export const fallback=String.raw`String rel = path.substring(1);
        if(rel.startsWith("assets/")&&rel.matches(".*\\.(png|webp|svg)")){
            boolean scenery=rel.contains("backgrounds/")||rel.contains("room-clean-candidate"),cabinet=rel.contains("/cabinet/");
            int w=scenery?1448:cabinet?900:200,h=scenery?1086:cabinet?1300:240;
            String svg="<svg xmlns=\\"http://www.w3.org/2000/svg\\" width=\\""+w+"\\" height=\\""+h+"\\"><rect width=\\"100%\\" height=\\"100%\\" fill=\\"#784a38\\"/><circle cx=\\""+w/2+"\\" cy=\\""+h/2+"\\" r=\\"30\\" fill=\\"#b88375\\"/></svg>";
            return new WebResourceResponse("image/svg+xml","UTF-8",200,"OK",new java.util.HashMap<>(),new java.io.ByteArrayInputStream(svg.getBytes(java.nio.charset.StandardCharsets.UTF_8)));
        }`.replaceAll('\\\\\"','\\\"');
function git(root,...args){return execFileSync('git',['-C',root,...args],{maxBuffer:32*1024*1024,windowsHide:true});}
function read(root,rev,n){return git(root,'show',rev+':'+n)}
function listing(root,rev){
  return git(root,'ls-tree','-rz',rev,'android-build/src','android-build/res','android-build/AndroidManifest.xml','prototype').toString().split('\0').filter(Boolean).map(line=>{
    const i=line.indexOf('\t'),[mode,kind,h]=line.slice(0,i).split(' '),n=line.slice(i+1);return {mode,kind,h,n};
  });
}
function source(root,rev,arm){
  const records=new Map();
  req(git(root,'rev-parse',rev+'^{commit}').toString().trim()===rev,'invalid exact revision');
  for(const {mode,kind,h,n} of listing(root,rev)){
    let dest;
    if(n.startsWith('android-build/src/')&&n.endsWith('.java')||n.startsWith('android-build/res/')&&n.endsWith('.xml')||n==='android-build/AndroidManifest.xml')dest=n.slice('android-build/'.length);
    else if(/^prototype\/[^/]+\.(mjs|js|css|html|json)$/.test(n)&&n!=='prototype/native-library-lab.mjs')dest='assets/'+n;
    else continue;
    req(safeName(dest)&&mode==='100644'&&kind==='blob','unsafe source path/mode: '+n);
    const raw=git(root,'cat-file','blob',h);req(blob(raw)===h,'source blob mismatch');
    let data=raw;
    if(n==='android-build/AndroidManifest.xml')data=Buffer.from(migrationManifest(raw.toString(),arm));
    else if(arm==='base'&&n.endsWith('/MainActivity.java')||arm==='candidate'&&n.endsWith('/OfflineRequestRouter.java'))
      data=Buffer.from(exact(raw.toString(),'String rel = path.substring(1);',fallback));
    req(!records.has(dest),'duplicate source path');records.set(dest,{data,source:n,gitBlob:h});
  }
  for(const n of ['assets/prototype/index.html','assets/prototype/game.mjs','assets/prototype/reader-v2.mjs','src/org/brick/bookhaven/r13/MainActivity.java','AndroidManifest.xml'])req(records.has(n),'missing product '+n);
  if(arm==='candidate')for(const n of ['assets/prototype/product-catalog-startup.mjs','src/org/brick/bookhaven/r13/ProductCatalogMode.java','src/lab/bookhaven/logical/ProductCatalogHost.java'])req(records.has(n),'native product missing '+n);
  return records;
}
function add(map,n,b){req(safeName(n)&&!map.has(n),'invalid/duplicate '+n);map.set(n,{data:Buffer.from(b)});}
function walk(root){
  const out=[];for(const n of fs.readdirSync(root)){const p=path.join(root,n),s=fs.lstatSync(p);req(!s.isSymbolicLink(),'vendor symlink');if(s.isDirectory())out.push(...walk(p));else{req(s.isFile(),'vendor nonfile');out.push(p);}}
  return out;
}
function vendor(root,rev,dir){
  const lock=JSON.parse(read(root,rev,'docs/PUBLIC-VENDOR-LOCK.json'));
  req(lock.schema===1&&Array.isArray(lock.files),'vendor lock invalid');
  const actual=walk(dir).map(p=>path.relative(dir,p).split(path.sep).join('/')).sort();
  req(JSON.stringify(actual)===JSON.stringify(lock.files.map(x=>x.path).sort()),'vendor inventory mismatch');
  const out=new Map();
  for(const x of lock.files){req(safeName(x.path),'vendor path');const b=fs.readFileSync(path.join(dir,...x.path.split('/')));req(b.length===x.size&&sha(b)===x.sha256,'vendor pin mismatch '+x.path);add(out,'assets/prototype/vendor/'+x.path,b)}
  return out;
}
const fixturePins={
 'new.pdf':[946,'449c6bcbbb36d5da66da51c5ec3b5f9c94d6a8a82cfeec52d86b884ff0338496'],
 'new.txt':[10519,'799e45afabd1656d81a11d2e780d776f5452ba9e1c0b02fa90847f44222e9e46']
};
const cbrPins={'small4.cbr':[850,'ea39ef567139853449f2f9723beff8be452b04f0c9ed1e786e4753c9b3fc2a26'],'small5.cbr':[816,'e27b86896cd781b2a045565b9f4ba03d9d77463171d967a9067277b974d5120d']};
export function cbrFixtures(dir){
  const out=new Map();
  for(const [name,[size,digest]] of Object.entries(cbrPins)){
    const file=path.join(dir,name),stat=fs.lstatSync(file);
    req(stat.isFile()&&!stat.isSymbolicLink()&&stat.size===size,'CBR fixture type/size mismatch');
    const bytes=fs.readFileSync(file);req(sha(bytes)===digest,'CBR fixture pin mismatch');
    add(out,'external-fixtures/'+name,bytes);
  }
  return out;
}
async function common(root,rev,dir,cbrDir){
  const common=vendor(root,rev,dir);
  if(cbrDir)for(const [name,{data}] of cbrFixtures(cbrDir))add(common,name,data);
  const fixtureModule='labs/native-durable-media/game-vertical/mock-native-authority.mjs';
  req(fs.readFileSync(path.join(root,fixtureModule)).equals(read(root,rev,fixtureModule)),'fixture generator differs from pinned revision');
  const {makeFixtures}=await import(pathToFileURL(path.join(root,fixtureModule)));
  const fixtures=makeFixtures();
  for(const [n,[size,h]] of Object.entries(fixturePins)){const b=Buffer.from(fixtures.get(n).bytes);req(b.length===size&&sha(b)===h,'fixture pin mismatch '+n);add(common,'external-fixtures/'+n,b)}
  const cbz=read(root,rev,'labs/android-g12-integrated-ci/g12-fixture.cbz');
  req(sha(cbz)==='1f150aaaf14152b846943346239b1dc0304db2bfd0da4bbc81fbbc1204f7d2c1','CBZ fixture pin mismatch');
  add(common,'external-fixtures/g12.cbz',cbz);
  const epubModule='labs/native-durable-media/game-vertical/reflow-epub-fixture.mjs';
  req(fs.readFileSync(path.join(root,epubModule)).equals(read(root,rev,epubModule)),'EPUB fixture generator differs from pinned revision');
  const {reflowFixture}=await import(pathToFileURL(path.join(root,epubModule)));
  const epub=await reflowFixture(path.join(dir,'fflate','index.mjs'));
  req(epub.name==='new.epub'&&epub.bytes.length===4443&&sha(epub.bytes)==='b4c26049c630d218404daea27f7fa4ff80df5b2b449f29e875725cb1c1e9d1fc','EPUB fixture pin mismatch');
  add(common,'external-fixtures/new.epub',epub.bytes);
  for(const [n,h] of [['herbs.ogg','4269b7d1864efca20281250ea7955e262ddc685c9a7602887a14b0d4930a6867'],['snow-queen.ogg','32df0f83333ab8093c8c6f4e6f1d8cc675cdafb7639451f3232c88d920d14c58']]){
    const b=read(root,rev,'labs/android-g12-ports-ci/fixtures/'+n);req(sha(b)===h,'synthetic music mismatch');add(common,'assets/assets/music/'+n,b)
  }
  add(common,'assets/motion-assets/flow-manifest.json','{"schema":1,"clips":{}}');
  add(common,'assets/assets/r24/asset-manifest.json',JSON.stringify({schema:1,cabinet:{width:904,height:1482,carcass:'assets/cabinet/synthetic-carcass.png',doorLeft:{file:'assets/cabinet/synthetic-left.png',closedRect:[60,180,392,960],pivotInDoorNormalized:[0,0.5],swingDeg:-105},doorRight:{file:'assets/cabinet/synthetic-right.png',closedRect:[452,180,392,960],pivotInDoorNormalized:[1,0.5],swingDeg:105},shelfOpenings:[80,520,840].map(y=>({rect:[80,y,744,300],baseY:y+300}))}}));
  add(common,'res/drawable/ic_launcher.xml','<shape xmlns:android="'+A+'" android:shape="rectangle"><solid android:color="#38265A"/></shape>');
  return common;
}
function inventory(map){return Object.fromEntries([...map.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([n,{data,source,gitBlob}])=>[n,{bytes:data.length,sha256:sha(data),...(source?{source,gitBlob}:{})}]))}
function write(dir,map){for(const [n,{data}] of map){const p=path.join(dir,...n.split('/'));fs.mkdirSync(path.dirname(p),{recursive:true});fs.writeFileSync(p,data,{flag:'wx'})}}
export async function stage({root,rev,dir,out,cbrDir}){
  root=fs.realpathSync(root);dir=fs.realpathSync(dir);out=path.resolve(out);
  req(/^[a-f0-9]{40}$/.test(rev)&&git(root,'rev-parse','HEAD').toString().trim()===rev,'explicit exact HEAD required');
  req(path.dirname(out)===root&&!fs.existsSync(out)&&!dir.startsWith(out+path.sep),'fresh direct child of isolated root required');
  const a=source(root,BASE,'base'),b=source(root,rev,'candidate'),shared=await common(root,rev,dir,cbrDir);
  const inv=inventory(shared);
  for(const [arm,src,r,versionCode] of [['base',a,BASE,7001],['candidate',b,rev,7002]]){
    for(const n of shared.keys())req(!src.has(n),'common/source collision '+n);
    const target=path.join(out,arm);fs.mkdirSync(target,{recursive:true});
    write(target,src);write(target,shared);
    const pins={scope:'synthetic migration source stage; no runtime, sign, production, network or private art',revision:r,arm,package:PKG,versionCode,source:inventory(src),common:inv};
    fs.writeFileSync(path.join(target,'STAGE-PINS.json'),JSON.stringify(pins,null,2)+'\n',{flag:'wx'});
  }
  console.log(JSON.stringify({status:'PASS_SOURCE_STAGE',runtime:'NOT_RUN',base:BASE,candidate:rev,package:PKG,versionCodes:[7001,7002],sourceFiles:[a.size,b.size],commonFiles:shared.size,commonDigest:sha(JSON.stringify(inv))},null,2));
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [root,rev,dir,out,cbrDir,...extra]=process.argv.slice(2);if(!out||extra.length)throw Error('Usage: node stage-migration-pair.mjs REPO EXACT_HEAD VERIFIED_PUBLIC_VENDOR NEW_OUTPUT_CHILD [VERIFIED_SMALL_CBR_FIXTURES]');await stage({root,rev,dir,out,cbrDir});
}
